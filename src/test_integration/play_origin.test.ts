import RAPIER from '@dimforge/rapier3d-compat'
import {PerspectiveCamera, Scene} from 'three'
import {beforeAll, expect, it, onTestFinished, vi} from 'vitest'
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
import {setupSlopeBlocks} from '../entity/slope_block/physics/world.ts'
import {setupDioramas} from '../composition/diorama/world.ts'
import {createStormveilBlueprint, STORMVEIL_SIZE_BOUNDS} from '../composition/diorama/recipes/stormveil'
import {STORMVEIL_PLAYER_CONFIG} from '../composition/diorama/recipes/stormveil/constants.ts'
import {createOwnershipStore} from '../types/ownership_store.ts'
import {collectWorldState} from '../save_load/serialize.ts'
import {loadWorldFromData} from '../save_load/deserialize.ts'
import {convertPlaySave} from '../save_load/play_coordinates.ts'
import {createSceneOrigin, preparePlaySave} from '../modes/play/scene_origin.ts'
import {planWorld, worldPosition} from '../world'
import {createMemoryWorldStore} from '../save_load/world_storage'
import {exportWorld, importWorld, loadCheckpoint, saveCheckpoint} from '../modes/play/world_archive.ts'
import {freezeGeneratedWorld, indexGeneratedEntities, planDioramaNode, restoreGeneratedWorld} from '../modes/play/region_content.ts'
import {createCharacterSupportState} from '../character/state/support.ts'
import {setupPlayMode} from '../modes/play'
import {createInputRegistry} from '../input/registry.ts'
import type {EntityInfoSource} from '../entity/common/types/entity_info.ts'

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
    const save = (mode: 'play' | 'diorama_play') => convertPlaySave(
        collectWorldState(systems, [terrain], mode, camera.position, camera.rotation, undefined, ownership),
        origin.coordinates, 'save', mode === 'diorama_play',
    )
    onTestFinished(() => {
        shared.eventQueue.free()
        shared.world.free()
    })
    return {shared, scene, camera, sources, origin, save, systems, ownership, shiftControls}
}

it('游玩控制器固定步内连续正负越界，飞行高度、相机跟随和玩家存档不跳变', () => {
    createInputRegistry()
    const {scene, shared, camera, sources, origin, shiftControls, save} = setup()
    const {character} = sources
    character.add({...STORMVEIL_PLAYER_CONFIG, flightEnabled: true}, 0, 100, 0)
    const player = character.getPlayerCharacter()!
    const controller = setupPlayMode(scene, camera, {domElement: document.createElement('canvas')}, shared,
        [sources.terrain], character, vi.fn(), {worldOrigin: origin})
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
    character.add(STORMVEIL_PLAYER_CONFIG, x, 1, z)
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
    const data = first.save('diorama_play')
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

it('箱庭游玩整座城堡往返换原点，基础布局和两种相机存档保持不变', () => {
    const {sources, camera, origin, save} = setup()
    const blueprint = createStormveilBlueprint(42, STORMVEIL_SIZE_BOUNDS.min)
    const castle = sources.diorama.add(blueprint, 0, 0, 0)
    const before = save('diorama_play')
    expect(sources.building_generator.getAll().length).toBeGreaterThan(0)
    expect(sources.area.getAll().length).toBeGreaterThan(0)
    const initial = sources.area.getAll()[0].transform.x
    origin.beforePhysicsStep(camera.position, worldPosition(2048, 0, -1024))
    expect(castle.origin).toEqual([-2048, 0, 1024])
    expect(sources.area.getAll()[0].transform.x).toBeCloseTo(initial - 2048)
    const shifted = save('diorama_play')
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
