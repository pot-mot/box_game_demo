import {describe, it, expect, beforeAll, beforeEach} from 'vitest'
import {Scene, type Object3D} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {createFixedStepStepper} from '../../../physics/fixed_step.ts'
import {FIXED_TIME_STEP} from '../../../physics/constants.ts'
import {DISENGAGE_SECONDS} from '../../../character/combat/constants.ts'
import {applyDamage} from '../../../character/combat/damage.ts'
import {createSharedWorld} from '../../../physics/world.ts'
import {setupCharacterEntities, type CharacterEntitySystem} from './world.ts'
import type {CharacterSaveConfig} from '../../../save_load/types.ts'

const characterConfig = (overrides: Partial<CharacterSaveConfig> = {}): CharacterSaveConfig => ({
    speed: 6,
    jumpHeight: 2,
    scale: 1,
    equipment: {limb: {}, weapon: {main_hand: 'long_sword'}, armor: {}},
    tendency: {tendencyId: 'hostileExceptSelf'},
    faction: 0,
    maxHealth: 15,
    isPlayer: true,
    ...overrides,
})

/** 在角色外观组中按关节名查找挂点 Group（模型关节 Group 以关节 id 命名） */
const findJoint = (entity: {appearanceGroup: Object3D}, jointId: string): Object3D | undefined => {
    let found: Object3D | undefined
    entity.appearanceGroup.traverse(obj => {
        if (obj.name === jointId && found === undefined) found = obj
    })
    return found
}

describe('持握模式运行时（setHoldMode / cyclePlayerHoldMode / 副手挂背）', () => {
    let system: CharacterEntitySystem
    let step: () => void

    beforeAll(async () => {
        await RAPIER.init()
    })


    beforeEach(() => {
        const shared = createSharedWorld()
        system = setupCharacterEntities(new Scene(), shared)
        const advance = createFixedStepStepper(shared, [system])
        step = () => { advance(FIXED_TIME_STEP, 0) }
    })

    it('收起后首击同一步恢复原持握和武器攻击链，未选择目标也能起手', () => {
        const {id} = system.add(characterConfig(), 0, 0, 0)
        system.markPlayer(id)
        const {combat, stamina} = system.getPlayerCharacter()!.state
        system.setAttackModule(id, 'two_handed')
        const attacks = combat.attacks
        system.setAttackModule(id, 'sheathed')
        step()
        expect(combat.engagementRemaining).toBe(0)
        expect(system.setPlayerAttack('light')).toBe('ok')
        step()
        expect(combat.attackModule).toBe('two_handed')
        expect(combat.attacks).toBe(attacks)
        expect(combat.attackActive).toBe(true)
        expect(combat.engagementRemaining).toBeGreaterThan(0)
        expect(stamina.current).toBeCloseTo(stamina.max - stamina.entryCost.attack)
    })

    it('AI 选中主控使双方进入战斗，持续被选中不覆盖手动收刀，停用后受击刷新脱战时间', () => {
        const {id} = system.add(characterConfig(), 0, 0, 0)
        system.markPlayer(id)
        const {combat} = system.getPlayerCharacter()!.state
        system.setAttackModule(id, 'sheathed')
        const foe = system.add(characterConfig({isPlayer: false, aiEnabled: true, faction: 1}), 0, 0, -4)
        system.setFacing(foe.id, 0)
        system.setAIEnabled(true)
        system.activateAI()
        system.setupAI([])
        for (let i = 0; i < 60 && !combat.engagementRemaining; i++) step()
        expect(system.combatTarget(foe.id)).toBe(id)
        expect(system.getAll().find(e => e.state.identity.id === foe.id)?.state.combat.engagementRemaining).toBe(DISENGAGE_SECONDS)
        expect(combat.engagementRemaining).toBe(DISENGAGE_SECONDS)
        expect(combat.attackModule).not.toBe('sheathed')
        system.setAttackModule(id, 'sheathed')
        step()
        expect(combat.attackModule).toBe('sheathed')
        system.setAIEnabled(false)
        step()
        expect(combat.engagementRemaining).toBeLessThan(DISENGAGE_SECONDS)
        system.setAttackModule(id, 'one_handed')
        applyDamage(combat, {
            sourceId: foe.id, targetId: id, damageType: 'physical', skillId: 'test',
            baseAmount: 1, finalAmount: 1, impact: 'light', poiseDamage: 0,
        })
        step()
        expect(combat.engagementRemaining).toBe(DISENGAGE_SECONDS)
        for (let i = 1; i < Math.ceil(DISENGAGE_SECONDS / FIXED_TIME_STEP); i++) step()
        expect(combat.engagementRemaining).toBeGreaterThan(0)
        step()
        expect(combat.engagementRemaining).toBe(0)
        expect(combat.attackModule).toBe('sheathed')
    })

    it('实际格挡独立于扣血消耗体力，免疫短路不扣费', () => {
        const {id} = system.add(characterConfig(), 0, 0, 0)
        const {combat, stamina} = system.getAll()[0].state
        const hit = {
            sourceId: id + 1, targetId: id, damageType: 'physical', skillId: 'test',
            baseAmount: 0, finalAmount: 0, blocked: true, impact: 'light', poiseDamage: 0,
        } as const
        combat.invincibleTimer = 1
        applyDamage(combat, hit)
        expect(stamina.current).toBe(stamina.max)
        combat.invincibleTimer = 0
        combat.blocking = true
        stamina.current = 1
        applyDamage(combat, hit)
        expect(stamina.current).toBe(0)
        expect(combat.blocking).toBe(false)
        expect(combat.health).toBe(combat.maxHealth)
    })

    it('默认生成角色双手均填充空手武器（副手不留空）', () => {
        const {id} = system.add(characterConfig({equipment: {limb: {}, weapon: {}, armor: {}}}), 0, 0, 0)
        const entity = system.getAll().find(e => e.state.identity.id === id)!
        expect(entity.state.combat.weapon.id).toBe('unarmed')
        expect(entity.state.combat.offhand?.weapon.id).toBe('unarmed')
    })

    it('主手 / 副手攻击数值覆写独立保留', () => {
        const {id} = system.add(characterConfig(), 0, 0, 0)
        const entity = system.getAll().find(e => e.state.identity.id === id)!
        system.updateCharacterConfig(
            id,
            {},
            {weaponId: 'long_sword', damage: 11, cooldown: 0.7},
            undefined, undefined, undefined, undefined,
            {equipment: {limb: {}, weapon: {main_hand: 'long_sword', off_hand: 'short_sword'}, armor: {}}},
            {weaponId: 'short_sword', damage: 7, cooldown: 0.9},
        )
        expect(entity.state.combat.weapon.damage).toBe(11)
        expect(entity.state.combat.offhand?.weapon.damage).toBe(7)
        const mainEntry = entity.state.combat.weapons.get('main_hand')!.attacks.chains.light.entries[0]!.segmentId
        const offEntry = entity.state.combat.weapons.get('off_hand')!.attacks.chains.light.entries[0]!.segmentId
        expect(entity.state.combat.weapons.get('main_hand')!.attacks.segments[mainEntry]!.cooldown).toBe(0.7)
        expect(entity.state.combat.weapons.get('off_hand')!.attacks.segments[offEntry]!.cooldown).toBe(0.9)
    })

    it('默认单持；副手为同类近战时双持可用，否则 setHoldMode 回退默认并返回 false', () => {
        const {id} = system.add(characterConfig(), 0, 0, 0)
        const entity = system.getAll().find(e => e.state.identity.id === id)!
        expect(entity.state.combat.attackModule).toBe('one_handed')

        /* 副手默认天然手，与主手长剑不同类：双持请求被拒绝（回退默认单持） */
        expect(system.setAttackModule(id, 'dual_wield')).toBe(false)
        expect(entity.state.combat.attackModule).toBe('one_handed')
        /* 双手共持始终可用 */
        expect(system.setAttackModule(id, 'two_handed')).toBe(true)
        expect(entity.state.combat.attackModule).toBe('two_handed')
        expect(system.setAttackModule(id, 'one_handed')).toBe(true)
    })

    it('副手同类近战（经 updateCharacterConfig 装配）：双持可用且副手回手；双手共持时副手挂背', () => {
        const {id} = system.add(characterConfig(), 0, 0, 0)
        const entity = system.getAll().find(e => e.state.identity.id === id)!

        /* 装备同类副手（长剑） */
        system.updateCharacterConfig(id, {}, undefined, undefined, undefined, undefined, undefined, undefined, {weaponId: 'long_sword'})
        expect(entity.state.combat.offhand?.weapon.id).toBe('long_sword')
        expect(system.setAttackModule(id, 'dual_wield')).toBe(true)
        expect(entity.state.combat.attackModule).toBe('dual_wield')
        const leftMount = findJoint(entity, 'leftWeaponMount')!
        const backMount = findJoint(entity, 'backWeaponMount')!
        expect(leftMount.children).toHaveLength(1)
        expect(backMount.children).toHaveLength(0)

        /* 双手共持：副手换父节点到背部挂点（同一 Group，不重建） */
        const offhandGroup = leftMount.children[0]
        expect(system.setAttackModule(id, 'two_handed')).toBe(true)
        expect(leftMount.children).toHaveLength(0)
        expect(backMount.children).toHaveLength(1)
        expect(backMount.children[0]).toBe(offhandGroup)

        /* 回单持：副手回手 */
        expect(system.setAttackModule(id, 'one_handed')).toBe(true)
        expect(leftMount.children).toHaveLength(1)
        expect(backMount.children).toHaveLength(0)
    })

    it('不同类别副手（远程）不构成双持：请求回退单持', () => {
        const {id} = system.add(characterConfig(), 0, 0, 0)
        const entity = system.getAll().find(e => e.state.identity.id === id)!
        system.updateCharacterConfig(id, {}, undefined, undefined, undefined, undefined, undefined, undefined, {weaponId: 'longbow'})
        expect(entity.state.combat.offhand?.weapon.id).toBe('longbow')
        expect(system.setAttackModule(id, 'dual_wield')).toBe(false)
        expect(entity.state.combat.attackModule).toBe('one_handed')
    })

    it('玩家持握环切：单持 → 双手共持 → 双持（有同类副手时）→ 收起武器 → 单持', () => {
        const {id} = system.add(characterConfig(), 0, 0, 0)
        system.markPlayer(id)
        system.updateCharacterConfig(id, {}, undefined, undefined, undefined, undefined, undefined, undefined, {weaponId: 'long_sword'})
        const entity = system.getAll().find(e => e.state.identity.id === id)!

        expect(system.cyclePlayerAttackModule()).toBe('two_handed')
        expect(entity.state.combat.weaponSwitch.active).toBe(true)
        expect(entity.state.combat.weaponSwitch.swapped).toBe(false)
        /* 推进到过渡中点后触发视觉换挂点 */
        for (let i = 0; i < 15; i++) system.update(1 / 60)
        expect(entity.state.combat.weaponSwitch.swapped).toBe(true)
        /* 过渡完成 */
        for (let i = 0; i < 15; i++) system.update(1 / 60)
        expect(entity.state.combat.weaponSwitch.active).toBe(false)

        expect(system.cyclePlayerAttackModule()).toBe('dual_wield')
        expect(system.cyclePlayerAttackModule()).toBe('sheathed')
        /* 推进完成收刀过渡：主副手武器全部挂到 backWeaponMount */
        for (let i = 0; i < 30; i++) system.update(1 / 60)
        const rightMount = findJoint(entity, 'rightWeaponMount')!
        const leftMount = findJoint(entity, 'leftWeaponMount')!
        const backMount = findJoint(entity, 'backWeaponMount')!
        expect(rightMount.children).toHaveLength(0)
        expect(leftMount.children).toHaveLength(0)
        expect(backMount.children).toHaveLength(2)
        expect(entity.state.animation.params.holdMode).toBe('sheathed')

        expect(system.cyclePlayerAttackModule()).toBe('one_handed')
        expect(entity.state.combat.attackModule).toBe('one_handed')
        for (let i = 0; i < 30; i++) system.update(1 / 60)
        expect(rightMount.children).toHaveLength(1)
        expect(leftMount.children).toHaveLength(1)
        expect(backMount.children).toHaveLength(0)
    })

    it('狼同时装备口咬剑与爪刃：按 Ctrl 切换 claw / mouth 且口咬剑挂背不消失', () => {
        const {id} = system.add(characterConfig({
            bodyFormId: 'wolf',
            equipment: {limb: {}, weapon: {head: 'wolf_short_sword', claw: 'wolf_claw_blade'}, armor: {}},
        }), 0, 0, 0)
        system.markPlayer(id)
        const entity = system.getAll().find(e => e.state.identity.id === id)!
        const mouthMount = findJoint(entity, 'mouthMount')!
        const backMount = findJoint(entity, 'backWeaponMount')!
        const flFoot = findJoint(entity, 'flFoot')!
        expect(entity.state.combat.attackModule).toBe('claw')
        expect(flFoot.children.length).toBeGreaterThan(0)
        expect(backMount.children.length).toBeGreaterThan(0)

        expect(system.cyclePlayerAttackModule()).toBe('mouth')
        expect(entity.state.combat.weaponSwitch.active).toBe(true)
        for (let i = 0; i < 30; i++) system.update(1 / 60)
        expect(mouthMount.children.length).toBeGreaterThan(0)
        expect(flFoot.children.length).toBeGreaterThan(0)
        expect(backMount.children).toHaveLength(0)

        expect(system.cyclePlayerAttackModule()).toBe('claw')
        for (let i = 0; i < 30; i++) system.update(1 / 60)
        expect(mouthMount.children).toHaveLength(0)
        expect(backMount.children.length).toBeGreaterThan(0)
        expect(flFoot.children.length).toBeGreaterThan(0)
    })

    it('同步 setAttackModule(sheathed) 会把主副手盾牌全部禁用且武器挂背', () => {
        const {id} = system.add(characterConfig({
            equipment: {limb: {}, weapon: {main_hand: 'shield_small', off_hand: 'shield_medium'}, armor: {}},
        }), 0, 0, 0)
        const entity = system.getAll().find(e => e.state.identity.id === id)!
        expect(entity.state.combat.block).toBeDefined()
        expect(system.setAttackModule(id, 'sheathed')).toBe(true)
        expect(entity.state.combat.block).toBeUndefined()
        expect(entity.state.combat.guard).toBe(0)
        expect(findJoint(entity, 'backWeaponMount')!.children).toHaveLength(2)
    })

    it('存档：未知副手武器 id 安全丢弃；合法副手与持握模式按存档恢复', () => {
        const {id} = system.add(characterConfig({
            equipment: {limb: {}, weapon: {main_hand: 'long_sword', off_hand: 'no_such_weapon'}, armor: {}},
            bodyState: {attackModule: 'dual_wield'},
        }), 0, 0, 0)
        const entity = system.getAll().find(e => e.state.identity.id === id)!
        /* 未知副手被回填为天然手 → 与主手不同类 → 双持不可用 → 回退默认单持 */
        expect(entity.state.combat.offhand?.weapon.id).toBe('unarmed')
        expect(entity.state.combat.attackModule).toBe('one_handed')

        const {id: id2} = system.add(characterConfig({
            equipment: {limb: {}, weapon: {main_hand: 'long_sword', off_hand: 'long_sword'}, armor: {}},
            bodyState: {attackModule: 'dual_wield'},
        }), 1, 0, 0)
        const entity2 = system.getAll().find(e => e.state.identity.id === id2)!
        expect(entity2.state.combat.offhand?.weapon.id).toBe('long_sword')
        expect(entity2.state.combat.attackModule).toBe('dual_wield')
    })
})
