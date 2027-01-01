import type {ShowcaseModule} from '../module.ts'
import {BoxGeometry, Group, Mesh, MeshBasicMaterial, SphereGeometry, Vector3, type Object3D} from 'three'
import {ref} from 'vue'
import {setupShowcaseScene} from '../scene.ts'
import {setupClickFocus} from '../focus.ts'
import {createSharedWorld} from '../../../physics/world.ts'
import {setupTerrain} from '../../../entity/terrain/common/physics/world.ts'
import {setupBuildingGenerator} from '../../../entity/building_generator/world.ts'
import {
    BUILDING_RECIPE_IDS,
    PREFAB_PACKS,
    findPrefabPack,
    findPrefabSpecByRecipe,
    generatePrefabLayout,
    generateSnappedPrefabProps,
    type BuildingGeneratorContext,
    type PrefabLayout,
} from '../../../entity/building_generator/types/index.ts'
import {BUILDING_PROP_KINDS} from '../../../entity/building_generator/props/kinds.ts'
import {createPropMesh, disposePropMesh} from '../../../entity/building_generator/render/prop_mesh.ts'
import {RECIPE_LABELS} from '../../../entity/building_generator/ui/labels.ts'
import type {BuildingConfig} from '../../../entity/building_generator/validation.ts'
import {SURFACE_MATERIAL_IDS, getSurfaceMaterial} from '../../../render/materials/index.ts'
import {captureBuildingOps, type BuildingBlockOp} from '../building_generation_ops.ts'
import {
    TERRAIN_GRID_SIZE,
    TERRAIN_CELL_SIZE,
    TERRAIN_MIN_HEIGHT,
    TERRAIN_MAX_HEIGHT,
    TERRAIN_FRICTION,
    TERRAIN_DEFAULT_GENERATOR,
    TERRAIN_GENERATORS,
    TERRAIN_CAMERA_DISTANCE,
    TERRAIN_CAMERA_TARGET_Y,
    BUILDING_STEP_INTERVAL,
    BUILDING_DEFAULT_OPS_PER_STEP,
} from '../constants.ts'
import type {StringLocaleKey} from '../../../i18n/index.ts'
import {mountVue} from '../../../ui/mount.ts'
import TerrainPanel from './TerrainPanel.vue'

const GENERATOR_LABELS: Record<string, StringLocaleKey> = {
    fbm: 'terrain_gen.fbm',
    sine: 'terrain_gen.sine',
    steps: 'terrain_gen.steps',
    flat: 'terrain_gen.flat',
}

const SOCKET_COLORS: Record<string, number> = {
    passage: 0x38bdf8,
    one_way: 0xf59e0b,
    locked: 0xf97316,
    rooftop: 0x4ade80,
    vertical: 0x60a5fa,
    world_portal: 0xc084fc,
}

const ANCHOR_COLORS: Record<string, number> = {
    bonfire: 0xfbbf24,
    loot: 0xfde047,
    boss: 0xef4444,
    patrol: 0xf87171,
    sniper: 0xfb7185,
    ambush: 0xe11d48,
    key_guard: 0xd946ef,
    ladder: 0x38bdf8,
    elevator: 0x60a5fa,
    switch: 0x2dd4bf,
    gate: 0xf59e0b,
    one_way_door: 0xf59e0b,
    locked_door: 0xf97316,
    teleport: 0xa855f7,
    breakable: 0xa3a3a3,
}

interface SizeSpec {
    readonly x: number
    readonly y: number
    readonly z: number
}

const BASE_RECIPE_SIZES: Record<string, SizeSpec> = {
    house: {x: 8, y: 5, z: 8},
    tower: {x: 6, y: 12, z: 6},
    wall: {x: 10, y: 3, z: 1},
    platform: {x: 8, y: 1, z: 8},
    ruin: {x: 8, y: 5, z: 8},
    tree: {x: 5, y: 7, z: 5},
    stairs: {x: 6, y: 8, z: 6},
    spiral_stairs: {x: 7, y: 10, z: 7},
    bridge: {x: 12, y: 6, z: 5},
    great_hall: {x: 12, y: 8, z: 12},
    keep: {x: 14, y: 12, z: 14},
    dungeon: {x: 44, y: 20, z: 44},
    stormveil_castle: {x: 64, y: 36, z: 64},
}

const sizeOf = (recipe: string): SizeSpec => {
    const prefab = findPrefabSpecByRecipe(recipe)
    if (prefab !== undefined) return {x: prefab.defaultSize.sizeX, y: prefab.defaultSize.sizeY, z: prefab.defaultSize.sizeZ}
    return BASE_RECIPE_SIZES[recipe] ?? {x: 8, y: 5, z: 8}
}

interface OverlayEntry {
    readonly worldId: number
    readonly recipeId: string
    readonly origin: readonly [number, number, number]
    readonly layout: PrefabLayout
}

/**
 * 复杂地形、建筑与预制结构统一展示子模块：
 * - 「单建筑 / 预制体」模式：在起伏地形上单独生成任意基础建筑或模块化预制结构（支持即时完整生成与逐块回放，预制体装饰严格吸附于表面，并可叠加 Socket / 语义锚点线框）；
 * - 「预制体图鉴」模式：按风格包（PREFAB_PACKS）全景陈列全部预制模块、15 种表面材质与 13 种装饰道具，点击即可聚焦或切入单独生成。
 */
export const terrainModule: ShowcaseModule = {
    id: 'terrain',
    title: 'showcase.module.terrain.title',
    description: 'showcase.module.terrain.desc',
    setup: host => {
        const sceneCtx = setupShowcaseScene(host.renderer)
        const shared = createSharedWorld()
        const terrain = setupTerrain(sceneCtx.scene, shared, () => [])
        const building: BuildingGeneratorContext = setupBuildingGenerator(sceneCtx.scene, shared)

        sceneCtx.orbit.target.set(0, TERRAIN_CAMERA_TARGET_Y, 0)
        sceneCtx.orbit.setDistance(TERRAIN_CAMERA_DISTANCE)

        const overlayRoot = new Group()
        const assetStandRoot = new Group()
        sceneCtx.scene.add(overlayRoot, assetStandRoot)

        const overlayGeos: Array<BoxGeometry | SphereGeometry> = []
        const overlayMats: MeshBasicMaterial[] = []
        const standGeos: BoxGeometry[] = []
        const propGroups: Group[] = []
        const placedWorldIds: number[] = []
        const overlayEntries: OverlayEntry[] = []

        let generatorId = TERRAIN_DEFAULT_GENERATOR
        const form = ref<{
            viewMode: 'single' | 'gallery'
            packId: string
            recipe: string
            seed: string
            sizeX: string
            sizeY: string
            sizeZ: string
            ops: string
            playing: boolean
            cursor: number
            total: number
            showSockets: boolean
            showAnchors: boolean
        }>({
            viewMode: 'single',
            packId: PREFAB_PACKS[0]?.id ?? 'stormveil',
            recipe: 'house',
            seed: '1',
            sizeX: '',
            sizeY: '',
            sizeZ: '',
            ops: String(BUILDING_DEFAULT_OPS_PER_STEP),
            playing: false,
            cursor: 0,
            total: 0,
            showSockets: false,
            showAnchors: false,
        })
        let worldId: number | undefined
        let ops: BuildingBlockOp[] = []
        let stepTimer = 0

        const terrainId = terrain.add(
            {
                gridSize: TERRAIN_GRID_SIZE,
                cellSize: TERRAIN_CELL_SIZE,
                minHeight: TERRAIN_MIN_HEIGHT,
                maxHeight: TERRAIN_MAX_HEIGHT,
                friction: TERRAIN_FRICTION,
                generatorId,
            },
            0, 0, 0,
        ).id

        const activeGenerator = ref(generatorId)

        const clearOverlayMeshes = (): void => {
            overlayRoot.clear()
            for (const geo of overlayGeos) geo.dispose()
            overlayGeos.length = 0
            for (const mat of overlayMats) mat.dispose()
            overlayMats.length = 0
        }

        const clearOverlaysAndStands = (): void => {
            clearOverlayMeshes()
            assetStandRoot.clear()
            for (const g of propGroups) disposePropMesh(g)
            propGroups.length = 0
            for (const geo of standGeos) geo.dispose()
            standGeos.length = 0
        }

        const clearPlacedWorlds = (): void => {
            for (const id of placedWorldIds) building.remove(id)
            placedWorldIds.length = 0
            overlayEntries.length = 0
            worldId = undefined
            clearOverlaysAndStands()
        }

        const rebuildOverlays = (): void => {
            /* 立即释放旧线框几何与材质（资产展台保持不动，仅在切模式时清理） */
            clearOverlayMeshes()
            for (const entry of overlayEntries) {
                const [ox, oy, oz] = entry.origin
                if (form.value.showSockets) {
                    for (const socket of entry.layout.sockets) {
                        const geo = new BoxGeometry(0.9, 0.9, 0.9)
                        const mat = new MeshBasicMaterial({color: SOCKET_COLORS[socket.kind] ?? 0x38bdf8, wireframe: true})
                        overlayGeos.push(geo)
                        overlayMats.push(mat)
                        const mesh = new Mesh(geo, mat)
                        mesh.position.set(ox + socket.position[0] + 0.5, oy + socket.position[1] + 0.5, oz + socket.position[2] + 0.5)
                        overlayRoot.add(mesh)
                    }
                }
                if (form.value.showAnchors) {
                    for (const anchor of entry.layout.anchors) {
                        const geo = new SphereGeometry(0.45, 8, 6)
                        const mat = new MeshBasicMaterial({color: ANCHOR_COLORS[anchor.kind] ?? 0xfbbf24, wireframe: true})
                        overlayGeos.push(geo)
                        overlayMats.push(mat)
                        const mesh = new Mesh(geo, mat)
                        mesh.position.set(ox + anchor.position[0] + 0.5, oy + anchor.position[1] + 0.5, oz + anchor.position[2] + 0.5)
                        overlayRoot.add(mesh)
                    }
                }
            }
        }

        const attachPrefabProps = (id: number, config: BuildingConfig): void => {
            for (const prop of generateSnappedPrefabProps(config)) {
                building.placeProp(
                    id,
                    prop.kind,
                    prop.material,
                    prop.position[0] + 0.5,
                    prop.position[1] + 0.5,
                    prop.position[2] + 0.5,
                    prop.yawQuarter,
                )
            }
        }

        const buildAssetStand = (zRow: number, baseY: number): void => {
            const matStep = 2.6
            const matStartX = -((SURFACE_MATERIAL_IDS.length - 1) * matStep) / 2
            SURFACE_MATERIAL_IDS.forEach((matId, idx) => {
                const geo = new BoxGeometry(1.6, 1.6, 1.6)
                standGeos.push(geo)
                const mesh = new Mesh(geo, getSurfaceMaterial(matId))
                mesh.castShadow = true
                mesh.receiveShadow = true
                mesh.position.set(matStartX + idx * matStep, baseY + 0.8, zRow)
                assetStandRoot.add(mesh)
            })

            const propStep = 3.0
            const propStartX = -((BUILDING_PROP_KINDS.length - 1) * propStep) / 2
            BUILDING_PROP_KINDS.forEach((kind, idx) => {
                const material = kind === 'tattered_banner' ? 'banner_cloth'
                    : kind === 'brazier' || kind === 'iron_cage' || kind === 'wall_torch' ? 'wrought_iron'
                        : kind === 'scaffold' || kind === 'barrel_stack' ? 'aged_wood'
                            : 'dark_stone'
                const group = createPropMesh(kind, material, 0)
                group.position.set(propStartX + idx * propStep, baseY + 1.1, zRow + 4.5)
                propGroups.push(group)
                assetStandRoot.add(group)
            })
        }

        const applyBatch = (): void => {
            const opsPerStep = Math.max(1, Number.parseInt(form.value.ops, 10) || BUILDING_DEFAULT_OPS_PER_STEP)
            if (worldId === undefined || form.value.cursor >= ops.length) {
                form.value.playing = false
                return
            }
            const count = Math.max(1, Math.min(opsPerStep, ops.length - form.value.cursor))
            for (let i = 0; i < count; i++) {
                const op = ops[form.value.cursor + i]
                if (op !== undefined) building.setBlock(worldId, op.x, op.y, op.z, op.material, op.shape)
            }
            form.value.cursor += count
            if (form.value.cursor >= ops.length) form.value.playing = false
        }

        /** 单建筑 / 单预制体生成（immediate = true 直接完整呈现，否则从第 0 块进入逐块回放） */
        const buildSingle = (immediate = false): void => {
            clearPlacedWorlds()
            const {recipe} = form.value
            const defaults = sizeOf(recipe)
            const sizeX = Math.max(1, Number.parseInt(form.value.sizeX, 10) || defaults.x)
            const sizeY = Math.max(1, Number.parseInt(form.value.sizeY, 10) || defaults.y)
            const sizeZ = Math.max(1, Number.parseInt(form.value.sizeZ, 10) || defaults.z)
            const seed = Number.parseInt(form.value.seed, 10) || 0
            const config: BuildingConfig = {recipe, seed, sizeX, sizeY, sizeZ}
            Object.assign(form.value, {seed: String(seed), sizeX: String(sizeX), sizeY: String(sizeY), sizeZ: String(sizeZ)})
            form.value.playing = false
            stepTimer = 0

            const y = (terrain.getHeightAt(0, 0, 20) ?? 0) + 0.05
            const world = building.add(config, 0, y, 0)
            worldId = world.id
            placedWorldIds.push(world.id)

            const prefabLayout = generatePrefabLayout(config)
            if (prefabLayout !== undefined) {
                attachPrefabProps(world.id, config)
                overlayEntries.push({worldId: world.id, recipeId: recipe, origin: [0, y, 0], layout: prefabLayout})
            }

            if (immediate || recipe === 'stormveil_castle') {
                ops = []
                form.value.cursor = 1
                form.value.total = 1
            } else {
                ops = captureBuildingOps(config)
                for (const op of ops) building.setBlock(world.id, op.x, op.y, op.z)
                form.value.cursor = 0
                form.value.total = ops.length
            }
            rebuildOverlays()
            const maxSize = Math.max(sizeX, sizeY, sizeZ)
            sceneCtx.orbit.target.set(sizeX / 2, y + sizeY / 2, sizeZ / 2)
            sceneCtx.orbit.setDistance(Math.max(TERRAIN_CAMERA_DISTANCE, maxSize * 1.6 + 12))
        }

        /** 按所选风格预制包在场地上全景陈列全部预制模块、材质与装饰件 */
        const buildGallery = (): void => {
            clearPlacedWorlds()
            form.value.playing = false
            ops = []
            form.value.cursor = 0
            form.value.total = 0
            const pack = findPrefabPack(form.value.packId) ?? PREFAB_PACKS[0]
            if (pack === undefined) return

            const cols = 4
            const cellX = 36
            const cellZ = 36
            const offsetX = -((cols - 1) * cellX) / 2
            const offsetZ = -34
            const baseY = (terrain.getHeightAt(0, 0, 20) ?? 0) + 0.5

            pack.specs.forEach((spec, idx) => {
                const col = idx % cols
                const row = Math.floor(idx / cols)
                const ox = Math.round(offsetX + col * cellX - spec.defaultSize.sizeX / 2)
                const oz = Math.round(offsetZ + row * cellZ - spec.defaultSize.sizeZ / 2)
                const cfg: BuildingConfig = {
                    recipe: spec.recipeId,
                    seed: 101 + idx * 7,
                    sizeX: spec.defaultSize.sizeX,
                    sizeY: spec.defaultSize.sizeY,
                    sizeZ: spec.defaultSize.sizeZ,
                }
                const world = building.add(cfg, ox, baseY, oz, 0)
                placedWorldIds.push(world.id)
                attachPrefabProps(world.id, cfg)
                const layout = generatePrefabLayout(cfg)
                if (layout !== undefined) {
                    overlayEntries.push({worldId: world.id, recipeId: spec.recipeId, origin: [ox, baseY, oz], layout})
                }
            })
            buildAssetStand(-62, baseY)
            rebuildOverlays()
            sceneCtx.orbit.target.set(0, baseY + 8, 0)
            sceneCtx.orbit.setDistance(76)
        }

        const regenerate = (immediate = false): void => {
            if (form.value.viewMode === 'gallery') buildGallery()
            else buildSingle(immediate)
        }

        const applyGenerator = (next: string): void => {
            generatorId = next
            activeGenerator.value = next
            terrain.updateConfig(terrainId, {
                gridSize: TERRAIN_GRID_SIZE,
                cellSize: TERRAIN_CELL_SIZE,
                minHeight: TERRAIN_MIN_HEIGHT,
                maxHeight: TERRAIN_MAX_HEIGHT,
                friction: TERRAIN_FRICTION,
                generatorId,
            })
            regenerate(form.value.viewMode === 'gallery' || findPrefabSpecByRecipe(form.value.recipe) !== undefined)
        }

        const selectRecipe = (recipe: string, immediate = false): void => {
            const size = sizeOf(recipe)
            form.value.viewMode = 'single'
            form.value.recipe = recipe
            form.value.sizeX = String(size.x)
            form.value.sizeY = String(size.y)
            form.value.sizeZ = String(size.z)
            const isPrefab = findPrefabSpecByRecipe(recipe) !== undefined
            form.value.ops = String(recipe === 'dungeon' || isPrefab ? Math.max(BUILDING_DEFAULT_OPS_PER_STEP, 128) : BUILDING_DEFAULT_OPS_PER_STEP)
            buildSingle(immediate || isPrefab)
        }

        const onSwitchViewMode = (mode: 'single' | 'gallery'): void => {
            if (form.value.viewMode === mode) return
            form.value.viewMode = mode
            if (mode === 'gallery') buildGallery()
            else buildSingle(findPrefabSpecByRecipe(form.value.recipe) !== undefined)
        }

        const onSelectPack = (packId: string): void => {
            form.value.packId = packId
            if (form.value.viewMode === 'gallery') buildGallery()
        }

        selectRecipe(form.value.recipe, false)

        const panelHandle = mountVue(TerrainPanel, {
            generators: TERRAIN_GENERATORS.map(id => ({id, labelKey: GENERATOR_LABELS[id]})),
            activeGenerator,
            recipes: BUILDING_RECIPE_IDS.map(id => ({id, labelKey: RECIPE_LABELS[id]})),
            packs: PREFAB_PACKS.map(p => ({
                id: p.id,
                titleKey: p.titleKey as StringLocaleKey,
                specs: p.specs.map(s => ({
                    id: s.id,
                    recipeId: s.recipeId,
                    labelKey: RECIPE_LABELS[s.recipeId] ?? 'recipe.keep',
                })),
            })),
            form: form.value,
            onSwitchViewMode,
            onSelectPack,
            onSelectGenerator: applyGenerator,
            onSelectRecipe: (recipe: string) => selectRecipe(recipe, findPrefabSpecByRecipe(recipe) !== undefined),
            onSpawnImmediate: () => regenerate(true),
            onRegenerate: () => regenerate(false),
            onStep: applyBatch,
            onPlay: () => {
                if (form.value.cursor >= ops.length) buildSingle(false)
                form.value.playing = !form.value.playing
            },
            onToggleOverlays: rebuildOverlays,
        })

        const focus = setupClickFocus<number>({
            scene: sceneCtx.scene,
            camera: sceneCtx.camera,
            domElement: host.renderer.domElement,
            orbit: sceneCtx.orbit,
            getObjects: () => building.getMeshes(),
            resolve: hit => {
                const worlds = building.getAll()
                let node: Object3D | null = hit.object
                while (node !== null && !worlds.some(w => w.group === node)) node = node.parent
                if (node === null) return undefined
                const world = worlds.find(w => w.group === node)
                if (world === undefined) return undefined
                const size = Math.max(world.config.sizeX, world.config.sizeY, world.config.sizeZ)
                return {
                    point: hit.point.clone(),
                    value: world.id,
                    distance: size * 1.2 + 4,
                    marker: new Vector3(
                        world.group.position.x + world.config.sizeX / 2,
                        world.group.position.y + 0.04,
                        world.group.position.z + world.config.sizeZ / 2,
                    ),
                    markerScale: size * 0.45,
                }
            },
            onFocus: id => {
                if (id === null) return
                const entry = overlayEntries.find(e => e.worldId === id)
                if (entry !== undefined) form.value.recipe = entry.recipeId
            },
        })

        const updater = (dt: number): void => {
            if (form.value.playing) {
                stepTimer += dt
                while (form.value.playing && stepTimer >= BUILDING_STEP_INTERVAL) {
                    stepTimer -= BUILDING_STEP_INTERVAL
                    applyBatch()
                }
            } else {
                stepTimer = 0
            }
            building.updateView(sceneCtx.camera, dt)
            sceneCtx.followGrid()
            sceneCtx.orbit.update(dt)
            focus.update(dt)
            host.renderer.render(sceneCtx.scene, sceneCtx.camera)
        }

        return {
            updater,
            dispose: () => {
                focus.dispose()
                clearPlacedWorlds()
                sceneCtx.scene.remove(overlayRoot, assetStandRoot)
                panelHandle.unmount()
                sceneCtx.dispose()
            },
        }
    },
}
