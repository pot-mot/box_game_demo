import {Euler, Group, Mesh, Quaternion, Vector3, type Intersection, type LineSegments, type Raycaster, type Scene} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import type {SharedWorld} from '../../physics/world.ts'
import {createEmitter, type SourceEventMap} from '../common/types/event_emitter.ts'
import type {EntityPanelInfo} from '../common/types/entity_info.ts'
import {MATERIAL_INDEX_TO_ID, SURFACE_MATERIAL_INDEX, type SurfaceMaterialId} from '../../render/materials/index.ts'
import {removeSceneGlow, setSceneGlow} from '../../render/lighting.ts'
import {CHUNK_SIZE, MAX_FILL_BLOCKS, VOXEL_SIZE} from './constants.ts'
import {VOXEL_SHAPE_CUBE, type VoxelShapeCode} from './grid/block_shape.ts'
import {
    chunkCoordOf, chunkKey, chunkLocalOf, getBlock, getBlockShape, parseChunkKey,
    setBlock as writeVoxel, setBlockShape as writeVoxelShape,
    type ChunkStore, type ShapeStore,
} from './grid/block_world.ts'
import {decodeWorldChunksWithShapes, encodeWorldChunks} from './grid/world_codec.ts'
import {generateBuilding, type BlockWriter} from './generators/structures.ts'
import {getStormveilSegmentProps} from './generators/stormveil_castle/index.ts'
import {buildingAnchors} from './generators/anchors.ts'
import {
    corridor,
    crenellationWall,
    dougong,
    floorSlab,
    flyingButtress,
    gothicSpire,
    pillar,
    pitchedRoof,
    pointedArchOpening,
    spiralStairs,
    stairs,
} from './generators/architecture.ts'
import {createWorldMeshRenderer, type WorldMeshRenderer} from './render/chunk_renderer.ts'
import {buildMergedPropMeshes, disposePropMesh} from './render/prop_mesh.ts'
import {createBoxOutline, hideBoxOutline, setBoxOutline} from './render/overlay.ts'
import {createWorldColliderManager, type WorldColliderManager} from './physics/colliders.ts'
import {BUILDING_PROP_KINDS, type BuildingPropKind} from './props/kinds.ts'
import {DEFAULT_BUILDING_CONFIG, type BuildingConfig} from './validation.ts'
import type {
    BlockPick, BuildingGeneratorContext, BuildingProp, BuildingStructureSpec, BuildingWorld, BuildingWorldSaveData,
} from './types/index.ts'
import {formatRowText, createBuildingPanel} from './ui'

const TYPE = 'building_generator' as const
const BADGE_LABEL = 'B'
const BADGE_COLOR = '#4a7a5a'

export interface BuildingGeneratorOptions {
    /** 覆盖默认渲染距离（chunk 数），供展示模式全景预览大建筑使用 */
    readonly renderChunkRadius?: number
}

export const setupBuildingGenerator = (
    scene: Scene,
    shared: SharedWorld,
    options?: BuildingGeneratorOptions,
): BuildingGeneratorContext => {
    const worlds: BuildingWorld[] = []
    const renderers = new Map<number, WorldMeshRenderer>()
    const colliders = new Map<number, WorldColliderManager>()
    /** 每世界的选中高亮 / 区域预览线框 */
    const overlays = new Map<number, {selection: LineSegments; preview: LineSegments}>()
    /** 每世界的体素包围盒（无方块时缺省） */
    const bounds = new Map<number, {min: [number, number, number]; max: [number, number, number]}>()
    /** 需要重算包围盒的世界（清除方块 / 载入后） */
    const boundsDirty = new Set<number>()
    let nextId = 1
    let selectedId: number | undefined
    const panelInfo: EntityPanelInfo[] = []
    const sourceEvents = createEmitter<SourceEventMap>()

    const rebuildPanelInfo = (): void => {
        panelInfo.length = 0
        for (const w of worlds) {
            panelInfo.push({
                id: w.id,
                type: TYPE,
                badgeLabel: BADGE_LABEL,
                badgeColor: BADGE_COLOR,
                rowText: w.rowText,
            })
        }
    }

    const refreshRowText = (world: BuildingWorld): void => {
        world.rowText = formatRowText(world)
        /* 同步面板行文本（panelInfo 在渲染时按引用读取） */
        const info = panelInfo.find(entry => entry.id === world.id)
        if (info !== undefined) info.rowText = world.rowText
    }

    const clearPropGroup = (world: BuildingWorld): void => {
        for (const child of [...world.propGroup.children]) {
            removeSceneGlow(scene, child)
            world.propGroup.remove(child)
            if (child instanceof Mesh) child.geometry.dispose()
            else if (child instanceof Group) disposePropMesh(child)
        }
    }

    /** 依据道具数据重建按材质合并的静态道具网格与轻量点光源锚点 */
    const rebuildPropMeshes = (world: BuildingWorld): void => {
        clearPropGroup(world)
        const {meshes, glowAnchors} = buildMergedPropMeshes(world.props)
        for (const mesh of meshes) world.propGroup.add(mesh)
        for (const {anchor, kind} of glowAnchors) {
            world.propGroup.add(anchor)
            setSceneGlow(scene, anchor, kind)
        }
    }

    /** 扫描全部 chunk 重算体素包围盒（仅选中世界按需调用） */
    const recomputeBounds = (world: BuildingWorld): void => {
        let min: [number, number, number] | undefined
        let max: [number, number, number] | undefined
        for (const [key, data] of world.chunks) {
            const [cx, cy, cz] = parseChunkKey(key)
            for (let i = 0; i < data.length; i++) {
                if (data[i] === 0) continue
                const lz = i % CHUNK_SIZE
                const ly = Math.floor(i / CHUNK_SIZE) % CHUNK_SIZE
                const lx = Math.floor(i / (CHUNK_SIZE * CHUNK_SIZE))
                const wx = cx * CHUNK_SIZE + lx
                const wy = cy * CHUNK_SIZE + ly
                const wz = cz * CHUNK_SIZE + lz
                if (min === undefined || max === undefined) {
                    min = [wx, wy, wz]
                    max = [wx, wy, wz]
                } else {
                    min[0] = Math.min(min[0], wx)
                    min[1] = Math.min(min[1], wy)
                    min[2] = Math.min(min[2], wz)
                    max[0] = Math.max(max[0], wx)
                    max[1] = Math.max(max[1], wy)
                    max[2] = Math.max(max[2], wz)
                }
            }
        }
        if (min !== undefined && max !== undefined) bounds.set(world.id, {min, max})
        else bounds.delete(world.id)
    }

    const refreshSelectionOutline = (world: BuildingWorld): void => {
        const overlay = overlays.get(world.id)
        if (overlay === undefined) return
        const box = bounds.get(world.id)
        if (box === undefined) {
            hideBoxOutline(overlay.selection)
            return
        }
        setBoxOutline(overlay.selection, box.min, box.max)
    }

    const markChunk = (world: BuildingWorld, cx: number, cy: number, cz: number): void => {
        const key = chunkKey(cx, cy, cz)
        world.dirty.add(key)
        world.colliderDirty.add(key)
    }

    const writeBlock = (
        world: BuildingWorld,
        lx: number, ly: number, lz: number,
        value: number,
        shape: VoxelShapeCode = VOXEL_SHAPE_CUBE,
    ): void => {
        writeVoxel(world.chunks, lx, ly, lz, value)
        writeVoxelShape(world.shapes, lx, ly, lz, value === 0 ? VOXEL_SHAPE_CUBE : shape)
        const cx = chunkCoordOf(lx)
        const cy = chunkCoordOf(ly)
        const cz = chunkCoordOf(lz)
        markChunk(world, cx, cy, cz)
        /* 面剔除跨 chunk：边界体素写入会改变相邻 chunk 的可见面，需一并失效 */
        const localX = chunkLocalOf(lx)
        const localY = chunkLocalOf(ly)
        const localZ = chunkLocalOf(lz)
        if (localX === 0) markChunk(world, cx - 1, cy, cz)
        if (localX === CHUNK_SIZE - 1) markChunk(world, cx + 1, cy, cz)
        if (localY === 0) markChunk(world, cx, cy - 1, cz)
        if (localY === CHUNK_SIZE - 1) markChunk(world, cx, cy + 1, cz)
        if (localZ === 0) markChunk(world, cx, cy, cz - 1)
        if (localZ === CHUNK_SIZE - 1) markChunk(world, cx, cy, cz + 1)
        // 凹角遮蔽跨越两轴边界，仅额外刷新斜邻渲染块。
        const dx = chunkCoordOf(lx - 1) - cx || chunkCoordOf(lx + 1) - cx
        const dy = chunkCoordOf(ly - 1) - cy || chunkCoordOf(ly + 1) - cy
        const dz = chunkCoordOf(lz - 1) - cz || chunkCoordOf(lz + 1) - cz
        if (dx && dy) world.dirty.add(chunkKey(cx + dx, cy + dy, cz))
        if (dx && dz) world.dirty.add(chunkKey(cx + dx, cy, cz + dz))
        if (dy && dz) world.dirty.add(chunkKey(cx, cy + dy, cz + dz))
        if (value === 0) {
            /* 清除后包围盒可能收缩：标记为待重算 */
            boundsDirty.add(world.id)
            return
        }
        const box = bounds.get(world.id)
        if (box === undefined) {
            bounds.set(world.id, {min: [lx, ly, lz], max: [lx, ly, lz]})
        } else {
            box.min[0] = Math.min(box.min[0], lx)
            box.min[1] = Math.min(box.min[1], ly)
            box.min[2] = Math.min(box.min[2], lz)
            box.max[0] = Math.max(box.max[0], lx)
            box.max[1] = Math.max(box.max[1], ly)
            box.max[2] = Math.max(box.max[2], lz)
        }
    }

    const createWorld = (config: BuildingConfig, x: number, y: number, z: number, yawQuarter: number): BuildingWorld => {
        const id = nextId++
        const yaw = yawQuarter * Math.PI / 2
        const group = new Group()
        group.position.set(x, y, z)
        group.rotation.y = yaw
        scene.add(group)

        const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z)
        const q = new Quaternion().setFromEuler(new Euler(0, yaw, 0))
        bodyDesc.setRotation({x: q.x, y: q.y, z: q.z, w: q.w})
        const body = shared.world.createRigidBody(bodyDesc)

        const chunks: ChunkStore = new Map()
        const shapes: ShapeStore = new Map()
        const props: BuildingProp[] = []
        const propGroup = new Group()
        group.add(propGroup)
        const selection = createBoxOutline('selection')
        const preview = createBoxOutline('preview')
        group.add(selection)
        group.add(preview)
        overlays.set(id, {selection, preview})
        boundsDirty.add(id)
        const dirty = new Set<string>()
        const colliderDirty = new Set<string>()
        const world: BuildingWorld = {
            id, config: {...config}, group, body, chunks, shapes, props, propGroup, dirty, colliderDirty, yawQuarter, rowText: '',
        }
        renderers.set(id, createWorldMeshRenderer(group, chunks, dirty, shapes, options?.renderChunkRadius))
        colliders.set(id, createWorldColliderManager(shared.world, body, chunks, shapes))
        return world
    }

    /** 清空世界的体素与已构建网格 / 碰撞体（保留世界实体与自由道具） */
    const clearWorldChunks = (world: BuildingWorld): void => {
        renderers.get(world.id)?.clear()
        colliders.get(world.id)?.clear()
        world.chunks.clear()
        world.shapes.clear()
        world.dirty.clear()
        world.colliderDirty.clear()
        bounds.delete(world.id)
        boundsDirty.add(world.id)
    }

    const add = (
        config: BuildingConfig,
        x: number,
        y: number,
        z: number,
        yawQuarter = 0,
        skipGenerate = false,
    ): BuildingWorld => {
        const world = createWorld(config, x, y, z, yawQuarter)
        if (!skipGenerate) {
            const writer: BlockWriter = {
                set: (lx, ly, lz, material: SurfaceMaterialId, shape?: VoxelShapeCode) =>
                    writeBlock(world, lx, ly, lz, SURFACE_MATERIAL_INDEX[material], shape),
                clear: (lx, ly, lz) => writeBlock(world, lx, ly, lz, 0),
            }
            generateBuilding(config, writer)
            if (config.recipe === 'stormveil_segment') {
                for (const prop of getStormveilSegmentProps(config)) {
                    world.props.push({
                        kind: prop.kind,
                        material: prop.material,
                        position: [prop.position[0], prop.position[1], prop.position[2]],
                        yawQuarter: prop.yawQuarter,
                    })
                }
                if (world.props.length > 0) rebuildPropMeshes(world)
            }
            for (const key of world.chunks.keys()) {
                world.dirty.add(key)
                world.colliderDirty.add(key)
            }
        }
        worlds.push(world)
        refreshRowText(world)
        rebuildPanelInfo()
        return world
    }

    const stampStructure = (id: number, spec: BuildingStructureSpec): void => {
        const world = worlds.find(w => w.id === id)
        if (world === undefined) return
        const writer: BlockWriter = {
            set: (lx, ly, lz, material: SurfaceMaterialId, shape?: VoxelShapeCode) =>
                writeBlock(world, lx, ly, lz, SURFACE_MATERIAL_INDEX[material], shape),
            clear: (lx, ly, lz) => writeBlock(world, lx, ly, lz, 0),
        }
        switch (spec.kind) {
            case 'stairs':
                stairs(writer, spec.ox, spec.oy, spec.oz, spec.dirQuarter, spec.steps, spec.width, spec.material, spec.run)
                break
            case 'spiral_stairs':
                spiralStairs(writer, spec.ox, spec.oy, spec.oz, spec.radius, spec.totalRise, spec.material)
                break
            case 'pillar':
                pillar(writer, spec.ox, spec.oy, spec.oz, spec.height, spec.material, spec.thick)
                break
            case 'dougong':
                dougong(writer, spec.ox, spec.oy, spec.oz, spec.material)
                break
            case 'pitched_roof':
                pitchedRoof(
                    writer, spec.ox, spec.oy, spec.oz,
                    spec.sizeX, spec.sizeZ, spec.height, spec.material, spec.ridgeAxis,
                )
                break
            case 'corridor':
                corridor(
                    writer, spec.x0, spec.z0, spec.x1, spec.z1,
                    spec.y, spec.width, spec.material, spec.railing, spec.railMaterial,
                )
                break
            case 'floor_slab':
                floorSlab(writer, spec.ox, spec.oy, spec.oz, spec.sizeX, spec.sizeZ, spec.material)
                break
            case 'pointed_arch':
                pointedArchOpening(writer, spec.cx, spec.by, spec.cz, spec.spanAxis, spec.width, spec.height, spec.depth, spec.frameMaterial)
                break
            case 'crenellation_wall':
                crenellationWall(writer, spec.ox, spec.oy, spec.oz, spec.dirQuarter, spec.length, spec.height, spec.thickness, spec.material, spec.trimMaterial)
                break
            case 'flying_buttress':
                flyingButtress(writer, spec.ox, spec.oy, spec.oz, spec.dirQuarter, spec.span, spec.rise, spec.width, spec.material, spec.trimMaterial)
                break
            case 'gothic_spire':
                gothicSpire(writer, spec.ox, spec.oy, spec.oz, spec.sizeX, spec.sizeZ, spec.height, spec.material, spec.trimMaterial)
                break
        }
        refreshRowText(world)
    }

    const getAnchors = (id: number) => {
        const world = worlds.find(w => w.id === id)
        return world === undefined ? [] : buildingAnchors(world.config)
    }

    const updateConfig = (id: number, config: BuildingConfig): void => {
        const world = worlds.find(w => w.id === id)
        if (!world) return
        clearWorldChunks(world)
        const writer: BlockWriter = {
            set: (lx, ly, lz, material: SurfaceMaterialId, shape?: VoxelShapeCode) =>
                writeBlock(world, lx, ly, lz, SURFACE_MATERIAL_INDEX[material], shape),
            clear: (lx, ly, lz) => writeBlock(world, lx, ly, lz, 0),
        }
        generateBuilding(config, writer)
        world.config = {...config}
        for (const key of world.chunks.keys()) {
            world.dirty.add(key)
            world.colliderDirty.add(key)
        }
        refreshRowText(world)
    }

    const spawnAt = (x: number, y: number, z: number): void => {
        add(DEFAULT_BUILDING_CONFIG, x, y, z)
    }

    const remove = (id: number): void => {
        const idx = worlds.findIndex(w => w.id === id)
        if (idx === -1) return
        const world = worlds[idx]
        const wasSelected = selectedId === id
        sourceEvents.emit('delete', id, wasSelected)
        if (wasSelected) select(undefined)
        renderers.get(id)?.dispose()
        renderers.delete(id)
        colliders.get(id)?.dispose()
        colliders.delete(id)
        clearPropGroup(world)
        overlays.delete(id)
        bounds.delete(id)
        boundsDirty.delete(id)
        scene.remove(world.group)
        shared.world.removeRigidBody(world.body)
        worlds.splice(idx, 1)
        rebuildPanelInfo()
    }

    const select = (id: number | undefined): BuildingWorld | undefined => {
        if (selectedId !== undefined && selectedId !== id) {
            const previous = overlays.get(selectedId)
            if (previous) hideBoxOutline(previous.selection)
        }
        setRegionPreview(undefined)
        selectedId = id
        sourceEvents.emit('select', id)
        if (id === undefined) return undefined
        const world = worlds.find(w => w.id === id)
        if (world !== undefined) {
            recomputeBounds(world)
            boundsDirty.delete(id)
            refreshSelectionOutline(world)
        }
        return world
    }

    const getSelected = (): BuildingWorld | undefined =>
        selectedId === undefined ? undefined : worlds.find(w => w.id === selectedId)

    const getSelectedId = (): number | undefined => selectedId

    const setTransform = (
        id: number,
        pos: {x: number; y: number; z: number},
        rotDeg: {x: number; y: number; z: number},
    ): void => {
        const world = worlds.find(w => w.id === id)
        if (!world) return
        const yawQuarter = ((Math.round(rotDeg.y / 90) % 4) + 4) % 4
        const yaw = yawQuarter * Math.PI / 2
        world.yawQuarter = yawQuarter
        world.group.position.set(pos.x, pos.y, pos.z)
        world.group.rotation.y = yaw
        world.body.setTranslation({x: pos.x, y: pos.y, z: pos.z}, true)
        const q = new Quaternion().setFromEuler(new Euler(0, yaw, 0))
        world.body.setRotation({x: q.x, y: q.y, z: q.z, w: q.w}, true)
        refreshRowText(world)
    }

    const setBlock = (
        id: number,
        x: number, y: number, z: number,
        material?: SurfaceMaterialId,
        shape?: VoxelShapeCode,
    ): void => {
        const world = worlds.find(w => w.id === id)
        if (!world) return
        writeBlock(world, x, y, z, material === undefined ? 0 : SURFACE_MATERIAL_INDEX[material], shape)
        refreshRowText(world)
    }

    const getBlockMaterial = (id: number, x: number, y: number, z: number): SurfaceMaterialId | undefined => {
        const world = worlds.find(w => w.id === id)
        if (!world) return undefined
        const value = getBlock(world.chunks, x, y, z)
        return value === 0 ? undefined : MATERIAL_INDEX_TO_ID[value]
    }

    const fillRegion = (
        id: number,
        x0: number, y0: number, z0: number,
        x1: number, y1: number, z1: number,
        material?: SurfaceMaterialId,
    ): void => {
        const world = worlds.find(w => w.id === id)
        if (!world) return
        const minX = Math.min(x0, x1)
        const maxX = Math.max(x0, x1)
        const minY = Math.min(y0, y1)
        const maxY = Math.max(y0, y1)
        const minZ = Math.min(z0, z1)
        const maxZ = Math.max(z0, z1)
        const count = (maxX - minX + 1) * (maxY - minY + 1) * (maxZ - minZ + 1)
        if (count > MAX_FILL_BLOCKS) return
        const value = material === undefined ? 0 : SURFACE_MATERIAL_INDEX[material]
        for (let x = minX; x <= maxX; x++) {
            for (let y = minY; y <= maxY; y++) {
                for (let z = minZ; z <= maxZ; z++) writeBlock(world, x, y, z, value)
            }
        }
        refreshRowText(world)
    }

    const replaceMaterial = (id: number, from: SurfaceMaterialId, to: SurfaceMaterialId): void => {
        const world = worlds.find(w => w.id === id)
        if (!world) return
        const fromIndex = SURFACE_MATERIAL_INDEX[from]
        const toIndex = SURFACE_MATERIAL_INDEX[to]
        if (fromIndex === toIndex) return
        for (const [key, data] of world.chunks) {
            let changed = false
            for (let i = 0; i < data.length; i++) {
                if (data[i] === fromIndex) {
                    data[i] = toIndex
                    changed = true
                }
            }
            if (changed) {
                world.dirty.add(key)
                world.colliderDirty.add(key)
            }
        }
        refreshRowText(world)
    }

    const replaceMaterialInRegion = (
        id: number,
        from: SurfaceMaterialId,
        to: SurfaceMaterialId,
        x0: number, y0: number, z0: number,
        x1: number, y1: number, z1: number,
    ): void => {
        const world = worlds.find(w => w.id === id)
        if (!world) return
        const fromIndex = SURFACE_MATERIAL_INDEX[from]
        const toIndex = SURFACE_MATERIAL_INDEX[to]
        if (fromIndex === toIndex) return
        const minX = Math.min(x0, x1)
        const maxX = Math.max(x0, x1)
        const minY = Math.min(y0, y1)
        const maxY = Math.max(y0, y1)
        const minZ = Math.min(z0, z1)
        const maxZ = Math.max(z0, z1)
        const count = (maxX - minX + 1) * (maxY - minY + 1) * (maxZ - minZ + 1)
        if (count > MAX_FILL_BLOCKS) return
        for (let x = minX; x <= maxX; x++) {
            for (let y = minY; y <= maxY; y++) {
                for (let z = minZ; z <= maxZ; z++) {
                    if (getBlock(world.chunks, x, y, z) === fromIndex) {
                        writeBlock(world, x, y, z, toIndex, getBlockShape(world.shapes, x, y, z))
                    }
                }
            }
        }
        refreshRowText(world)
    }

    const stampPrefab = (id: number, config: BuildingConfig, x: number, y: number, z: number): void => {
        const world = worlds.find(w => w.id === id)
        if (!world) return
        const writer: BlockWriter = {
            set: (lx, ly, lz, material, shape) =>
                writeBlock(world, lx + x, ly + y, lz + z, SURFACE_MATERIAL_INDEX[material], shape),
            clear: (lx, ly, lz) => writeBlock(world, lx + x, ly + y, lz + z, 0),
        }
        generateBuilding(config, writer)
        refreshRowText(world)
    }

    const placeProp = (
        id: number,
        kind: BuildingPropKind,
        material: SurfaceMaterialId,
        x: number, y: number, z: number,
        yawQuarter: number,
    ): void => {
        const world = worlds.find(w => w.id === id)
        if (!world) return
        world.props.push({kind, material, position: [x, y, z], yawQuarter})
        rebuildPropMeshes(world)
        refreshRowText(world)
    }

    const placeProps = (id: number, items: readonly BuildingProp[]): void => {
        if (items.length === 0) return
        const world = worlds.find(w => w.id === id)
        if (!world) return
        for (const item of items) {
            world.props.push({
                kind: item.kind,
                material: item.material,
                position: [item.position[0], item.position[1], item.position[2]],
                yawQuarter: item.yawQuarter,
            })
        }
        rebuildPropMeshes(world)
        refreshRowText(world)
    }

    const updateProp = (
        id: number,
        index: number,
        partial: Partial<Pick<BuildingProp, 'material' | 'yawQuarter'>>,
    ): void => {
        const world = worlds.find(w => w.id === id)
        if (!world) return
        const prop = world.props[index]
        if (prop === undefined) return
        if (partial.material !== undefined) prop.material = partial.material
        if (partial.yawQuarter !== undefined) prop.yawQuarter = partial.yawQuarter
        rebuildPropMeshes(world)
        refreshRowText(world)
    }

    const removeProp = (id: number, index: number): void => {
        const world = worlds.find(w => w.id === id)
        if (!world) return
        if (index < 0 || index >= world.props.length) return
        world.props.splice(index, 1)
        rebuildPropMeshes(world)
        refreshRowText(world)
    }

    /** 区域预览：先隐藏所有预览，再按需显示目标世界 */
    const setRegionPreview = (
        worldId: number | undefined,
        min?: readonly [number, number, number],
        max?: readonly [number, number, number],
    ): void => {
        for (const overlay of overlays.values()) hideBoxOutline(overlay.preview)
        if (worldId === undefined || min === undefined || max === undefined) return
        const overlay = overlays.get(worldId)
        if (overlay === undefined) return
        setBoxOutline(overlay.preview, min, max)
    }

    const localPoint = new Vector3()
    const pickBlock = (raycaster: Raycaster): BlockPick | undefined => {
        let best: {world: BuildingWorld; hit: Intersection} | undefined
        for (const world of worlds) {
            const renderer = renderers.get(world.id)
            if (renderer === undefined) continue
            const meshes = renderer.getPickMeshes()
            if (meshes.length === 0) continue
            const hits = raycaster.intersectObjects(meshes, false)
            if (hits.length === 0) continue
            if (best === undefined || hits[0].distance < best.hit.distance) {
                best = {world, hit: hits[0]}
            }
        }
        if (best === undefined) return undefined

        const {world, hit} = best
        world.group.updateWorldMatrix(true, false)
        localPoint.copy(hit.point)
        world.group.worldToLocal(localPoint)
        const faceNormal = hit.face?.normal
        const rawNx = faceNormal ? faceNormal.x : 0
        const rawNy = faceNormal ? faceNormal.y : 1
        const rawNz = faceNormal ? faceNormal.z : 0
        /* 主导轴对齐整数法线（供笔刷邻格放置）；`+ 0` 归一化 -0 */
        const ax = Math.abs(rawNx)
        const ay = Math.abs(rawNy)
        const az = Math.abs(rawNz)
        const normal: [number, number, number] = ax >= ay && ax >= az
            ? [(rawNx >= 0 ? 1 : -1) | 0, 0, 0]
            : ay >= az
                ? [0, (rawNy >= 0 ? 1 : -1) | 0, 0]
                : [0, 0, (rawNz >= 0 ? 1 : -1) | 0]
        /* 用原始面法线轻微内推，兼容斜坡 / 台阶等非轴对齐三角面 */
        const block: [number, number, number] = [
            Math.floor((localPoint.x - rawNx * VOXEL_SIZE * 0.02) / VOXEL_SIZE) | 0,
            Math.floor((localPoint.y - rawNy * VOXEL_SIZE * 0.02) / VOXEL_SIZE) | 0,
            Math.floor((localPoint.z - rawNz * VOXEL_SIZE * 0.02) / VOXEL_SIZE) | 0,
        ]
        return {worldId: world.id, block, normal}
    }

    const getSaveWorlds = (): BuildingWorldSaveData[] =>
        worlds.map(world => ({
            origin: [world.group.position.x, world.group.position.y, world.group.position.z],
            yawQuarter: world.yawQuarter,
            ...encodeWorldChunks(world.chunks, world.shapes),
            props: world.props.map(prop => ({
                kind: prop.kind,
                material: prop.material,
                position: [prop.position[0], prop.position[1], prop.position[2]],
                yawQuarter: prop.yawQuarter,
            })),
            ...(world.owner !== undefined ? {owner: world.owner} : {}),
        }))

    const loadSaveWorlds = (list: BuildingWorldSaveData[]): BuildingWorld[] => {
        const created: BuildingWorld[] = []
        for (const data of list) {
            const [x, y, z] = data.origin
            const world = createWorld({...DEFAULT_BUILDING_CONFIG, recipe: 'saved'}, x, y, z, data.yawQuarter)
            if (data.owner !== undefined) world.owner = data.owner
            const decoded = decodeWorldChunksWithShapes(data.palette, data.chunks)
            for (const [key, value] of decoded.chunks) {
                world.chunks.set(key, value)
                world.dirty.add(key)
                world.colliderDirty.add(key)
            }
            for (const [key, value] of decoded.shapes) world.shapes.set(key, value)
            /* 道具：非法种类 / 材质安全跳过 */
            for (const prop of data.props ?? []) {
                if (!BUILDING_PROP_KINDS.some(kind => kind === prop.kind)) continue
                if (SURFACE_MATERIAL_INDEX[prop.material] === undefined) continue
                world.props.push({
                    kind: prop.kind,
                    material: prop.material,
                    position: [prop.position[0], prop.position[1], prop.position[2]],
                    yawQuarter: prop.yawQuarter,
                })
            }
            rebuildPropMeshes(world)
            worlds.push(world)
            created.push(world)
            refreshRowText(world)
        }
        rebuildPanelInfo()
        return created
    }

    const cameraLocal = new Vector3()
    const updateView: BuildingGeneratorContext['updateView'] = (camera, _dt, job) => {
        for (const world of worlds) {
            world.group.updateWorldMatrix(true, false)
            cameraLocal.copy(camera.position)
            world.group.worldToLocal(cameraLocal)
            const renderer = renderers.get(world.id)
            renderer?.update(cameraLocal, job, world.id)
            if (world.chunks.size > 0) {
                world.propGroup.visible = (renderer?.getPickMeshes().length ?? 0) > 0
            }
            colliders.get(world.id)?.update(cameraLocal, world.colliderDirty)
        }
        /* 选中世界的包围盒变化后刷新选中高亮（每帧至多一次重算） */
        if (selectedId !== undefined && boundsDirty.has(selectedId)) {
            const world = worlds.find(w => w.id === selectedId)
            if (world !== undefined) {
                recomputeBounds(world)
                refreshSelectionOutline(world)
            }
            boundsDirty.delete(selectedId)
        }
    }

    const syncPositions = (): void => {
        /* 静态建筑世界不参与物理步进：位置由 add/setTransform 决定，无需逐帧同步 */
    }

    const ctxWithoutPanel: Omit<BuildingGeneratorContext, 'panel'> = {
        type: TYPE,
        events: sourceEvents,
        panelInfo,
        add,
        stampStructure,
        getAnchors,
        updateConfig,
        spawnAt,
        remove,
        select,
        getSelected,
        getSelectedId,
        getAll: () => worlds,
        getEntityList: () => worlds.map(w => ({id: w.id, mesh: w.group})),
        getMeshes: () => {
            const meshes = []
            for (const world of worlds) {
                const renderer = renderers.get(world.id)
                if (renderer) meshes.push(...renderer.getPickMeshes())
            }
            return meshes
        },
        syncPositions,
        setTransform,
        setBlock,
        getBlockMaterial,
        fillRegion,
        replaceMaterial,
        replaceMaterialInRegion,
        stampPrefab,
        placeProp,
        placeProps,
        updateProp,
        removeProp,
        setRegionPreview,
        pickBlock,
        getSaveWorlds,
        loadSaveWorlds,
        updateView,
        prepareCollision: paths => {
            let ready = true
            for (const world of worlds) {
                if (!colliders.get(world.id)?.prepare(world.group, paths, world.colliderDirty)) ready = false
            }
            return ready
        },
    }
    return {
        ...ctxWithoutPanel,
        panel: createBuildingPanel(ctxWithoutPanel),
    }
}
