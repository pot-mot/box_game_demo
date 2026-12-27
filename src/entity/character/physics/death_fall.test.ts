import {expect, it, onTestFinished} from 'vitest'
import {Scene} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {createSharedWorld} from '../../../physics/world.ts'
import {setupCharacterEntities} from './world.ts'

it('受击方向从伤害回调传入死亡状态', async () => {
    await RAPIER.init()
    const shared = createSharedWorld()
    const system = setupCharacterEntities(new Scene(), shared)
    system.spawnAt(0, 0, 0)
    const entity = system.getAll()[0]
    const id = entity.state.identity.id
    onTestFinished(() => {
        system.remove(id)
        shared.eventQueue.free()
        shared.world.free()
    })
    entity.state.combat.onDamageTaken?.(1, {
        sourceId: 999, targetId: id, damageType: 'physical', baseAmount: 1, finalAmount: 1,
        skillId: 'test', impact: 'light', poiseDamage: 0, dirX: 0.6, dirZ: 0.8,
    })
    entity.state.combat.health = 0
    system.update(1 / 60)
    expect(entity.stateMachine.currentState).toBe('dying')
    expect(entity.state.timers.dyingFallDirX).toBeCloseTo(0.6)
    expect(entity.state.timers.dyingFallDirZ).toBeCloseTo(0.8)
})
