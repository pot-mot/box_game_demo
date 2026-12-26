import {describe, it, expect, beforeAll} from 'vitest'
import {Scene} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {createSharedWorld} from '../../../physics/world.ts'
import {setupCharacterEntities, type CharacterEntitySystem} from './world.ts'

describe('默认生成角色', () => {
    let system: CharacterEntitySystem
    beforeAll(async () => { await RAPIER.init() })
    it('双手均为空手', () => {
        system = setupCharacterEntities(new Scene(), createSharedWorld())
        system.spawnAt(0, 1, 0)
        const entity = system.getAll()[0]!
        expect(entity.state.combat.weapon.id).toBe('unarmed')
        expect(entity.state.combat.offhand?.weapon.id).toBe('unarmed')
    })
})
