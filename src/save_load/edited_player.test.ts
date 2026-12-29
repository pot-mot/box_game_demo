import {beforeAll, expect, it, onTestFinished} from 'vitest'
import RAPIER from '@dimforge/rapier3d-compat'
import {Scene} from 'three'
import {createSharedWorld} from '../physics/world.ts'
import {setupCharacterEntities} from '../entity/character/physics/world.ts'
import {createInventory, inventoryFromSave, inventoryToSave, seedInventoryEquipment} from '../inventory/index.ts'
import {collectWorldState, editedModeInfo} from './serialize.ts'
import {loadWorldFromData} from './deserialize.ts'
import {validateSaveData} from './validation.ts'

beforeAll(async () => { await RAPIER.init() })

it('编辑器新建玩家替换旧玩家，保存并进入游玩时不继承原有武器护甲', () => {
    const shared = createSharedWorld()
    const system = setupCharacterEntities(new Scene(), shared)
    const systems = new Map([['character', system]])
    const clear = () => {
        for (const {id} of system.getEntityList()) system.remove(id)
    }
    onTestFinished(() => {
        clear()
        shared.eventQueue.free()
        shared.world.free()
    })
    const spawn = () => {
        system.spawnAt(0, 0, 0)
        system.markPlayer(system.getEntityList()[0].id)
        return system.getPlayerCharacter()!
    }
    const owner = spawn()
    const bag = createInventory()
    seedInventoryEquipment(bag, {weapon: {main_hand: 'long_sword'}, armor: {head: 'iron_helmet'}, limb: {}}, {bodyFormId: 'humanoid'})
    expect(bag.stacks).toHaveLength(2)
    const previous = {play: {inventory: inventoryToSave(bag), teleports: ['gate']}}
    clear()
    const player = spawn()
    const info = editedModeInfo(previous, owner, player)
    const saved = collectWorldState(systems, [], 'edit', undefined, undefined, info)
    const data = validateSaveData(JSON.parse(JSON.stringify(saved)))
    expect(data.modeInfo?.play?.teleports).toEqual(['gate'])
    expect(data.modeInfo?.play?.inventory).toBeUndefined()
    clear()
    loadWorldFromData(data, systems, [])
    const restored = system.getPlayerCharacter()!
    const inv = inventoryFromSave(data.modeInfo?.play?.inventory)
    seedInventoryEquipment(inv, restored.state.combat.equipment, {bodyFormId: restored.state.config.bodyFormId})
    expect(inv.equipment).toEqual({})
    expect(inv.stacks).toEqual([])
})
