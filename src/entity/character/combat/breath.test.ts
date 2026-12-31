import {beforeAll, expect, it} from 'vitest'
import {Scene} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {createSharedWorld} from '../../../physics/world.ts'
import {createWeaponRuntime} from '../../../character/weapon/weapon_runtime.ts'
import {setupCharacterEntities} from '../physics/world.ts'
import {createBreathSystem} from './breath.ts'

beforeAll(async () => { await RAPIER.init() })

it.each([
    ['breath_fireball', true, false],
    ['breath_lightning', true, true],
    ['breath_laser', false, false],
] as const)('%s 区分正面、锥内、侧方和墙后目标，重复采样不重复扣血', (key, cone, side) => {
    const shared = createSharedWorld(), scene = new Scene()
    const actors = setupCharacterEntities(scene, shared)
    const breath = createBreathSystem(shared, scene)
    const {weapon} = createWeaponRuntime(key)
    if (weapon.type !== 'ranged' || !weapon.breathKind) throw new Error(key)
    for (const [x, z] of [[0, 0], [0, 4], [0.8, 5], [2.5, 4], [0, 6], [0, 7]]) {
        actors.add({
            speed: 6, jumpHeight: 2, scale: 1, maxHealth: 100, faction: z ? 0 : 1,
            equipment: {limb: {}, weapon: {main_hand: 'long_sword'}, armor: {}},
            tendency: {tendencyId: 'hostileExceptSelf'}, isPlayer: false,
        }, x, 0, z)
    }
    shared.world.createCollider(RAPIER.ColliderDesc.cuboid(2, 2, 0.05).setTranslation(0, 1, 6.5)
        .setCollisionGroups(shared.groundBody.collider(0).collisionGroups()))
    shared.world.step()
    const all = actors.getAll(), owner = all[0]
    Object.assign(owner.state.combat, {muzzleX: 0, muzzleY: all[1].body.translation().y, muzzleZ: 0,
        attackDirX: 0, attackDirZ: 1, breathPitch: 0})
    for (const enabled of [true, false, true]) {
        breath.start(owner, weapon, weapon.breathKind, 0, enabled)
        breath.update(all)
    }
    expect(all.map(c => c.state.combat.health < 100)).toEqual([false, true, cone, side, true, false])
    expect(100 - all[1].state.combat.health).toBeCloseTo(weapon.damage / weapon.breathPulses!)
    breath.clear()
    shared.world.free()
    shared.eventQueue.free()
})
