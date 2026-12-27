import type {MeleeWeaponConfig} from '../character/weapon/melee_weapon.ts'
import type {WeaponAttacks, AttackSegment} from '../character/weapon/attack_chain.ts'
import {hasMoveInput, holdAtLeast} from '../character/weapon/attack_chain.ts'
import {weaponAttacksOf} from '../character/weapon/catalog.ts'
import type {WeaponRuntime} from '../character/weapon/weapon_runtime.ts'
import type {AttackPhase} from '../character/combat/attack_phases.ts'

/**
 * 测试武器（test_weapon）— 仅供单元测试 / 连段机制验证，不进生产武器列表（MELEE_WEAPON_PRESETS）。
 * 覆盖的连段情况（全部通过**段自身的 next 转换 + 起手守卫**表达）：
 * - 蓄力起手：轻击键长按 >= TEST_WEAPON_CHARGE_HOLD 松开触发 charge（起手候选守卫 holdAtLeast）
 * - 点按兜底起手：同键组无守卫兜底 tap（守卫变体 charge 声明在其之前 → 条件优先）
 * - 键组分离：重击键独立 heavy 链
 * - 方向组合键：tap 的 next 候选 [thrust(守卫 hasMoveInput), light_2(兜底)]
 * - 循环链：tap ↔ light_2、heavy_1 ↔ heavy_2；thrust 播完回 tap
 * - 无链单发：charge 的 next 为空（链终止）
 * - 冷却：charge 1.2s / tap 0.3s / heavy_1 0.6s 非 0，作为冷却机制验证夹具
 * - 空中单段：air 链单段（复用 tap pose），覆盖 air_attacking 起手/转换
 */

export const TEST_WEAPON_ID = 'test_weapon'

/** 蓄力阈值（秒）：攻击键按住时长 >= 该值时松开触发蓄力段 */
export const TEST_WEAPON_CHARGE_HOLD = 0.5

/** 段阶段序列：strike 动作段（ratio = 1，时长取段 duration）+ recovery 恢复段（时长取段 recovery） */
const segmentPhases = (): readonly AttackPhase[] => [
    {name: 'strike', durationRatio: 1, moveSpeedMultiplier: 0.3, cancellable: false},
    {name: 'recovery', durationRatio: 0, moveSpeedMultiplier: 0.35, cancellable: false},
]

/** 测试武器攻击链（段 id 均带 test_weapon 前缀，避免与生产段 id 混淆） */
const buildTestWeaponAttacks = (): WeaponAttacks => {
    const charge: AttackSegment = {
        id: 'test_weapon_charge', moduleId: 'one_handed', key: 'light', step: 1, label: '蓄力重劈',
        duration: 0.42, recovery: 0.28, phases: segmentPhases(), poseId: 'test_weapon_charge',
        damageMultiplier: 1, impact: 'heavy', poiseDamage: 4, cooldown: 1.2, next: [],
    }
    const tap: AttackSegment = {
        id: 'test_weapon_tap', moduleId: 'one_handed', key: 'light', step: 1, label: '点按轻击',
        duration: 0.2, recovery: 0.2, phases: segmentPhases(), poseId: 'test_weapon_tap',
        damageMultiplier: 1, impact: 'medium', poiseDamage: 1, cooldown: 0.3,
        next: [{to: 'test_weapon_thrust', guard: hasMoveInput}, {to: 'test_weapon_light_2'}],
    }
    const thrust: AttackSegment = {
        id: 'test_weapon_thrust', moduleId: 'one_handed', key: 'light', step: 2, label: '方向突刺',
        duration: 0.2, recovery: 0.2, phases: segmentPhases(), poseId: 'test_weapon_thrust',
        damageMultiplier: 1, impact: 'medium', poiseDamage: 1, cooldown: 0,
        next: [{to: 'test_weapon_tap'}],
    }
    const light2: AttackSegment = {
        id: 'test_weapon_light_2', moduleId: 'one_handed', key: 'light', step: 2,
        duration: 0.2, recovery: 0.2, phases: segmentPhases(), poseId: 'test_weapon_light_2',
        damageMultiplier: 1, impact: 'medium', poiseDamage: 1, cooldown: 0,
        next: [{to: 'test_weapon_tap'}],
    }
    const heavy1: AttackSegment = {
        id: 'test_weapon_heavy_1', moduleId: 'one_handed', key: 'heavy', step: 1,
        duration: 0.3, recovery: 0.2, phases: segmentPhases(), poseId: 'test_weapon_heavy_1',
        damageMultiplier: 1, impact: 'heavy', poiseDamage: 4, cooldown: 0.6,
        next: [{to: 'test_weapon_heavy_2'}],
    }
    const heavy2: AttackSegment = {
        id: 'test_weapon_heavy_2', moduleId: 'one_handed', key: 'heavy', step: 2,
        duration: 0.3, recovery: 0.2, phases: segmentPhases(), poseId: 'test_weapon_heavy_2',
        damageMultiplier: 1, impact: 'heavy', poiseDamage: 4, cooldown: 0,
        next: [{to: 'test_weapon_heavy_1'}],
    }
    const air1: AttackSegment = {
        id: 'test_weapon_air_1', moduleId: 'one_handed', key: 'air', step: 1,
        duration: 0.32, recovery: 0.2, phases: segmentPhases(), poseId: 'test_weapon_tap',
        damageMultiplier: 1.25, impact: 'medium', poiseDamage: 2, cooldown: 0,
        next: [],
    }
    const segments: Record<string, AttackSegment> = {}
    for (const segment of [charge, tap, thrust, light2, heavy1, heavy2, air1]) segments[segment.id] = segment

    return {
        segments,
        chains: {
            /* 起手候选顺序即优先级：蓄力守卫变体在前、点按兜底在后 */
            light: {
                key: 'light',
                entries: [
                    {segmentId: 'test_weapon_charge', guard: holdAtLeast(TEST_WEAPON_CHARGE_HOLD)},
                    {segmentId: 'test_weapon_tap'},
                ],
                steps: ['test_weapon_tap', 'test_weapon_light_2'],
            },
            heavy: {
                key: 'heavy',
                entries: [{segmentId: 'test_weapon_heavy_1'}],
                steps: ['test_weapon_heavy_1', 'test_weapon_heavy_2'],
            },
            /* 空中攻击：单段（无链），复用点按轻击 pose */
            air: {
                key: 'air',
                entries: [{segmentId: 'test_weapon_air_1'}],
                steps: ['test_weapon_air_1'],
            },
        },
    }
}

export const TEST_WEAPON: MeleeWeaponConfig = {
    weight: 0, id: TEST_WEAPON_ID, classId: TEST_WEAPON_ID, formId: 'humanoid', name: '测试武器', nameKey: 'weapon.test_weapon', type: 'melee',
    damageType: 'physical',
    attackModules: [{id: 'one_handed', nameKey: 'hold_mode.one_handed', holdMode: 'one_handed'}],
    damage: 3,
    knockbackForce: 4, knockbackY: 2,
    detectionRange: 8,
    detectBoxes: [{jointId: 'root', size: {x: 0.45, y: 1.1, z: 1.3}, offset: {x: 0, y: 0.5, z: 0.45}, rotation: {x: 0, y: 0, z: 0}}],
    mesh: {id: 'sword', bladeLen: 0.45, color: 0x55cc88, gripColor: 0x334433},
    equipBodyParts: ['main_hand', 'off_hand'],
    attackBoxes: [],
    attacks: {one_handed: buildTestWeaponAttacks()},
}

/** 创建测试武器运行时：直接由夹具武器解析攻击链，不注册进生产武器目录 */
export const createTestWeaponRuntime = (attackModule = 'one_handed'): WeaponRuntime => ({
    weapon: TEST_WEAPON,
    attackModule,
    attacks: weaponAttacksOf(TEST_WEAPON, attackModule),
})
