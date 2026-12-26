import {describe, it, expect} from 'vitest'
import {
    ATTACK_KEYS,
    allOf,
    always,
    anyOf,
    cooldownReady,
    findSegment,
    chainOf,
    hasMoveInput,
    holdAtLeast,
    holdLessThan,
    noMoveInput,
    not,
    orderedSegments,
    pressedKey,
    pressedOtherKey,
    resolveEntrySegment,
    resolveNextSegment,
    segmentDisplayName,
    segmentTotalDuration,
    type AttackTransitionContext,
} from './attack_chain.ts'
import type {AttackSegment, WeaponAttacks} from './attack_chain.ts'
import {allWeaponPresets, findWeaponPreset, weaponAttacksOf, weaponPresetOrDefault} from './catalog.ts'
import {buildMeleeAttacks} from './melee_attacks.ts'
import {createWeaponRuntime} from './weapon_runtime.ts'
import {
    TEST_WEAPON_CHARGE_HOLD,
    createTestWeaponRuntime,
    TEST_WEAPON_ID,
} from '../../test_fixtures/test_weapon.ts'

const ALL_WEAPON_PRESETS = allWeaponPresets()

/** 段转换上下文（默认：无攻击输入、无冷却） */
const ctxOf = (overrides: Partial<AttackTransitionContext> = {}): AttackTransitionContext => ({
    dx: 0,
    dz: 0,
    holdDuration: 0,
    attackKey: undefined,
    cooldownRemaining: () => 0,
    ...overrides,
})

describe('注册武器攻击链', () => {
    it('各模组的起手、主干和后继引用有效，展示顺序覆盖全部段', () => {
        expect(ALL_WEAPON_PRESETS.length).toBeGreaterThan(0)
        for (const weapon of ALL_WEAPON_PRESETS) {
            for (const mode of weapon.attackModules) {
                const label = `${weapon.id}/${mode.id}`
                const attacks = weaponAttacksOf(weapon, mode.id)
                const ordered = orderedSegments(attacks)
                expect(ordered.length, label).toBeGreaterThan(0)
                expect(ordered.map(segment => segment.id).sort(), label).toEqual(Object.keys(attacks.segments).sort())
                for (const key of ATTACK_KEYS) {
                    const chain = chainOf(attacks, key)
                    const group = ordered.filter(segment => segment.key === key)
                    expect(group.slice(0, chain.steps.length).map(segment => segment.id), label).toEqual(chain.steps)
                    for (const entry of chain.entries) {
                        expect(findSegment(attacks, entry.segmentId)?.key, label).toBe(key)
                    }
                    if (chain.entries.length === 0) expect(resolveEntrySegment(attacks, key, ctxOf()), label).toBeUndefined()
                }
                for (const segment of ordered) {
                    expect(segmentTotalDuration(segment), segment.id).toBeGreaterThan(0)
                    if (segment.key === 'air') expect(segment.chargeFullTime, segment.id).toBeUndefined()
                    for (const next of segment.next) expect(findSegment(attacks, next.to), segment.id).toBeDefined()
                }
            }
        }
    })

    it('条件起手变体段接在所属攻击键主干段之后', () => {
        const attacks = createTestWeaponRuntime().attacks
        expect(orderedSegments(attacks).map(segment => segment.id)).toEqual([
            'test_weapon_tap',
            'test_weapon_light_2',
            'test_weapon_charge',
            'test_weapon_thrust',
            'test_weapon_heavy_1',
            'test_weapon_heavy_2',
            'test_weapon_air_1',
        ])
    })
})

describe('起手解析（resolveEntrySegment）', () => {
    it('无条件候选：直接返回起手段', () => {
        const attacks = weaponAttacksOf(weaponPresetOrDefault('short_sword'))
        expect(resolveEntrySegment(attacks, 'light', ctxOf())?.id).toBe('short_sword_one_handed_light_1')
        expect(resolveEntrySegment(attacks, 'heavy', ctxOf())?.id).toBe('short_sword_one_handed_heavy_1')
    })

    it('冷却未就绪 → 无候选（undefined）', () => {
        const attacks = weaponAttacksOf(weaponPresetOrDefault('short_sword'))
        const ctx = ctxOf({cooldownRemaining: (id) => id === 'short_sword_one_handed_light_1' ? 0.5 : 0})
        expect(resolveEntrySegment(attacks, 'light', ctx)).toBeUndefined()
    })

    it('不切到自身（攻击中重复按同键不应重启本段）', () => {
        const attacks = weaponAttacksOf(weaponPresetOrDefault('short_sword'))
        expect(resolveEntrySegment(attacks, 'light', ctxOf(), 'short_sword_one_handed_light_1')).toBeUndefined()
    })

    it('守卫变体优先于同键兜底（长按触发蓄力段）', () => {
        const attacks = createTestWeaponRuntime().attacks
        expect(resolveEntrySegment(attacks, 'light', ctxOf({holdDuration: TEST_WEAPON_CHARGE_HOLD}))?.id).toBe('test_weapon_charge')
        expect(resolveEntrySegment(attacks, 'light', ctxOf({holdDuration: TEST_WEAPON_CHARGE_HOLD - 0.01}))?.id).toBe('test_weapon_tap')
    })

    it('守卫变体冷却中时回退到兜底候选（冷却相互独立）', () => {
        const attacks = createTestWeaponRuntime().attacks
        const ctx = ctxOf({
            holdDuration: TEST_WEAPON_CHARGE_HOLD,
            cooldownRemaining: (id) => id === 'test_weapon_charge' ? 1 : 0,
        })
        expect(resolveEntrySegment(attacks, 'light', ctx)?.id).toBe('test_weapon_tap')
    })
})

describe('段转换（resolveNextSegment）', () => {
    it('方向组合键变体优先于兜底段（有移动输入 → 突刺）', () => {
        const attacks = createTestWeaponRuntime().attacks
        const tap = findSegment(attacks, 'test_weapon_tap')!
        expect(resolveNextSegment(attacks, tap, ctxOf({dx: 1}))?.id).toBe('test_weapon_thrust')
        expect(resolveNextSegment(attacks, tap, ctxOf())?.id).toBe('test_weapon_light_2')
    })

    it('链终止段无下一状态（单发蓄力段）', () => {
        const attacks = createTestWeaponRuntime().attacks
        const charge = findSegment(attacks, 'test_weapon_charge')!
        expect(resolveNextSegment(attacks, charge, ctxOf({attackKey: 'light'}))).toBeUndefined()
    })

})

describe('守卫原语（武器模组组合使用）', () => {
    const ctx = ctxOf({dx: 1, dz: 0, holdDuration: 0.4, attackKey: 'light'})

    it('always / not', () => {
        expect(always(ctx)).toBe(true)
        expect(not(always)(ctx)).toBe(false)
    })

    it('pressedKey / pressedOtherKey', () => {
        expect(pressedKey('light')(ctx)).toBe(true)
        expect(pressedKey('heavy')(ctx)).toBe(false)
        expect(pressedOtherKey('light')(ctx)).toBe(false)
        expect(pressedOtherKey('heavy')(ctx)).toBe(true)
        /* 未按任何攻击键时：pressedOtherKey 恒 false（避免无输入被当成切链） */
        expect(pressedOtherKey('heavy')(ctxOf())).toBe(false)
    })

    it('holdAtLeast / holdLessThan', () => {
        expect(holdAtLeast(0.4)(ctx)).toBe(true)
        expect(holdAtLeast(0.5)(ctx)).toBe(false)
        expect(holdLessThan(0.5)(ctx)).toBe(true)
        expect(holdLessThan(0.4)(ctx)).toBe(false)
    })

    it('hasMoveInput / noMoveInput', () => {
        expect(hasMoveInput(ctx)).toBe(true)
        expect(noMoveInput(ctx)).toBe(false)
        expect(hasMoveInput(ctxOf())).toBe(false)
        expect(noMoveInput(ctxOf())).toBe(true)
    })

    it('cooldownReady 读取上下文冷却查询', () => {
        const busy = ctxOf({cooldownRemaining: (id) => id === 'seg' ? 0.2 : 0})
        expect(cooldownReady('seg')(busy)).toBe(false)
        expect(cooldownReady('other')(busy)).toBe(true)
    })

    it('allOf / anyOf 组合', () => {
        expect(allOf(pressedKey('light'), holdAtLeast(0.3))(ctx)).toBe(true)
        expect(allOf(pressedKey('light'), holdAtLeast(0.5))(ctx)).toBe(false)
        expect(anyOf(pressedKey('heavy'), holdAtLeast(0.3))(ctx)).toBe(true)
        expect(anyOf(pressedKey('heavy'), holdAtLeast(0.5))(ctx)).toBe(false)
    })
})

describe('武器扩展：链编排与追加段（buildMeleeAttacks 选项）', () => {
    it('链编排是增删段的唯一入口：改编排即改播放顺序与 next（无需改状态机）', () => {
        /* heavy 链改成 2 段非循环；light 链顺序反转为 轻2 → 轻1（仍循环） */
        const attacks = buildMeleeAttacks('demo_blade', 'one_handed', {
            chains: {
                light: {steps: ['light_2', 'light_1'], loop: true},
                heavy: {steps: ['heavy_1', 'heavy_2'], loop: false},
            },
        })
        /* 起手 = 编排首段 */
        expect(resolveEntrySegment(attacks, 'light', ctxOf())?.id).toBe('demo_blade_one_handed_light_2')
        expect(chainOf(attacks, 'light').steps).toEqual(['demo_blade_one_handed_light_2', 'demo_blade_one_handed_light_1'])
        /* next 依编排生成：轻2 → 轻1 → 轻2（循环） */
        const light2 = findSegment(attacks, 'demo_blade_one_handed_light_2')!
        const light1 = findSegment(attacks, 'demo_blade_one_handed_light_1')!
        expect(resolveNextSegment(attacks, light2, ctxOf({attackKey: 'light'}))?.id).toBe(light1.id)
        expect(resolveNextSegment(attacks, light1, ctxOf({attackKey: 'light'}))?.id).toBe(light2.id)
        /* 清单顺序跟随编排（每键内按 steps 顺序） */
        expect(orderedSegments(attacks).map(segment => segment.id)).toEqual([
            'demo_blade_one_handed_light_2', 'demo_blade_one_handed_light_1', 'demo_blade_one_handed_heavy_1', 'demo_blade_one_handed_heavy_2',
            'demo_blade_one_handed_air_1',
        ])
    })

    it('非循环链：末段无 next（播完收招），起手仍是首段', () => {
        const attacks = buildMeleeAttacks('demo_spear', 'two_handed', {
            chains: {light: {steps: ['light_1', 'light_2'], loop: false}},
        })
        const light1 = findSegment(attacks, 'demo_spear_two_handed_light_1')!
        const light2 = findSegment(attacks, 'demo_spear_two_handed_light_2')!
        expect(resolveNextSegment(attacks, light1, ctxOf({attackKey: 'light'}))?.id).toBe(light2.id)
        expect(light2.next).toEqual([])
        expect(resolveNextSegment(attacks, light2, ctxOf({attackKey: 'light'}))).toBeUndefined()
        expect(chainOf(attacks, 'light').entries).toEqual([{segmentId: 'demo_spear_two_handed_light_1'}])
    })

    it('追加条件变体段：起手候选守卫 + 挂到某个段的 next 上（无需改状态机）', () => {
        const charge: AttackSegment = {
            id: 'demo_axe_charge', moduleId: 'dual_wield', key: 'light', step: 1, label: '蓄力重劈',
            duration: 0.4, recovery: 0.3, phases: [], poseId: 'demo_axe_charge', damageMultiplier: 2, impact: 'heavy', poiseDamage: 4, cooldown: 1, next: [],
        }
        const thrust: AttackSegment = {
            id: 'demo_axe_thrust', moduleId: 'dual_wield', key: 'light', step: 2, label: '方向突刺',
            duration: 0.25, recovery: 0.2, phases: [], poseId: 'demo_axe_thrust', damageMultiplier: 1, impact: 'medium', poiseDamage: 1, cooldown: 0, next: [],
        }
        const attacks = buildMeleeAttacks('demo_axe', 'dual_wield', {
            extraSegments: [charge, thrust],
            entries: {light: [{segmentId: charge.id, guard: holdAtLeast(0.5)}, {segmentId: 'demo_axe_dual_wield_light_1'}]},
            chains: {light: {steps: ['light_1', 'light_2'], loop: true}},
        })
        /* 追加段可用（清单里出现在所属键末尾） */
        expect(findSegment(attacks, 'demo_axe_charge')).toBe(charge)
        expect(orderedSegments(attacks).map(segment => segment.id)).toEqual([
            'demo_axe_dual_wield_light_1', 'demo_axe_dual_wield_light_2', 'demo_axe_charge', 'demo_axe_thrust',
            'demo_axe_dual_wield_heavy_1', 'demo_axe_dual_wield_heavy_2', 'demo_axe_dual_wield_air_1',
        ])
        /* 起手：长按命中守卫变体，点按落回兜底段 */
        expect(resolveEntrySegment(attacks, 'light', ctxOf({holdDuration: 0.6}))?.id).toBe('demo_axe_charge')
        expect(resolveEntrySegment(attacks, 'light', ctxOf({holdDuration: 0.1}))?.id).toBe('demo_axe_dual_wield_light_1')
    })

    it('追加段 id 与模板段冲突时构建失败（fail loudly）', () => {
        const duplicate: AttackSegment = {
            id: 'demo_sword_one_handed_light_1', moduleId: 'one_handed', key: 'light', step: 1,
            duration: 0.2, recovery: 0.2, phases: [], poseId: 'demo_sword_one_handed_light_1', damageMultiplier: 1, impact: 'medium', poiseDamage: 1, cooldown: 0, next: [],
        }
        expect(() => buildMeleeAttacks('demo_sword', 'one_handed', {extraSegments: [duplicate]})).toThrow()
    })
})

describe('段展示名（segmentDisplayName）', () => {
    it('缺省按 轻击/重击 + 中文序号', () => {
        const attacks = weaponAttacksOf(weaponPresetOrDefault('long_sword'))
        expect(segmentDisplayName(findSegment(attacks, 'long_sword_one_handed_light_1')!)).toBe('轻击一段')
        expect(segmentDisplayName(findSegment(attacks, 'long_sword_one_handed_light_2')!)).toBe('轻击二段')
        expect(segmentDisplayName(findSegment(attacks, 'long_sword_one_handed_heavy_1')!)).toBe('重击一段')
        expect(segmentDisplayName(findSegment(attacks, 'long_sword_one_handed_heavy_2')!)).toBe('重击二段')
    })

    it('条件变体段用武器模组给的 label', () => {
        const attacks = createTestWeaponRuntime().attacks
        expect(segmentDisplayName(findSegment(attacks, 'test_weapon_charge')!)).toBe('蓄力重劈')
    })
})

describe('武器运行时（createWeaponRuntime）', () => {
    it('伤害覆写生效，未覆写时取预设', () => {
        expect(createWeaponRuntime('long_sword', {damage: 99}).weapon.damage).toBe(99)
        expect(createWeaponRuntime('long_sword').weapon.damage).toBe(weaponPresetOrDefault('long_sword').damage)
    })

    it('起手段冷却覆写只作用于起手段（链中段保持预设）', () => {
        const preset = weaponAttacksOf(weaponPresetOrDefault('long_sword'))
        const original = preset.segments.long_sword_one_handed_light_1.cooldown
        const runtime = createWeaponRuntime('long_sword', {cooldown: 0.8})
        expect(runtime.attacks.segments.long_sword_one_handed_light_1.cooldown).toBe(0.8)
        expect(runtime.attacks.segments.long_sword_one_handed_heavy_1.cooldown).toBe(0.8)
        expect(runtime.attacks.segments.long_sword_one_handed_light_2.cooldown).toBe(preset.segments.long_sword_one_handed_light_2.cooldown)
        /* 不修改武器预设共享数据 */
        expect(preset.segments.long_sword_one_handed_light_1.cooldown).toBe(original)
    })

    it('远程弹道数值覆写生效', () => {
        const runtime = createWeaponRuntime('longbow', {
            damage: 7,
            ranged: {range: 3, bulletSpeed: 44, bulletKnockback: 9, bulletLifetime: 1.5},
        })
        const weapon = runtime.weapon
        expect(weapon.type).toBe('ranged')
        if (weapon.type !== 'ranged') return
        expect(weapon.damage).toBe(7)
        expect(weapon.range).toBe(3)
        expect(weapon.projectileSpeed).toBe(44)
        expect(weapon.knockbackForce).toBe(9)
        expect(weapon.projectileLifetime).toBe(1.5)
    })

    it('未知武器 id 回退默认武器（存档容错）', () => {
        expect(weaponPresetOrDefault('nope').id).toBe('long_sword')
        expect(createWeaponRuntime('nope').weapon.id).toBe('long_sword')
    })

    it('测试武器夹具直接解析出真实攻击链（不进入生产武器目录）', () => {
        const runtime = createTestWeaponRuntime()
        expect(runtime.weapon.id).toBe(TEST_WEAPON_ID)
        expect(findWeaponPreset(TEST_WEAPON_ID)).toBeUndefined()
        const attacks: WeaponAttacks = runtime.attacks
        expect(Object.keys(attacks.segments)).toHaveLength(7)
    })
})
