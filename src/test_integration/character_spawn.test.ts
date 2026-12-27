import RAPIER from '@dimforge/rapier3d-compat'
import {Scene} from 'three'
import {expect, it} from 'vitest'
import {DEFAULT_CHARACTER_MAX_HEALTH} from '../character/combat/constants.ts'
import {DEFAULT_STAMINA_MAX} from '../character/stamina/constants.ts'
import {
    STORMVEIL_PLAYER_CONFIG, stormveilGuardConfig, stormveilSniperConfig,
} from '../composition/diorama/recipes/stormveil/constants.ts'
import {setupCharacterEntities} from '../entity/character/physics/world.ts'
import {DEFAULT_AI_TERRAIN_GENERATION, planAiTerrainSpawns} from '../modes/showcase/modules/ai_terrain_spawn.ts'
import {createSharedWorld} from '../physics/world.ts'

it('展示与箱庭的普通角色生成时满血满体力，读档保留指定上限和当前生命', async () => {
    await RAPIER.init()
    const shared = createSharedWorld()
    const system = setupCharacterEntities(new Scene(), shared)
    try {
        const showcase = planAiTerrainSpawns(DEFAULT_AI_TERRAIN_GENERATION, () => 0)?.[0]
        if (!showcase) throw new Error('展示场景未生成角色')
        for (const config of [showcase.config, STORMVEIL_PLAYER_CONFIG, stormveilGuardConfig(), stormveilSniperConfig()]) {
            system.add(config, 0, 0, 0)
            const {combat, stamina} = system.getAll().at(-1)!.state
            expect(combat.maxHealth).toBe(DEFAULT_CHARACTER_MAX_HEALTH)
            expect(combat.health).toBe(combat.maxHealth)
            expect(stamina.max).toBe(DEFAULT_STAMINA_MAX)
            expect(stamina.current).toBe(stamina.max)
        }
        system.add({...STORMVEIL_PLAYER_CONFIG, maxHealth: 83, stamina: {max: 67}}, 0, 0, 0, undefined, {health: 0})
        const {combat, stamina} = system.getAll().at(-1)!.state
        expect(combat).toMatchObject({maxHealth: 83, health: 0})
        expect(stamina).toMatchObject({max: 67, current: 67})
    } finally {
        shared.world.free()
    }
})
