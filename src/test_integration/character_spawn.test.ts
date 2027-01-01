import {TEST_PLAYER_CONFIG} from './player_fixture.ts'
import RAPIER from '@dimforge/rapier3d-compat'
import {Scene} from 'three'
import {expect, it} from 'vitest'
import {DEFAULT_CHARACTER_MAX_HEALTH} from '../character/combat/constants.ts'
import {DEFAULT_STAMINA_MAX} from '../character/stamina/constants.ts'
import {
    stormveilGuardConfig, stormveilSniperConfig,
} from '../composition/diorama/recipes/stormveil/constants.ts'
import {BODY_FORM_IDS, bodyFormOf} from '../entity/character/body_form/index.ts'
import {setupCharacterEntities} from '../entity/character/physics/world.ts'
import {BRAWL_SPAWN_CAPACITY} from '../modes/edit/constants.ts'
import {DEFAULT_BRAWL_GENERATION, planBrawlSpawns} from '../modes/edit/brawl_generator.ts'
import {createSharedWorld} from '../physics/world.ts'

it('乱斗生成器与箱庭的普通角色生成时满血满体力，读档保留指定上限和当前生命', async () => {
    await RAPIER.init()
    const shared = createSharedWorld()
    const system = setupCharacterEntities(new Scene(), shared)
    try {
        const batch = planBrawlSpawns(DEFAULT_BRAWL_GENERATION, 0, 0, 0, () => 0)?.[0]
        if (!batch) throw new Error('乱斗角色生成失败')
        for (const config of [batch.config, stormveilGuardConfig(), stormveilSniperConfig()]) {
            system.add(config, 0, 0, 0)
            const {combat, stamina} = system.getAll().at(-1)!.state
            expect(combat.maxHealth).toBe(DEFAULT_CHARACTER_MAX_HEALTH)
            expect(combat.health).toBe(combat.maxHealth)
            expect(stamina.max).toBe(DEFAULT_STAMINA_MAX)
            expect(stamina.current).toBe(stamina.max)
        }
        system.add({...TEST_PLAYER_CONFIG, maxHealth: 83, stamina: {max: 67}}, 0, 0, 0, undefined, {health: 0})
        const {combat, stamina} = system.getAll().at(-1)!.state
        expect(combat).toMatchObject({maxHealth: 83, health: 0})
        expect(stamina).toMatchObject({max: 67, current: 67})
    } finally {
        shared.eventQueue.free()
        shared.world.free()
    }
})

it('乱斗生成器保留空阵营的编号，并在生成前按人数上限拒绝超容量配置', () => {
    const factions = [{min: 0, max: 0}, {min: 1, max: 2}, {min: 1, max: 1}]
    const plan = (random: number) => planBrawlSpawns({...DEFAULT_BRAWL_GENERATION, factions}, 0, 0, 0,
        () => random)?.map(entry => entry.config.faction)
    expect(plan(0)).toEqual([1, 2])
    expect(plan(0.99)).toEqual([1, 1, 2])
    factions[1] = {min: 1, max: BRAWL_SPAWN_CAPACITY}
    expect(plan(0)).toBeUndefined()
})

it.each(BODY_FORM_IDS)('乱斗为 %s 的实际武器槽选择适配装备', bodyFormId => {
    const form = bodyFormOf(bodyFormId)
    const random = () => (BODY_FORM_IDS.indexOf(bodyFormId) + 0.5) / BODY_FORM_IDS.length
    const config = {...DEFAULT_BRAWL_GENERATION, randomBodyForm: true, randomEquipment: true, factions: [{min: 1, max: 1}]}
    const actor = planBrawlSpawns(config, 0, 0, 0, random)?.[0].config
    expect(actor?.bodyFormId).toBe(bodyFormId)
    const slots = form.equipSlots.filter(slot => slot.kind === 'weapon')
    const weapons = actor?.equipment?.weapon ?? {}
    for (const slot of slots) {
        const candidates = form.weapons.filter(weapon => weapon.equipBodyParts.includes(slot.bodyPart))
        if (candidates.length) expect(candidates.some(weapon => weapon.id === weapons[slot.bodyPart])).toBe(true)
    }
    for (const key of Object.keys(weapons)) expect(slots.some(slot => slot.bodyPart === key)).toBe(true)
})
