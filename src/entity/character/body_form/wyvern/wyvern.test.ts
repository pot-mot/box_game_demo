import {describe, it, expect} from 'vitest'
import {Mesh} from 'three'
import {findWeaponPreset, weaponAttacksOf} from '../../../../character/weapon/catalog.ts'
import {breathModuleOf} from '../../../../character/weapon/breath_module.ts'
import {composeClawAndBreath} from '../../../../character/combat/breath_runtime.ts'
import {createCombatComponent, setCombatAttackModule, setCombatBreath, setCombatWeapon} from '../../../../character/combat/types.ts'
import {createWeaponRuntime} from '../../../../character/weapon/weapon_runtime.ts'
import {bodyFormOf} from '../../body_form/index.ts'
import {WYVERN_BODY_FORM} from './body_form.ts'
import {WYVERN_BREATH_MODULES} from './equipment/breath.ts'

describe('双足飞龙体形（forms/wyvern）', () => {
    it('翅膜由骨骼驱动：翼指转动后膜面顶点跟随拉伸', () => {
        const model = WYVERN_BODY_FORM.createModel({speed: 3, jumpHeight: 1, scale: 1}, 0)
        expect(model.updateDeform).toBeDefined()
        const membranes: Mesh[] = []
        model.group.traverse(object => {
            if (object instanceof Mesh && object.userData.deform === 'wing_membrane') membranes.push(object)
        })
        expect(membranes.length).toBeGreaterThan(0)
        const geometry = membranes[0]!.geometry
        const before = Array.from(geometry.getAttribute('position').array as Float32Array)
        for (const fingerId of ['wingLFingerA', 'wingRFingerA']) {
            const finger = model.jointGroups.get(fingerId)
            if (finger === undefined) throw new Error(`缺少翼指关节 ${fingerId}`)
            finger.rotation.x += 0.6
            finger.rotation.z += 0.3
        }
        model.updateDeform!()
        const after = Array.from(geometry.getAttribute('position').array as Float32Array)
        expect(after.every(Number.isFinite)).toBe(true)
        expect(after.some((value, index) => Math.abs(value - before[index]!) > 1e-4)).toBe(true)
        model.dispose()
    })

    it('吐息模组可按声明的标识查询，装备槽只对飞龙开放', () => {
        for (const module of WYVERN_BREATH_MODULES) {
            expect(breathModuleOf(module.id)?.breathKind, module.id).toBe(module.breathKind)
        }
        expect(WYVERN_BODY_FORM.equipSlots.some(slot => slot.kind === 'weapon' && slot.bodyPart === 'breath')).toBe(true)
        expect(bodyFormOf('wolf').equipSlots.some(slot => slot.kind === 'weapon' && slot.bodyPart === 'breath')).toBe(false)
    })

    it('装备吐息后组合出 heavy 链，并把段映射到吐息模组', () => {
        const weapon = findWeaponPreset('wyvern_claw')
        if (weapon === undefined) throw new Error('龙爪未注册')
        const claw = weaponAttacksOf(weapon)
        const module = breathModuleOf('breath_lightning')
        if (module === undefined) throw new Error('雷电吐息未注册')
        const composed = composeClawAndBreath(claw, {module, attacks: weaponAttacksOf(module)})
        expect(composed.attacks.chains.light.steps).toEqual(claw.chains.light.steps)
        expect(composed.attacks.chains.heavy.steps).toEqual(weaponAttacksOf(module).chains.heavy.steps)
        const heavyId = composed.attacks.chains.heavy.steps[0]!
        expect(composed.attackWeapons.get(heavyId)?.id).toBe('breath_lightning')
        expect(composed.attacks.segments[heavyId]?.attackWeaponId).toBe('breath_lightning')
    })

    it('换武器 / 持握模式重建运行时后仍保留吐息重击链', () => {
        const module = breathModuleOf('breath_fireball')
        if (module === undefined) throw new Error('火球吐息未注册')
        const runtime = createWeaponRuntime('wyvern_claw')
        const combat = createCombatComponent(runtime, 0, () => true, {tendencyId: 'hostileExceptSelf'}, 18)
        setCombatBreath(combat, {module, attacks: weaponAttacksOf(module)})
        expect(setCombatAttackModule(combat, 'breath')).toBe(true)
        expect(combat.attacks.chains.heavy.steps).toEqual(weaponAttacksOf(module).chains.heavy.steps)

        /* 模拟面板 / 模组切换：整体替换主武器运行时后仍保留当前 breath 模组 */
        setCombatWeapon(combat, createWeaponRuntime('wyvern_claw'))
        expect(setCombatAttackModule(combat, 'breath')).toBe(true)
        expect(combat.attacks.chains.heavy.steps).toEqual(weaponAttacksOf(module).chains.heavy.steps)
        expect(combat.attackWeapons.get(combat.attacks.chains.heavy.steps[0]!)?.id).toBe('breath_fireball')
    })
})
