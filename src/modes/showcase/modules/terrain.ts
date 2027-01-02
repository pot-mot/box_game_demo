import type {ShowcaseModule} from '../module.ts'
import {BoxGeometry, Group, Mesh, MeshBasicMaterial, SphereGeometry, Vector3, type Object3D} from 'three'
import {ref} from 'vue'
import {setupShowcaseScene} from '../scene.ts'
import {setupClickFocus} from '../focus.ts'
import {createSharedWorld} from '../../../physics/world.ts'
import {createPhysicsEnv} from '../../../physics/env.ts'
import {createVelocitySnapshots} from '../../../physics/velocity_snapshots.ts'
import {setupFragmentEntities} from '../../../entity/fragment/common/physics/world.ts'
import {setupTerrain} from '../../../entity/terrain/common/physics/world.ts'
import {setupBuildingGenerator} from '../../../entity/building_generator/world.ts'
import {setupAreas} from '../../../entity/area/physics/world.ts'
import {setupBoxes} from '../../../entity/box/physics/world.ts'
import {setupInteractables} from '../../../entity/interactable/physics/world.ts'
import {setupItemEntities} from '../../../entity/item/physics/world.ts'
import {setupCharacterEntities} from '../../../entity/character/physics/world.ts'
import {setupSlopeBlocks} from '../../../entity/slope_block/physics/world.ts'
import {createItemModel} from '../../play/inventory_ui/silhouette.ts'
import {createOwnershipStore} from '../../../types/ownership_store.ts'
import {setupDioramas} from '../../../composition/diorama/world.ts'
import {deleteOwnedEntities} from '../../../composition/diorama/ownership.ts'
import {clampDioramaSize} from '../../../composition/diorama/blueprint.ts'
import {solveDioramaPlan, type Footprint} from '../../../composition/diorama/plan.ts'
import {DIORAMA_RECIPE_IDS, createDioramaBlueprint, findDioramaRecipe} from '../../../composition/diorama/recipes/index.ts'
import type {DioramaPorts, DioramaSizeSpec} from '../../../composition/diorama/types.ts'
import {
    BUILDING_RECIPE_IDS,
    PREFAB_PACKS,
    findPrefabPack,
    findPrefabSpecByRecipe,
    generatePrefabLayout,
    generateSnappedPrefabProps,
    type PrefabLayout,
} from '../../../entity/building_generator/types/index.ts'
import {BUILDING_PROP_KINDS} from '../../../entity/building_generator/props/kinds.ts'
import {createPropMesh, disposePropMesh} from '../../../entity/building_generator/render/prop_mesh.ts'
import {RECIPE_LABELS} from '../../../entity/building_generator/ui/labels.ts'
import type {BuildingConfig} from '../../../entity/building_generator/validation.ts'
import {CHUNK_SIZE, VOXEL_SIZE} from '../../../entity/building_generator/constants.ts'
import {SURFACE_MATERIAL_IDS, getSurfaceMaterial} from '../../../render/materials/index.ts'
import {
    buildingBoundsOf,
    captureBuildingOps,
    createStepStream,
    prepareDioramaStepStream,
    type StepGenerationStream,
} from '../building_generation_ops.ts'
import {
    TERRAIN_CAMERA_DISTANCE,
    TERRAIN_CAMERA_TARGET_Y,
    BUILDING_DEFAULT_OPS_PER_STEP,
    BUILDING_DEFAULT_STEPS_PER_SEC,
} from '../constants.ts'
import type {StringLocaleKey} from '../../../i18n/index.ts'
import {mountVue} from '../../../ui/mount.ts'
import TerrainPanel, {type TargetCategory, type TargetOption} from './TerrainPanel.vue'

const SHOWCASE_RENDER_CHUNK_RADIUS = 16
const MAX_FRAME_CAMERA_DISTANCE = SHOWCASE_RENDER_CHUNK_RADIUS * CHUNK_SIZE * VOXEL_SIZE - 16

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

const sizeOfRecipe = (recipe: string): SizeSpec => {
    const prefab = findPrefabSpecByRecipe(recipe)
    if (prefab !== undefined) return {x: prefab.defaultSize.sizeX, y: prefab.defaultSize.sizeY, z: prefab.defaultSize.sizeZ}
    return BASE_RECIPE_SIZES[recipe] ?? {x: 8, y: 5, z: 8}
}

const defaultOpsForTarget = (category: TargetCategory, targetId: string): number => {
    if (category === 'diorama') return Math.max(BUILDING_DEFAULT_OPS_PER_STEP, 256)
    if (category === 'prefab' || targetId === 'dungeon' || targetId === 'stormveil_castle') {
        return Math.max(BUILDING_DEFAULT_OPS_PER_STEP, 128)
    }
    return BUILDING_DEFAULT_OPS_PER_STEP
}

interface OverlayEntry {
    readonly worldId: number
    readonly recipeId: string
    readonly origin: readonly [number, number, number]
    readonly layout: PrefabLayout
}

/**
 * 建筑与箱庭展示子模块：
 * - 「单独生成」模式：按「建筑 / 预制体 / 完整箱庭」二级分类选择目标，支持立即生成与逐步生成二选一 toggle，
 *   以及双维度速度控制（每步块数 / 每秒步数）与预计总耗时显示；
 * - 「预制体图鉴」模式：按风格包（PREFAB_PACKS）全景陈列全部预制模块、表面材质与装饰道具。
 */
export const terrainModule: ShowcaseModule = {
    id: 'terrain',
    title: 'showcase.module.terrain.title',
    description: 'showcase.module.terrain.desc',
    setup: host => {
        const sceneCtx = setupShowcaseScene(host.renderer)
        const shared = createSharedWorld()
        const physicsEnv = createPhysicsEnv()
        const velocitySnapshots = createVelocitySnapshots(shared.eventBus, () => physicsEnv.getAllBodies())
        const fragments = setupFragmentEntities(sceneCtx.scene, shared)
        const terrain = setupTerrain(sceneCtx.scene, shared, () => physicsEnv.getAllBodies())
        const building = setupBuildingGenerator(sceneCtx.scene, shared, {renderChunkRadius: SHOWCASE_RENDER_CHUNK_RADIUS})
        const area = setupAreas(sceneCtx.scene, physicsEnv)
        const box = setupBoxes(sceneCtx.scene, shared, {fragmentCtx: fragments, velocitySnapshots, physicsEnv})
        const interactable = setupInteractables(sceneCtx.scene, shared)
        const item = setupItemEntities(sceneCtx.scene, shared, createItemModel)
        const character = setupCharacterEntities(sceneCtx.scene, shared)
        const slopeBlock = setupSlopeBlocks(sceneCtx.scene, shared)
        const ownership = createOwnershipStore()

        const ports: DioramaPorts = {
            building,
            ownership,
            terrain,
            area,
            box,
            interactable,
            item,
            character,
            slopeBlock,
        }
        const dioramas = setupDioramas(sceneCtx.scene, ports)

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

        const targetsByCategory: Record<TargetCategory, readonly TargetOption[]> = {
            building: BUILDING_RECIPE_IDS
                .filter(id => findPrefabSpecByRecipe(id) === undefined && id !== 'stormveil_segment')
                .map(id => ({id, labelKey: RECIPE_LABELS[id]})),
            prefab: BUILDING_RECIPE_IDS
                .filter(id => findPrefabSpecByRecipe(id) !== undefined)
                .map(id => ({id, labelKey: RECIPE_LABELS[id]})),
            diorama: DIORAMA_RECIPE_IDS.map(id => ({
                id,
                labelKey: findDioramaRecipe(id)?.labelKey,
            })),
        }

        const form = ref<{
            viewMode: 'single' | 'gallery'
            category: TargetCategory
            targetId: string
            genMode: 'immediate' | 'step'
            packId: string
            seed: string
            sizeX: string
            sizeY: string
            sizeZ: string
            sizeConfigurable: boolean
            opsPerStep: string
            stepsPerSec: string
            playing: boolean
            cursor: number
            total: number
            showSockets: boolean
            showAnchors: boolean
        }>({
            viewMode: 'single',
            category: 'building',
            targetId: 'house',
            genMode: 'immediate',
            packId: PREFAB_PACKS[0]?.id ?? 'stormveil',
            seed: '1',
            sizeX: '',
            sizeY: '',
            sizeZ: '',
            sizeConfigurable: true,
            opsPerStep: String(BUILDING_DEFAULT_OPS_PER_STEP),
            stepsPerSec: String(BUILDING_DEFAULT_STEPS_PER_SEC),
            playing: false,
            cursor: 0,
            total: 0,
            showSockets: false,
            showAnchors: false,
        })

        let activeDioramaId: number | undefined
        let activeStepDioramaId: string | undefined
        let stepDioramaSeq = 0
        let activeStream: StepGenerationStream | undefined
        let customOpsPerStep = false
        let lastAutoOpsPerStep = String(BUILDING_DEFAULT_OPS_PER_STEP)
        let stepTimer = 0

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
            if (activeDioramaId !== undefined) {
                dioramas.removeCascade(activeDioramaId)
                activeDioramaId = undefined
            }
            if (activeStepDioramaId !== undefined) {
                deleteOwnedEntities(ownership, ports, activeStepDioramaId)
                activeStepDioramaId = undefined
            }
            for (const id of placedWorldIds) building.remove(id)
            placedWorldIds.length = 0
            overlayEntries.length = 0
            activeStream = undefined
            clearOverlaysAndStands()
        }

        const rebuildOverlays = (): void => {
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

        const frameBounds = (bounds: Footprint | undefined): void => {
            if (bounds === undefined) return
            const cx = (bounds.minX + bounds.maxX) / 2
            const cy = (bounds.minY + bounds.maxY) / 2
            const cz = (bounds.minZ + bounds.maxZ) / 2
            const span = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, bounds.maxZ - bounds.minZ)
            sceneCtx.orbit.target.set(cx, cy, cz)
            sceneCtx.orbit.setDistance(Math.min(MAX_FRAME_CAMERA_DISTANCE, Math.max(TERRAIN_CAMERA_DISTANCE, span * 1.45 + 14)))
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

        const normalizeSpeedInputs = (): void => {
            const opsPerStep = Math.max(1, Number.parseInt(form.value.opsPerStep, 10) || BUILDING_DEFAULT_OPS_PER_STEP)
            const stepsPerSec = Math.max(0.1, Number.parseFloat(form.value.stepsPerSec) || BUILDING_DEFAULT_STEPS_PER_SEC)
            form.value.opsPerStep = String(opsPerStep)
            form.value.stepsPerSec = String(stepsPerSec)
        }

        const applyBatch = (): void => {
            const opsPerStep = Math.max(1, Number.parseInt(form.value.opsPerStep, 10) || BUILDING_DEFAULT_OPS_PER_STEP)
            if (activeStream === undefined || form.value.cursor >= activeStream.total) {
                form.value.playing = false
                return
            }
            const done = activeStream.advance(opsPerStep)
            form.value.cursor += done
            if (done === 0 || form.value.cursor >= activeStream.total) form.value.playing = false
        }

        /** 按当前分类、目标与生成方式重建场景 */
        const buildSingle = (autoPlayInStep = false, resetCamera = false): void => {
            clearPlacedWorlds()
            normalizeSpeedInputs()
            form.value.playing = false
            stepTimer = 0

            const {category, targetId, genMode} = form.value
            const seed = Number.parseInt(form.value.seed, 10) || 0
            form.value.seed = String(seed)

            if (category === 'diorama') {
                const recipe = findDioramaRecipe(targetId)
                if (recipe === undefined) return
                let requestedSize: DioramaSizeSpec | undefined
                if (recipe.sizeBounds !== undefined) {
                    const def = recipe.sizeBounds.defaultSize
                    const clamped = clampDioramaSize({
                        sizeX: Number.parseInt(form.value.sizeX, 10) || def.sizeX,
                        sizeY: Number.parseInt(form.value.sizeY, 10) || def.sizeY,
                        sizeZ: Number.parseInt(form.value.sizeZ, 10) || def.sizeZ,
                    }, recipe.sizeBounds)
                    requestedSize = clamped
                    form.value.sizeX = String(clamped.sizeX)
                    form.value.sizeY = String(clamped.sizeY)
                    form.value.sizeZ = String(clamped.sizeZ)
                    form.value.sizeConfigurable = true
                } else {
                    form.value.sizeConfigurable = false
                }

                const blueprint = createDioramaBlueprint(targetId, seed, requestedSize)
                if (blueprint === undefined) return

                if (genMode === 'immediate') {
                    const plan = solveDioramaPlan(blueprint, {x: 0, y: 0, z: 0}, 0)
                    const entity = dioramas.add(blueprint, 0, 0, 0, 0)
                    activeDioramaId = entity.id
                    form.value.cursor = 1
                    form.value.total = 1
                    if (resetCamera) frameBounds(buildingBoundsOf(plan))
                } else {
                    const stepId = `showcase-diorama-${++stepDioramaSeq}`
                    const prepared = prepareDioramaStepStream(blueprint, ports, stepId)
                    activeStepDioramaId = stepId
                    activeStream = prepared.stream
                    form.value.cursor = 0
                    form.value.total = activeStream.total
                    form.value.playing = autoPlayInStep && activeStream.total > 0
                    if (resetCamera) frameBounds(prepared.bounds)
                }
                rebuildOverlays()
                return
            }

            /* 建筑 / 预制体 */
            form.value.sizeConfigurable = true
            const defaults = sizeOfRecipe(targetId)
            const sizeX = Math.max(1, Number.parseInt(form.value.sizeX, 10) || defaults.x)
            const sizeY = Math.max(1, Number.parseInt(form.value.sizeY, 10) || defaults.y)
            const sizeZ = Math.max(1, Number.parseInt(form.value.sizeZ, 10) || defaults.z)
            form.value.sizeX = String(sizeX)
            form.value.sizeY = String(sizeY)
            form.value.sizeZ = String(sizeZ)
            const config: BuildingConfig = {recipe: targetId, seed, sizeX, sizeY, sizeZ}
            const prefabLayout = generatePrefabLayout(config)

            if (genMode === 'immediate') {
                const world = building.add(config, 0, 0, 0)
                placedWorldIds.push(world.id)
                if (prefabLayout !== undefined) {
                    attachPrefabProps(world.id, config)
                    overlayEntries.push({worldId: world.id, recipeId: targetId, origin: [0, 0, 0], layout: prefabLayout})
                }
                form.value.cursor = 1
                form.value.total = 1
            } else {
                const world = building.add(config, 0, 0, 0, 0, true)
                placedWorldIds.push(world.id)
                const blockOps = captureBuildingOps(config)
                const ensureWorld = (): number => world.id
                const stages = [
                    ...(blockOps.length > 0 ? [{kind: 'blocks' as const, ensureWorld, ops: blockOps}] : []),
                    ...(prefabLayout !== undefined
                        ? [{
                            kind: 'props' as const,
                            ensureWorld,
                            items: generateSnappedPrefabProps(config).map(prop => ({
                                kind: prop.kind,
                                material: prop.material,
                                position: [prop.position[0] + 0.5, prop.position[1] + 0.5, prop.position[2] + 0.5] as [number, number, number],
                                yawQuarter: prop.yawQuarter,
                            })),
                        }]
                        : []),
                ]
                if (prefabLayout !== undefined) {
                    overlayEntries.push({worldId: world.id, recipeId: targetId, origin: [0, 0, 0], layout: prefabLayout})
                }
                activeStream = createStepStream(building, stages)
                form.value.cursor = 0
                form.value.total = activeStream.total
                form.value.playing = autoPlayInStep && activeStream.total > 0
            }

            rebuildOverlays()
            if (resetCamera) {
                const maxSize = Math.max(sizeX, sizeY, sizeZ)
                sceneCtx.orbit.target.set(sizeX / 2, sizeY / 2, sizeZ / 2)
                sceneCtx.orbit.setDistance(Math.min(MAX_FRAME_CAMERA_DISTANCE, Math.max(TERRAIN_CAMERA_DISTANCE, maxSize * 1.6 + 12)))
            }
        }

        /** 按所选风格预制包在场地上全景陈列全部预制模块、材质与装饰件 */
        const buildGallery = (): void => {
            clearPlacedWorlds()
            form.value.playing = false
            form.value.cursor = 0
            form.value.total = 0
            const pack = findPrefabPack(form.value.packId) ?? PREFAB_PACKS[0]
            if (pack === undefined) return

            const cols = 4
            const cellX = 36
            const cellZ = 36
            const offsetX = -((cols - 1) * cellX) / 2
            const offsetZ = -34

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
                const world = building.add(cfg, ox, 0, oz, 0)
                placedWorldIds.push(world.id)
                attachPrefabProps(world.id, cfg)
                const layout = generatePrefabLayout(cfg)
                if (layout !== undefined) {
                    overlayEntries.push({worldId: world.id, recipeId: spec.recipeId, origin: [ox, 0, oz], layout})
                }
            })
            buildAssetStand(-62, 0)
            rebuildOverlays()
            sceneCtx.orbit.target.set(0, 8, 0)
            sceneCtx.orbit.setDistance(76)
        }

        const selectTarget = (category: TargetCategory, targetId: string): void => {
            form.value.viewMode = 'single'
            form.value.category = category
            form.value.targetId = targetId
            if (category === 'diorama') {
                const bounds = findDioramaRecipe(targetId)?.sizeBounds
                form.value.sizeConfigurable = bounds !== undefined
                if (bounds !== undefined) {
                    form.value.sizeX = String(bounds.defaultSize.sizeX)
                    form.value.sizeY = String(bounds.defaultSize.sizeY)
                    form.value.sizeZ = String(bounds.defaultSize.sizeZ)
                }
            } else {
                const size = sizeOfRecipe(targetId)
                form.value.sizeConfigurable = true
                form.value.sizeX = String(size.x)
                form.value.sizeY = String(size.y)
                form.value.sizeZ = String(size.z)
            }
            if (!customOpsPerStep) {
                const autoOps = String(defaultOpsForTarget(category, targetId))
                form.value.opsPerStep = autoOps
                lastAutoOpsPerStep = autoOps
            }
            buildSingle(form.value.genMode === 'step', true)
        }

        const onSelectCategory = (category: TargetCategory): void => {
            const first = targetsByCategory[category][0]
            if (first !== undefined) selectTarget(category, first.id)
        }

        const onSwitchGenMode = (mode: 'immediate' | 'step'): void => {
            if (form.value.genMode === mode) return
            form.value.genMode = mode
            buildSingle(mode === 'step', false)
        }

        const onSpeedChange = (): void => {
            const parsedOps = Number.parseInt(form.value.opsPerStep, 10)
            if (parsedOps > 0 && form.value.opsPerStep !== lastAutoOpsPerStep) customOpsPerStep = true
            normalizeSpeedInputs()
        }

        const onParamsChange = (resetCamera = false): void => {
            if (form.value.viewMode === 'gallery') return
            buildSingle(form.value.genMode === 'step', resetCamera)
        }

        const onSwitchViewMode = (mode: 'single' | 'gallery'): void => {
            if (form.value.viewMode === mode) return
            form.value.viewMode = mode
            if (mode === 'gallery') buildGallery()
            else buildSingle(form.value.genMode === 'step', true)
        }

        const onSelectPack = (packId: string): void => {
            form.value.packId = packId
            if (form.value.viewMode === 'gallery') buildGallery()
        }

        selectTarget('building', 'house')

        const panelHandle = mountVue(TerrainPanel, {
            targetsByCategory,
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
            onSelectCategory,
            onSelectTarget: selectTarget,
            onSwitchGenMode,
            onSpeedChange,
            onParamsChange,
            onRegenerate: () => {
                if (form.value.viewMode === 'gallery') buildGallery()
                else buildSingle(form.value.genMode === 'step')
            },
            onStep: applyBatch,
            onPlay: () => {
                if (activeStream === undefined || form.value.cursor >= activeStream.total) {
                    buildSingle(true)
                    return
                }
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
                if (entry !== undefined) {
                    form.value.category = 'prefab'
                    form.value.targetId = entry.recipeId
                }
            },
        })

        const updater = (dt: number): void => {
            if (form.value.playing) {
                const stepsPerSec = Math.max(0.1, Number.parseFloat(form.value.stepsPerSec) || BUILDING_DEFAULT_STEPS_PER_SEC)
                const interval = 1 / stepsPerSec
                const maxStepsThisFrame = Math.max(1, Math.ceil(stepsPerSec * 0.1))
                stepTimer += Math.min(dt, 0.1)
                let executed = 0
                while (form.value.playing && stepTimer >= interval && executed < maxStepsThisFrame) {
                    stepTimer -= interval
                    applyBatch()
                    executed++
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
