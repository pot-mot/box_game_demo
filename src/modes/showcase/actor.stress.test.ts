import {describe, it, expect} from 'vitest'
import {Scene} from 'three'
import {createShowcaseActor} from './actor.ts'
import {findWeaponPreset, weaponAttacksOf} from '../../character/weapon/catalog.ts'
import {createWeaponRuntime} from '../../character/weapon/weapon_runtime.ts'
import {composeWithHeavySlot} from '../../character/combat/attack_modules.ts'
import {orderedSegments} from '../../character/weapon/attack_chain.ts'

describe('展示模式：近战重击蓄力前置', () => {
    it('重击蓄力进度单调递增，完成后开始同一段攻击', () => {
        const scene = new Scene()
        const weapon = findWeaponPreset('long_sword')!
        const actor = createShowcaseActor({
            id: 2, scene, weapon, attackModule: 'one_handed', faction: 0, x: 0, z: 0, weaponName: weapon.name,
        })
        const segments = orderedSegments(weaponAttacksOf(weapon, 'one_handed'))
        const firstHeavy = segments.findIndex(segment => segment.key === 'heavy') + 1

        let progress: number | undefined
        try {
            for (let i = 0; i < 2000; i++) {
                actor.update(1 / 60)
                const state = actor.status()
                if (state.hitNumber !== firstHeavy) continue
                if (state.mode === 'attacking') {
                    expect(progress).toBeDefined()
                    return
                }
                if (state.mode !== 'charging') continue
                expect(state.phaseProgress).toBeGreaterThanOrEqual(progress ?? 0)
                progress = state.phaseProgress
            }
            throw new Error('蓄力后未进入重击')
        } finally {
            actor.dispose()
        }
    })
})

describe('展示模式：远程弹丸与吐息模组', () => {
    const makeActor = (id: number, weaponId: string, attackModule: string, extra: {bodyFormId?: string; attacks?: import('../../character/weapon/attack_chain.ts').WeaponAttacks; attackWeapons?: ReadonlyMap<string, import('../../character/weapon/catalog.ts').WeaponConfig>} = {}) => {
        const weapon = findWeaponPreset(weaponId)!
        return createShowcaseActor({
            id, scene: new Scene(), weapon, attackModule, faction: 0, x: 0, z: 0, weaponName: weapon.name, ...extra,
        })
    }

    it('远程攻击真正生成弹丸视觉（不结算伤害）', () => {
        const actor = makeActor(10, 'longbow', 'two_handed')
        for (let i = 0; i < 180 && actor.projectileCount() === 0; i++) actor.update(1 / 60)
        expect(actor.projectileCount()).toBeGreaterThan(0)
        actor.dispose()
    })

    it.each(['breath_natural', 'breath_fireball', 'breath_lightning', 'breath_laser'])('%s 连续释放且收招后消失', key => {
        const scene = new Scene()
        const weapon = findWeaponPreset('wyvern_claw')!
        const composed = composeWithHeavySlot(weaponAttacksOf(weapon, 'breath'), createWeaponRuntime(key))
        const actor = createShowcaseActor({
            id: 11, scene, weapon, attackModule: 'breath', faction: 0, x: 0, z: 0, weaponName: weapon.name,
            bodyFormId: 'wyvern', attacks: composed.attacks, attackWeapons: composed.attackWeapons,
        })
        let frames = 0
        for (let i = 0; i < 1200; i++) {
            actor.update(1 / 60)
            if (scene.getObjectByName('wyvern-breath')?.visible) frames++
            else if (frames) break
        }
        expect(frames).toBeGreaterThan(30)
        expect(actor.projectileCount()).toBe(0)
        expect(scene.getObjectByName('wyvern-breath')?.visible).toBe(false)
        actor.dispose()
        expect(scene.getObjectByName('wyvern-breath')).toBeUndefined()
    })
})
