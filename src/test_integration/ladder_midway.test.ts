import {expect, it} from 'vitest'
import RAPIER from '@dimforge/rapier3d-compat'
import {PerspectiveCamera, Scene} from 'three'
import {createSharedWorld} from '../physics/world.ts'
import {createFixedStepStepper} from '../physics/fixed_step.ts'
import {FIXED_TIME_STEP} from '../physics/constants.ts'
import {LADDER_MOUNT_DURATION} from '../character/state_machine/constants.ts'
import {setupCharacterEntities} from '../entity/character/physics/world.ts'
import {buildLadderClimbState, defaultInteractableConfig, setupInteractables} from '../entity/interactable/index.ts'
import {setupPlayInteraction} from '../modes/play/interaction/index.ts'
import {createInputRegistry} from '../input/registry.ts'

it('空中从梯身挂上时保留高度，攀爬中可按交互键就地松开', async () => {
    await RAPIER.init()
    const input = createInputRegistry()
    const shared = createSharedWorld()
    const scene = new Scene()
    const actor = setupCharacterEntities(scene, shared)
    const objects = setupInteractables(scene, shared)
    const {id} = actor.add({
        speed: 4, jumpHeight: 1.25, scale: 1, isPlayer: true,
        tendency: {tendencyId: 'hostileExceptSelf'}, faction: 0, maxHealth: 40,
    }, 0, 3, 0.4)
    actor.markPlayer(id)
    actor.setTransform(id, {x: 0, y: 3, z: 0.4}, {x: 0, y: 180, z: 0})
    const entity = actor.getPlayerCharacter()!
    objects.add(defaultInteractableConfig('ladder'), 0, 0, 0)
    objects.setHooks({
        onUseLadder: (object, _direction, entry) => {
            const climb = buildLadderClimbState(object, actor.getPlayerLadderClearance())
            if (climb) actor.startPlayerLadderClimb(climb, entry)
        },
    })

    const interaction = setupPlayInteraction(new PerspectiveCamera(), actor)
    interaction.registerProvider(objects)
    const step = createFixedStepStepper(shared, [{preSync: interaction.fixedUpdate, syncPositions: () => {}}, actor])
    const tick = (): void => {
        interaction.sampleInput()
        step(FIXED_TIME_STEP, 0)
        input.getUpdater()()
    }
    const interact = (): void => {
        window.dispatchEvent(new KeyboardEvent('keydown', {code: 'KeyF'}))
        tick()
        window.dispatchEvent(new KeyboardEvent('keyup', {code: 'KeyF'}))
    }

    try {
        for (let i = 0; i < 15; i++) tick()
        expect(entity.stateMachine.currentState).toBe('falling')
        interact()
        expect(entity.stateMachine.currentState).toBe('ladder_mount')
        expect(entity.state.interaction.ladder?.entryEnd).toBe('middle')
        const grabbedAt = entity.body.translation().y
        for (let i = 0; i < Math.ceil(LADDER_MOUNT_DURATION / FIXED_TIME_STEP) + 2; i++) tick()
        expect(entity.stateMachine.currentState).toBe('ladder_climb')
        expect(entity.body.translation().y).toBeCloseTo(grabbedAt, 3)
        interact()
        expect(entity.stateMachine.currentState).toBe('falling')
        expect(entity.state.interaction.ladder).toBeUndefined()
        expect(entity.body.gravityScale()).toBeGreaterThan(0)
        for (let i = 0; i < 10; i++) tick()
        expect(entity.body.translation().y).toBeLessThan(grabbedAt)
    } finally {
        interaction.dispose()
        input.destroy()
        actor.remove(id)
        for (const object of [...objects.getAll()]) objects.remove(object.id)
        actor.panel.destroy()
        objects.panel.destroy()
        shared.eventQueue.free()
        shared.world.free()
    }
})
