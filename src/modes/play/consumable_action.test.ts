import RAPIER from '@dimforge/rapier3d-compat'
import {Scene} from 'three'
import {expect, it} from 'vitest'
import {createFixedStepStepper} from '../../physics/fixed_step.ts'
import {FIXED_TIME_STEP} from '../../physics/constants.ts'
import {createSharedWorld} from '../../physics/world.ts'
import {setupCharacterEntities} from '../../entity/character/physics/world.ts'
import {DRINK_DURATION, DRINK_EFFECT_TIME} from '../../character/state_machine/constants.ts'
import {createConsumableAction} from './consumable_action.ts'

it('进入独立饮用状态后才结算，受击取消后重新饮用只生效一次', async () => {
    await RAPIER.init()
    const shared = createSharedWorld()
    const system = setupCharacterEntities(new Scene(), shared)
    system.spawnAt(0, 0, 0)
    const actor = system.getAll()[0]
    system.markPlayer(actor.state.identity.id)
    const action = createConsumableAction(system.getPlayerCharacter)
    const step = createFixedStepStepper(shared, [{preSync: action.fixedUpdate, syncPositions: () => {}}, system])
    const advance = (seconds: number): void => {
        for (let i = 0; i < Math.ceil(seconds / FIXED_TIME_STEP); i++) step(FIXED_TIME_STEP, 0)
    }
    try {
        advance(0.2)
        let effects = 0
        const activate = () => { effects++ }
        expect(action.request(activate)).toBe(true)
        advance(DRINK_EFFECT_TIME / 2)
        expect(actor.stateMachine.currentState).toBe('drinking')
        expect(effects).toBe(0)
        actor.state.combat.onDamageTaken?.(1, {
            sourceId: actor.state.identity.id, damageType: 'physical', baseAmount: 1, finalAmount: 1,
            targetId: actor.state.identity.id, skillId: 'test', impact: 'light', poiseDamage: 0, blocked: false,
        })
        advance(DRINK_DURATION + 0.5)
        expect(effects).toBe(0)
        expect(action.request(activate)).toBe(true)
        advance(DRINK_DURATION + 0.5)
        expect(effects).toBe(1)
    } finally {
        action.dispose()
        system.remove(actor.state.identity.id)
        system.panel.destroy()
        shared.eventQueue.free()
        shared.world.free()
    }
})
