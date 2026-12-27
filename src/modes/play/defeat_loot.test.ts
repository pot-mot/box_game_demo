import RAPIER from '@dimforge/rapier3d-compat'
import {Scene} from 'three'
import {expect, it, vi} from 'vitest'
import {setupCharacterEntities} from '../../entity/character/physics/world.ts'
import {createSharedWorld} from '../../physics/world.ts'
import {LARGE_FLASK_ENEMY_HEALTH, MEDIUM_FLASK_ENEMY_HEALTH} from './constants.ts'
import {dropDefeatLoot} from './defeat_loot.ts'

it('敌人的回复药按档或指定配置进入战利品箱', async () => {
    await RAPIER.init()
    const shared = createSharedWorld()
    const system = setupCharacterEntities(new Scene(), shared)
    system.spawnAt(0, 0, 0)
    system.spawnAt(1, 0, 0)
    const [player, enemy] = system.getAll()
    system.markPlayer(player.state.identity.id)
    const chests = {add: vi.fn<AddChest>(() => ({id: 1}))}
    const items = {drop: vi.fn(() => undefined)}
    try {
        for (const [health, defId] of [
            [MEDIUM_FLASK_ENEMY_HEALTH - 1, 'consumable_flask_small'],
            [MEDIUM_FLASK_ENEMY_HEALTH, 'consumable_flask'],
            [LARGE_FLASK_ENEMY_HEALTH, 'consumable_flask_large'],
        ] as const) {
            system.updateCharacterConfig(enemy.state.identity.id, {}, undefined, player.state.combat.faction + 1,
                health, {tendencyId: 'hostileExceptSelf'})
            dropDefeatLoot(enemy, player, chests, items)
            expect(chests.add.mock.lastCall?.[0]).toMatchObject({kind: 'chest', initialLoot: [{defId, count: 1}]})
        }
        expect(items.drop).not.toHaveBeenCalled()
        enemy.state.config.drops = [{defId: 'consumable_flask_small', count: 2}]
        dropDefeatLoot(enemy, player, chests, items)
        expect(chests.add.mock.lastCall?.[0]).toMatchObject({initialLoot: [{defId: 'consumable_flask_small', count: 2}]})
    } finally {
        for (const actor of [...system.getAll()]) system.remove(actor.state.identity.id)
        system.panel.destroy()
        shared.eventQueue.free()
        shared.world.free()
    }
})

type AddChest = Parameters<typeof dropDefeatLoot>[2]['add']
