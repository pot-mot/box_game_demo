import {TEST_PLAYER_CONFIG} from './player_fixture.ts'
import RAPIER from '@dimforge/rapier3d-compat'
import {Color, InstancedMesh, PerspectiveCamera, Scene} from 'three'
import {beforeAll, expect, it, onTestFinished, vi} from 'vitest'
import {ref} from 'vue'
import {createLiveStream} from '../modes/play/streaming/live.ts'
import {setupStartupScreen, type StartupHandlers} from '../modes/startup_screen.ts'
import {cacheSaveData, clearCachedSaveData, loadCachedSaveData} from '../save_load/cache.ts'
import {TERRAIN_CONFIG_DEFAULTS} from '../entity/terrain/constants.ts'
import {createSharedWorld} from '../physics/world.ts'
import {createPhysicsEnv} from '../physics/env.ts'
import {createVelocitySnapshots} from '../physics/velocity_snapshots.ts'
import {createFixedStepStepper} from '../physics/fixed_step.ts'
import {FIXED_TIME_STEP} from '../physics/constants.ts'
import {setupFragmentEntities} from '../entity/fragment/common/physics/world.ts'
import {setupTerrain} from '../entity/terrain/common/physics/world.ts'
import {setupBuildingGenerator} from '../entity/building_generator/world.ts'
import {setupInteractables, defaultInteractableConfig, buildLadderClimbState} from '../entity/interactable'
import {setupItemEntities} from '../entity/item'
import {createItemModel} from '../modes/play/inventory_ui/silhouette.ts'
import {setupCharacterEntities} from '../entity/character/physics/world.ts'
import {setupBoxes} from '../entity/box/physics/world.ts'
import {boxPresetConfig} from '../entity/box/presets.ts'
import type {CollisionRecord} from '../entity/box/types'
import {setupAreas} from '../entity/area/physics/world.ts'
import {DEFAULT_AREA_CONFIG} from '../entity/area/validation.ts'
import {ENTITY_RENDER_RADIUS} from '../modes/play/streaming/constants.ts'
import {STREAM_RADII} from '../world/constants.ts'
import {setupSlopeBlocks} from '../entity/slope_block/physics/world.ts'
import {setupDioramas} from '../composition/diorama/world.ts'
import {createStormveilBlueprint, STORMVEIL_SIZE_BOUNDS} from '../composition/diorama/recipes/stormveil'
import {stormveilGuardConfig} from '../composition/diorama/recipes/stormveil/constants.ts'
import {createLiveSimulation} from '../modes/play/streaming/simulation.ts'
import {parseSaveData} from '../save_load/validation.ts'
import {createOwnershipStore} from '../types/ownership_store.ts'
import {collectWorldState} from '../save_load/serialize.ts'
import {loadWorldFromData} from '../save_load/deserialize.ts'
import {convertPlaySave} from '../save_load/play_coordinates.ts'
import {createSceneOrigin, preparePlaySave} from '../modes/play/scene_origin.ts'
import {biomeEnemy, planWorld, sampleBiome, worldPosition} from '../world'
import {createMemoryWorldStore} from '../save_load/world_storage'
import {exportWorld, importWorld, loadCheckpoint, saveCheckpoint} from '../modes/play/world_archive.ts'
import {freezeGeneratedWorld, indexGeneratedEntities, planDioramaNode, restoreGeneratedWorld} from '../modes/play/region_content.ts'
import {createCharacterSupportState} from '../character/state/support.ts'
import {setupPlayMode} from '../modes/play'
import {createInputRegistry} from '../input/registry.ts'
import type {EntityInfoSource} from '../entity/common/types/entity_info.ts'
import type {GameMode} from '../modes/constants.ts'

beforeAll(async () => { await RAPIER.init() })

const setup = () => {
    const scene = new Scene()
    const camera = new PerspectiveCamera()
    const shared = createSharedWorld()
    const physicsEnv = createPhysicsEnv()
    const velocitySnapshots = createVelocitySnapshots(shared.eventBus, () => physicsEnv.getAllBodies())
    const fragments = setupFragmentEntities(scene, shared)
    const terrain = setupTerrain(scene, shared, () => physicsEnv.getAllBodies())
    const building = setupBuildingGenerator(scene, shared)
    const interactable = setupInteractables(scene, shared)
    const item = setupItemEntities(scene, shared, createItemModel)
    const character = setupCharacterEntities(scene, shared)
    const box = setupBoxes(scene, shared, {fragmentCtx: fragments, velocitySnapshots, physicsEnv})
    const area = setupAreas(scene, physicsEnv)
    const slopeBlock = setupSlopeBlocks(scene, shared)
    const ownership = createOwnershipStore()
    const diorama = setupDioramas(scene, {building, ownership, terrain, area, box, interactable, item, character, slopeBlock})
    const sources = {box, 'fragment/common': fragments, terrain, area, building_generator: building,
        interactable, item, character, slope_block: slopeBlock, diorama}
    const systems = new Map<string, EntityInfoSource>(Object.entries(sources))
    const shiftControls = vi.fn()
    const origin = createSceneOrigin(shared, camera, sources, shiftControls)
    const save = (mode: 'play' | 'edit') => convertPlaySave(
        collectWorldState(systems, [terrain], mode, camera.position, camera.rotation, undefined, ownership),
        origin.coordinates, 'save', false,
    )
    onTestFinished(() => {
        shared.eventQueue.free()
        shared.world.free()
    })
    return {shared, scene, camera, sources, origin, save, systems, ownership, shiftControls}
}

it('缓存持久化截取嵌套响应式数据的当前值，读回后可深拷贝', () => {
    onTestFinished(clearCachedSaveData)
    const teleports = ref(['gate'])
    cacheSaveData({entities: [], modeInfo: {play: {teleports: teleports.value}}})
    teleports.value.push('tower')
    const restored = loadCachedSaveData()?.data
    expect(structuredClone(restored)?.modeInfo?.play?.teleports).toEqual(['gate'])
})

it.each(['edit', 'play'] as const satisfies readonly GameMode[])('启动页从文件或缓存恢复箱庭导出到 %s', async mode => {
    const first = setup()
    first.sources.diorama.add(createStormveilBlueprint(42, STORMVEIL_SIZE_BOUNDS.min), 0, 0, 0)
    const raw = JSON.stringify(first.save('edit'))
    const parsed = parseSaveData(JSON.parse(raw) as unknown)
    expect(parsed.skipped).toEqual([])
    onTestFinished(clearCachedSaveData)
    for (const fromFile of [true, false]) {
        clearCachedSaveData()
        if (!fromFile) cacheSaveData(parsed.data)
        const start = vi.fn<StartupHandlers['onStart']>()
        const screen = setupStartupScreen({onStart: start})
        onTestFinished(screen.unmount)
        if (fromFile) {
            const input = screen.host.querySelector<HTMLInputElement>('.startup-file-input')!
            Object.defineProperty(input, 'files', {value: [new File([raw], 'castle.json')]})
            input.dispatchEvent(new Event('change'))
            await vi.waitFor(() => expect(loadCachedSaveData()).toBeTruthy())
        }
        screen.host.querySelectorAll<HTMLButtonElement>('.startup-modes button')[mode === 'edit' ? 0 : 1].click()
        const [selected, data] = start.mock.calls[0]
        expect(selected).toBe(mode)
        if (!data) throw new Error('启动页未传递存档')
        expect(() => structuredClone(data)).not.toThrow()
        const second = setup()
        const local = mode === 'play' ? preparePlaySave(data, second.origin) : data
        const result = loadWorldFromData(local, second.systems, [second.sources.terrain], second.ownership)
        expect(result.editCameraPos).toBeDefined()
        expect(second.sources.diorama.getAll()).toHaveLength(1)
        expect(second.sources.character.getAll()).toHaveLength(data.entities.filter(e => e.type === 'character').length)
        expect(second.sources.area.getAll()).toHaveLength(data.entities.filter(e => e.type === 'area').length)
    }
})

it('固定步越区死亡落回出生区，保存死亡动画、离屏再占领与读档保持一致', () => {
    const {camera, shared, sources, origin, ownership, systems} = setup()
    const {character, terrain} = sources
    const simulation = createLiveSimulation(character, origin.coordinates, shared, camera, ownership, () => 42)
    character.add(TEST_PLAYER_CONFIG, 3, 0, 3)
    character.add(stormveilGuardConfig(), 10, 0, 10)
    const guard = character.getAll()[1]
    simulation.tick(FIXED_TIME_STEP, new Map([['0,0', 'active']]))
    const key = simulation.spawnIds.get(guard.state.identity.id)!
    expect(simulation.state('0,0')?.status).toBe('hostile')
    expect(simulation.state('0,0')?.anchors[0].members).toEqual([biomeEnemy(10, 10, 42)])
    guard.body.setTranslation({x: 300, y: 1, z: 0}, true)
    guard.state.timers.dropsSpawned = true
    expect(simulation.death(guard)).toBe(true)
    expect(simulation.death(guard)).toBe(false)
    simulation.secure()
    expect(simulation.state('0,0')?.status).toBe('safe')
    expect(simulation.state('0,0')?.deadEntityIds).toEqual([key])
    const save = () => {
        const data = collectWorldState(systems, [terrain], 'play', camera.position, camera.rotation,
            {play: {simulation: simulation.snapshot()}}, ownership, simulation.spawnIds)
        return parseSaveData(JSON.parse(JSON.stringify(data)) as unknown).data
    }
    expect(save().entities.filter(e => e.type === 'character')).toHaveLength(1)
    character.remove(guard.state.identity.id)
    character.getPlayerCharacter()!.body.setTranslation({x: 400, y: 1, z: 0}, true)
    camera.position.set(400, 2, 0)
    createFixedStepStepper(shared, [character])(FIXED_TIME_STEP, 0)
    simulation.tick(1, new Map([['1,0', 'active']]))
    simulation.tick(700, new Map([['1,0', 'active']]))
    expect(character.getAll()).toHaveLength(1)
    simulation.tick(FIXED_TIME_STEP, new Map([['1,0', 'active'], ['0,0', 'distant']]))
    expect(simulation.state('0,0')?.status).toBe('contested')
    const data = save()
    expect(data.entities.filter(e => e.type === 'character')).toHaveLength(2)
    const restored = setup()
    const next = createLiveSimulation(restored.sources.character, restored.origin.coordinates,
        restored.shared, restored.camera, restored.ownership, () => 0)
    next.reset(data.modeInfo?.play?.simulation)
    loadWorldFromData(data, restored.systems, [restored.sources.terrain], restored.ownership, next.spawnIds)
    expect(next.snapshot()).toEqual(simulation.snapshot())
    expect(next.worldSeed).toBe(42)
    expect(restored.sources.character.getAll()).toHaveLength(2)
})

it('传送等待实际物理步刷新查询，缺少承托时保留玩家位置', () => {
    const {scene, camera, sources, shared, origin} = setup()
    const {character, terrain, building_generator: building} = sources
    character.add(TEST_PLAYER_CONFIG, 0, 1, 0)
    const player = character.getPlayerCharacter()!
    const stream = createLiveStream(scene, camera, shared, origin.coordinates, character, building, [terrain])
    const step = createFixedStepStepper(shared, [character])
    stream.teleport({x: 50, y: 0, z: 0})
    expect(stream.prepare()).toBe(true)
    expect(player.body.translation().x).toBe(0)
    step(FIXED_TIME_STEP, 0)
    stream.prepare()
    expect(player.body.translation().x).toBe(50)
    stream.teleport({x: 600, y: 0, z: 0})
    stream.prepare()
    step(FIXED_TIME_STEP, FIXED_TIME_STEP)
    stream.prepare()
    expect(player.body.translation().x).toBe(50)
    stream.reset()
})

it('远处角色休眠后不推进状态，移动平台唤醒沿途角色，换原点后恢复不重生', () => {
    const {scene, camera, sources, shared, origin, save} = setup()
    const {character, terrain, building_generator: building} = sources
    character.add(TEST_PLAYER_CONFIG, 0, 1, 0)
    character.add({...TEST_PLAYER_CONFIG, isPlayer: false}, 1024, 1, 0)
    const npc = character.getAll()[1]
    const update = vi.spyOn(npc.stateMachine, 'update')
    const stream = createLiveStream(scene, camera, shared, origin.coordinates, character, building, [terrain])
    expect(stream.prepare()).toBe(true)
    expect(npc.body.isEnabled()).toBe(false)
    expect(npc.appearanceGroup.visible).toBe(false)
    character.update(FIXED_TIME_STEP)
    expect(update).not.toHaveBeenCalled()
    const flights = vi.spyOn(character, 'visitFlights').mockImplementationOnce(visit =>
        visit({x: 980, y: 1, z: 0}, {x: 220, y: 0, z: 0}))
    stream.prepare()
    expect(npc.body.isEnabled()).toBe(true)
    flights.mockRestore()
    stream.prepare()
    expect(npc.body.isEnabled()).toBe(false)
    const platform = shared.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(1024, 0, 0))
    shared.movingSupports.set(platform.handle, {v: {x: 0, y: 1, z: 0}, w: {x: 0, y: 0, z: 0}})
    stream.prepare()
    expect(npc.body.isEnabled()).toBe(true)
    shared.movingSupports.clear()
    stream.prepare()
    expect(npc.body.isEnabled()).toBe(false)
    const player = character.getPlayerCharacter()!
    player.body.setTranslation({x: 1024, y: 1, z: 0}, true)
    origin.beforePhysicsStep(player.body.translation())
    stream.prepare()
    character.update(FIXED_TIME_STEP)
    expect(update).toHaveBeenCalledOnce()
    expect(npc.body.translation().x).toBeCloseTo(0)
    expect(save('play').entities.filter(e => e.type === 'character')).toHaveLength(2)
    stream.reset()
})

it('远景减少三角形但保留逐点边界与原始碰撞，退出恢复完整索引和雾', () => {
    const {scene, camera, sources, shared, origin} = setup()
    const {character, terrain, building_generator: building} = sources
    const gridSize = 33
    const patch = terrain.add({...TERRAIN_CONFIG_DEFAULTS, gridSize}, 256, 0, 0)
    const index = patch.mesh.geometry.getIndex()!
    const original = index.array.slice()
    const collision = patch.mainCollider
    const stream = createLiveStream(scene, camera, shared, origin.coordinates, character, building, [terrain])
    const fog = scene.fog
    stream.render()
    const count = patch.mesh.geometry.drawRange.count
    expect(count).toBeLessThan(original.length)
    const retained = new Set(index.array.slice(0, count))
    for (let i = 0; i < gridSize; i++) {
        expect(retained.has(i)).toBe(true)
        expect(retained.has(i * gridSize)).toBe(true)
    }
    expect(patch.mainCollider).toBe(collision)
    stream.reset()
    expect(scene.fog).toBe(fog)
    expect(index.array).toEqual(original)
})

it('跨区远景共边同色，换原点再挂载保留植被、雾色与存档，复位释放实例', () => {
    const {scene, camera, sources, shared, origin, save} = setup()
    const {character, terrain, building_generator: building} = sources
    const background = new Color()
    scene.background = background
    const config = {...TERRAIN_CONFIG_DEFAULTS, gridSize: 33, cellSize: 1}
    const west = terrain.add(config, 10000, 0, 0)
    const east = terrain.add(config, 10032, 0, 0)
    camera.position.set(10000, 10, 0)
    const before = save('play')
    const stream = createLiveStream(scene, camera, shared, origin.coordinates, character, building, [terrain], () => 73)
    const colors = west.mesh.geometry.getAttribute('color')
    const original = colors.array.slice()
    stream.render()
    stream.render()
    const tinted = colors.array.slice()
    expect(tinted).not.toEqual(original)
    expect(tinted.slice(-33 * 3)).toEqual(east.mesh.geometry.getAttribute('color').array.slice(0, 33 * 3))
    const shrubs = west.mesh.children.find(child => child instanceof InstancedMesh)!
    const instances = shrubs.instanceMatrix.array.slice()
    const release = vi.spyOn(shrubs, 'dispose')
    expect(scene.fog?.color.toArray()).toEqual(sampleBiome(10000, 0, 73).fog)
    expect(scene.background).toBe(scene.fog?.color)
    expect(save('play')).toEqual(before)
    camera.position.z = 512
    stream.render()
    expect(west.mesh.visible).toBe(false)
    expect(release).toHaveBeenCalledOnce()
    camera.position.z = 0
    stream.render()
    expect(west.mesh.visible).toBe(true)
    expect(colors.array).toEqual(tinted)
    stream.reset()
    expect(release).toHaveBeenCalledOnce()
    expect(scene.background).toBe(background)
    expect(colors.array).toEqual(original)
    origin.beforePhysicsStep(camera.position)
    stream.render()
    expect(colors.array).toEqual(tinted)
    expect(west.mesh.children.find(child => child instanceof InstancedMesh)?.instanceMatrix.array).toEqual(instances)
    expect(scene.fog?.color.toArray()).toEqual(sampleBiome(10000, 0, 73).fog)
    stream.reset()
})

it('游玩控制器固定步内连续正负越界，飞行高度、相机跟随和玩家存档不跳变', () => {
    createInputRegistry()
    const {scene, shared, camera, sources, origin, shiftControls, save} = setup()
    const {character} = sources
    character.add({...TEST_PLAYER_CONFIG, flightEnabled: true}, 0, 100, 0)
    const player = character.getPlayerCharacter()!
    const controller = setupPlayMode(scene, camera, {domElement: document.createElement('canvas')}, shared,
        [sources.terrain], character, vi.fn(), {worldOrigin: origin, onReturnHome: vi.fn()})
    shiftControls.mockImplementation(controller.shiftOrigin!)
    try {
        const step = createFixedStepStepper(shared, [character], {beforeStep: controller.beforePhysicsStep})
        character.setPlayerMove(0, 0, false, 0, 1, false, 0, false, true)
        for (let i = 0; i < 30; i++) step(FIXED_TIME_STEP, i * FIXED_TIME_STEP)
        expect(player.stateMachine.currentState).toBe('flying')
        expect(player.body.gravityScale()).toBe(0)
        for (const x of [1024, 2048, -2048, 0]) {
            const local = origin.coordinates.toRuntime(worldPosition(x, 100, 0))
            player.body.setTranslation(local, true)
            character.resetRenderState(player.state.identity.id)
            step(FIXED_TIME_STEP, 0)
            controller.renderUpdate(FIXED_TIME_STEP)
            expect(origin.coordinates.originOffset.x).toBe(x)
            expect(player.stateMachine.currentState).toBe('flying')
            expect(player.body.translation().y).toBeCloseTo(100, 1)
            expect(Math.abs(camera.position.x)).toBeLessThan(20)
            expect(save('play').entities.find(e => e.type === 'character')?.position[0]).toBeCloseTo(x)
        }
        expect(shiftControls).toHaveBeenCalledTimes(4)
        player.body.setTranslation({x: 1023.9, y: 100, z: 0}, true)
        character.syncTrueTransforms()
        character.resetRenderState(player.state.identity.id)
        for (let i = 0; i < 12; i++) {
            character.setPlayerMove(1, 0, false, 1, 0)
            step(FIXED_TIME_STEP, i * FIXED_TIME_STEP)
            controller.renderUpdate(FIXED_TIME_STEP)
        }
        expect(origin.coordinates.originRevision).toBe(5)
        expect(player.body.translation().x).toBeGreaterThan(0)
        expect(Math.abs(camera.position.x)).toBeLessThan(20)
    } finally {
        controller.dispose?.()
    }
})

it('游玩跨区保留升降梯速度、AI 记忆、锁脚、梯子过渡与相机，远距读档后恢复世界位置', () => {
    const {shared, camera, sources, origin, save, shiftControls} = setup()
    const {character, interactable} = sources
    const x = -10240.25
    const z = 8192.5
    camera.position.set(x, 4, z)
    character.add(TEST_PLAYER_CONFIG, x, 1, z)
    const player = character.getPlayerCharacter()!
    character.spawnAt(x + 4, 1, z)
    character.activateAI()
    const npc = character.getAll()[1]
    npc.state.ai.lastSeenTarget.x = x
    npc.state.ai.lastSeenTarget.z = z
    const lift = interactable.getById(interactable.add(defaultInteractableConfig('elevator'), x, 0, z).id)!
    const ladder = interactable.getById(interactable.add(defaultInteractableConfig('ladder'), x, 0, z).id)!
    const climb = buildLadderClimbState(ladder, character.getPlayerLadderClearance())!
    character.startPlayerLadderClimb(climb, 'bottom')
    const support = createCharacterSupportState(2)
    player.state.support = support
    support.locked.fill(1)
    support.surface[0] = shared.groundBody.handle
    support.surface[1] = lift.body.handle
    support.anchorX[0] = x
    support.anchorX[1] = 0.25
    interactable.activate(lift.id)
    const step = createFixedStepStepper(shared, [], {beforeStep: dt => {
        interactable.update(dt)
        character.applySupportCarry(dt)
        origin.beforePhysicsStep(player.body.translation())
    }})
    step(FIXED_TIME_STEP, 0)
    step(FIXED_TIME_STEP, FIXED_TIME_STEP)
    expect(shiftControls).toHaveBeenCalledExactlyOnceWith(10240, -8192)
    expect(shared.movingSupports.get(lift.body.handle)?.v.x).toBe(0)
    expect(lift.base.x).toBe(-0.25)
    expect(camera.position.z).toBe(0.5)
    expect(player.state.interaction.ladder?.exitTopX).toBeCloseTo(climb.exitTopX + 10240)
    expect(support.anchorX[0]).toBe(-0.25)
    expect(support.anchorX[1]).toBe(0.25)
    expect(npc.state.ai.lastSeenTarget).toMatchObject({x: -0.25, z: 0.5})
    expect(character.getOrigin(npc.state.identity.id)?.x).toBeCloseTo(3.75)
    const saved = save('play')
    expect(saved.modeInfo?.play?.cameraInfo?.position).toEqual([x, 4, z])
    const restored = setup()
    const local = preparePlaySave(saved, restored.origin)
    loadWorldFromData(local, restored.systems, [restored.sources.terrain], restored.ownership)
    expect(restored.sources.character.getPlayerCharacter()?.body.translation().x).toBeCloseTo(-0.25)
    expect(restored.sources.interactable.getAll()[0].base.x).toBe(-0.25)
    expect(saved.entities.find(e => e.type === 'character')?.position[0]).toBe(x)
})

it('休眠箱体、共享碰撞记录和掉落物只平移一次，换原点后射线可命中', () => {
    const {sources, shared, origin, save} = setup()
    const box = sources.box.add(boxPresetConfig('destructible', {
        width: 1, height: 1, depth: 1, mass: 1, friction: 0.5,
    }), 2048, 4, 0)
    const record: CollisionRecord = {contactPoint: [2048, 4, 0], normal: [1, 0, 0], relativeVelocity: 1}
    const damage = box.runtime.destructible!
    damage.collisions.push(record)
    damage.collisionHistory.push(record)
    sources.item.drop('material_stone', 3, 2049, 4, 0)
    const item = sources.item.getAll()[0]
    const step = createFixedStepStepper(shared, [])
    step(FIXED_TIME_STEP, 0)
    box.body.sleep()
    origin.beforePhysicsStep(box.body.translation())
    step(FIXED_TIME_STEP, FIXED_TIME_STEP)
    expect(box.body.isSleeping()).toBe(true)
    expect(record.contactPoint).toEqual([0, 4, 0])
    expect(item.body.translation().x).toBe(1)
    expect(item.mesh.position.x).toBe(1)
    const ray = new RAPIER.Ray({x: 0, y: 8, z: 0}, {x: 0, y: -1, z: 0})
    expect(shared.world.castRay(ray, 10, true)?.collider.parent()?.handle).toBe(box.body.handle)
    const stored = save('play').entities.find(e => e.type === 'box')
    expect(stored?.destructible?.collisionHistory?.[0].contactPoint).toEqual([2048, 4, 0])
    expect(record.contactPoint).toEqual([0, 4, 0])
})

it('真实箱庭跨四区固化，未探索片段独立保留，恢复时无需重新生成箱庭', async () => {
    const first = setup()
    first.sources.diorama.add(createStormveilBlueprint(42, STORMVEIL_SIZE_BOUNDS.min), -32, 0, -32)
    const data = first.save('edit')
    const root = data.entities.find(e => e.type === 'diorama')!
    const node = planDioramaNode(root, {minX: -128, minZ: -128, maxX: 128, maxZ: 128})
    const plan = planWorld({worldId: 'castle', seed: 42, regionSize: 256, heightAt: () => 0,
        startNodeId: root.dioramaId, nodes: [node], connections: []})
    const entries = indexGeneratedEntities(data.entities)
    expect(indexGeneratedEntities([...data.entities].reverse()).map(e => e.id)).toEqual(entries.map(e => e.id))
    const frozen = await freezeGeneratedWorld(plan, 'v1', entries, new Set(['0,0']))
    expect(frozen.regions).toHaveLength(4)
    expect(frozen.regions.filter(r => r.metadata.explored)).toHaveLength(1)
    for (const region of frozen.regions) {
        expect(region.metadata.directory.some(d => d.kind === 'voxel')).toBe(true)
        expect(region.metadata.directory.some(d => d.kind === 'terrain')).toBe(true)
    }
    const source = createMemoryWorldStore('castle')
    const target = createMemoryWorldStore('castle')
    const anchor = worldPosition(0, 1, 0)
    await saveCheckpoint(source, {world: frozen, progress: {anchor, clock: 30, teleports: [],
        player: {position: anchor, facing: 0, state: {}, equipment: [], inventory: []}}}, 0, 'create')
    await importWorld(target, await exportWorld(source), 0, 'restore', p => p.y === 1)
    const loaded = await loadCheckpoint(target, p => p.y === 1)
    expect(loaded.world.plan).toEqual(plan)
    const restored = await restoreGeneratedWorld(loaded.world)
    const terrain = restored.entities.find(e => e.type === 'terrain')!
    terrain.config.generatorId = 'removed-generator'
    const second = setup()
    loadWorldFromData(restored, second.systems, [second.sources.terrain], second.ownership)
    expect(second.sources.diorama.getAll()).toHaveLength(1)
    expect(second.sources.building_generator.getAll()[0].chunks).toEqual(first.sources.building_generator.getAll()[0].chunks)
    expect(second.sources.terrain.getAll()[0].heights).toEqual(first.sources.terrain.getAll()[0].heights)
    expect(second.sources.character.getAll()).toHaveLength(first.sources.character.getAll().length)
})

it('整座城堡往返换原点，基础布局和游玩相机存档保持不变', () => {
    const {sources, camera, origin, save} = setup()
    const blueprint = createStormveilBlueprint(42, STORMVEIL_SIZE_BOUNDS.min)
    const castle = sources.diorama.add(blueprint, 0, 0, 0)
    const before = save('play')
    expect(sources.building_generator.getAll().length).toBeGreaterThan(0)
    expect(sources.area.getAll().length).toBeGreaterThan(0)
    const initial = sources.area.getAll()[0].transform.x
    origin.beforePhysicsStep(camera.position, worldPosition(2048, 0, -1024))
    expect(castle.origin).toEqual([-2048, 0, 1024])
    expect(sources.area.getAll()[0].transform.x).toBeCloseTo(initial - 2048)
    const shifted = save('play')
    expect(shifted.modeInfo).toEqual(before.modeInfo)
    expect(shifted.entities.map(e => e.type)).toEqual(before.entities.map(e => e.type))
    for (const [index, entry] of shifted.entities.entries()) {
        const previous = before.entities[index]
        if ('position' in entry && 'position' in previous) {
            expect(entry.position[0]).toBeCloseTo(previous.position[0], 3)
            expect(entry.position[2]).toBeCloseTo(previous.position[2], 3)
        } else expect(entry).toEqual(previous)
    }
    origin.beforePhysicsStep(camera.position, worldPosition(0, 0, 0))
    expect(castle.origin).toEqual([0, 0, 0])
    expect(castle.root.position.x).toBe(0)
    expect(sources.area.getAll()[0].transform.x).toBeCloseTo(initial)
})

it('所有实体统一按渲染半径滞回隐藏并在接近或复位时恢复显示', () => {
    const {scene, camera, sources, shared, origin} = setup()
    const {character, terrain, building_generator: building, item, interactable, box, area, slope_block} = sources
    const far = ENTITY_RENDER_RADIUS + STREAM_RADII.margin + 20
    const droppedId = item.drop('material_stone', 1, far, 0, 0)!.id
    const dropped = item.getById(droppedId)!
    const ladderId = interactable.add(defaultInteractableConfig('ladder'), far, 0, 0).id
    const ladder = interactable.getById(ladderId)!
    const crate = box.add(boxPresetConfig('common', {width: 1, height: 1, depth: 1, mass: 1, friction: 0.5}), far, 0, 0)
    const water = area.add({...DEFAULT_AREA_CONFIG, material: 'water', shape: {kind: 'box', width: 2, height: 2, depth: 2}}, far, 0, 0)
    const slope = slope_block.add({axis: 'x', size: 2, width: 2, runRatio: 1, material: 'rock'}, far, 0, 0)
    camera.position.set(0, 2, 0)
    const stream = createLiveStream(scene, camera, shared, origin.coordinates, character, building, [terrain], () => 0,
        [box.getAll, area.getAll, interactable.getAll, item.getAll, slope_block.getAll])

    stream.render()
    expect(dropped.mesh.visible).toBe(false)
    expect(ladder.group.visible).toBe(false)
    expect(crate.mesh.visible).toBe(false)
    expect(water.mesh.visible).toBe(false)
    expect(slope.mesh.visible).toBe(false)

    camera.position.set(far, 2, 0)
    stream.render()
    expect(dropped.mesh.visible).toBe(true)
    expect(ladder.group.visible).toBe(true)
    expect(crate.mesh.visible).toBe(true)
    expect(water.mesh.visible).toBe(true)
    expect(slope.mesh.visible).toBe(true)

    camera.position.set(0, 2, 0)
    stream.render()
    expect(dropped.mesh.visible).toBe(false)
    stream.reset()
    expect(dropped.mesh.visible).toBe(true)
    expect(ladder.group.visible).toBe(true)
    expect(crate.mesh.visible).toBe(true)
    expect(water.mesh.visible).toBe(true)
    expect(slope.mesh.visible).toBe(true)
})
