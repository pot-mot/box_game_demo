import type {ShowcaseModule} from '../module.ts'
import {Vector3} from 'three'
import type {Object3D} from 'three'
import {setupShowcaseScene} from '../scene.ts'
import {setupClickFocus} from '../focus.ts'
import {createSharedWorld} from '../../../physics/world.ts'
import {setupTerrain} from '../../../entity/terrain/common/physics/world.ts'
import {setupBuildingGenerator} from '../../../entity/building_generator/world.ts'
import type {BuildingGeneratorContext} from '../../../entity/building_generator/types/index.ts'
import {BUILDING_RECIPE_IDS} from '../../../entity/building_generator/types/index.ts'
import {RECIPE_LABELS} from '../../../entity/building_generator/ui/labels.ts'
import type {BuildingConfig} from '../../../entity/building_generator/validation.ts'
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
import {reactive, ref} from 'vue'
import type {StringLocaleKey} from '../../../i18n/index.ts'
import {mountVue} from '../../../ui/mount.ts'
import TerrainPanel from './TerrainPanel.vue'

/** 地形生成器 id → 文案键（复用编辑模式 terrain_gen.*） */
const GENERATOR_LABELS: Record<string, StringLocaleKey> = {
    fbm: 'terrain_gen.fbm',
    sine: 'terrain_gen.sine',
    steps: 'terrain_gen.steps',
    flat: 'terrain_gen.flat',
}

interface SizeSpec {
    readonly x: number
    readonly y: number
    readonly z: number
}

/** 各配方默认初始化尺寸 */
const RECIPE_SIZES: Record<string, SizeSpec> = {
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
}

const sizeOf = (recipe: string): SizeSpec => RECIPE_SIZES[recipe] ?? {x: 8, y: 5, z: 8}

/**
 * 复杂地形与建筑子模块。
 *
 * 通过下拉选择单个建筑配方，调整种子 / 尺寸 / 地形，并用「单步 / 播放」观察体素生成过程。
 * 使用生产同一套 terrain + building generator（块存储、贪心合并、LOD、trimesh 碰撞）。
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

        let generatorId = TERRAIN_DEFAULT_GENERATOR
        const form = reactive({
            recipe: 'house', seed: '1', sizeX: '', sizeY: '', sizeZ: '',
            ops: String(BUILDING_DEFAULT_OPS_PER_STEP), playing: false, cursor: 0, total: 0,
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
        const applyBatch = (): void => {
            const opsPerStep = Math.max(1, Number.parseInt(form.ops, 10) || BUILDING_DEFAULT_OPS_PER_STEP)
            if (worldId === undefined || form.cursor >= ops.length) {
                form.playing = false
                return
            }
            const count = Math.max(1, Math.min(opsPerStep, ops.length - form.cursor))
            for (let i = 0; i < count; i++) {
                const op = ops[form.cursor + i]
                if (op !== undefined) building.setBlock(worldId, op.x, op.y, op.z, op.material)
            }
            form.cursor += count
            if (form.cursor >= ops.length) form.playing = false
        }

        const regenerate = (): void => {
            const {recipe} = form
            const defaults = sizeOf(recipe)
            const sizeX = Math.max(1, Number.parseInt(form.sizeX, 10) || defaults.x)
            const sizeY = Math.max(1, Number.parseInt(form.sizeY, 10) || defaults.y)
            const sizeZ = Math.max(1, Number.parseInt(form.sizeZ, 10) || defaults.z)
            const seed = Number.parseInt(form.seed, 10) || 0
            const config: BuildingConfig = {recipe, seed, sizeX, sizeY, sizeZ}
            Object.assign(form, {seed: String(seed), sizeX: String(sizeX), sizeY: String(sizeY), sizeZ: String(sizeZ)})
            form.playing = false
            stepTimer = 0
            if (worldId !== undefined) {
                building.remove(worldId)
                worldId = undefined
            }
            const y = (terrain.getHeightAt(0, 0, 20) ?? 0) + 0.05
            const world = building.add(config, 0, y, 0)
            worldId = world.id
            ops = captureBuildingOps(config)
            /* 先清掉完整生成结果，再从第一块开始逐步回放 */
            for (const op of ops) building.setBlock(world.id, op.x, op.y, op.z)
            form.cursor = 0
            form.total = ops.length
            const maxSize = Math.max(sizeX, sizeY, sizeZ)
            sceneCtx.orbit.target.set(sizeX / 2, y + sizeY / 2, sizeZ / 2)
            sceneCtx.orbit.setDistance(Math.max(TERRAIN_CAMERA_DISTANCE, maxSize * 1.6 + 12))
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
            regenerate()
        }
        const selectRecipe = (recipe: string): void => {
            const size = sizeOf(recipe)
            form.recipe = recipe
            form.sizeX = String(size.x)
            form.sizeY = String(size.y)
            form.sizeZ = String(size.z)
            form.ops = String(recipe === 'dungeon' ? Math.max(BUILDING_DEFAULT_OPS_PER_STEP, 128) : BUILDING_DEFAULT_OPS_PER_STEP)
            regenerate()
        }
        selectRecipe(form.recipe)
        const panelHandle = mountVue(TerrainPanel, {
            generators: TERRAIN_GENERATORS.map(id => ({id, labelKey: GENERATOR_LABELS[id]})),
            activeGenerator,
            recipes: BUILDING_RECIPE_IDS.map(id => ({id, labelKey: RECIPE_LABELS[id]})),
            form,
            onSelectGenerator: applyGenerator,
            onSelectRecipe: selectRecipe,
            onRegenerate: regenerate,
            onStep: applyBatch,
            onPlay: () => {
                if (form.cursor >= ops.length) regenerate()
                form.playing = !form.playing
            },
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
                    marker: new Vector3(world.group.position.x, world.group.position.y + 0.02, world.group.position.z),
                    markerScale: size * 0.5,
                }
            },
            onFocus: () => {},
        })

        const updater = (dt: number): void => {
            if (form.playing) {
                stepTimer += dt
                while (form.playing && stepTimer >= BUILDING_STEP_INTERVAL) {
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
                panelHandle.unmount()
                sceneCtx.dispose()
            },
        }
    },
}
