/** 攻击特效种类常量（由武器/招式实例配置或自动推导） */
export const ATTACK_EFFECT_KINDS = ['blade', 'blunt', 'shock', 'cast', 'breath', 'none'] as const
export type AttackEffectKind = typeof ATTACK_EFFECT_KINDS[number]

/**
 * 可挂在武器实例（`WeaponModelConfig`）或具体攻击段（`AttackSegment`）上的特效参数。
 * 任意字段缺省时，按「段覆盖 > 武器实例覆盖 > 武器类型默认」逐级回退。
 */
export interface AttackEffectConfig {
    readonly kind?: AttackEffectKind
    /** 主色（RGB 数值，如 0xffd070） */
    readonly color?: number
    /** 辅助色（爆发环 / 蓄力核心 / 碎屑，缺省取主色或预设） */
    readonly accentColor?: number
    /** 轨迹宽度（m） */
    readonly width?: number
    /** 单点轨迹存活时长（秒） */
    readonly lifetime?: number
    /** 最大不透明度（0..1） */
    readonly opacity?: number
}

/** 解析后的完整攻击特效参数 */
export interface ResolvedAttackEffect {
    readonly kind: AttackEffectKind
    readonly color: number
    readonly accentColor: number
    readonly width: number
    readonly lifetime: number
    readonly opacity: number
}

type ActiveEffectKind = Exclude<AttackEffectKind, 'none'>

/** 各特效种类的轻量风格化默认预设 */
export const DEFAULT_ATTACK_EFFECTS: Readonly<Record<ActiveEffectKind, Omit<ResolvedAttackEffect, 'kind'>>> = {
    blade: {color: 0xffd070, accentColor: 0xfff0c0, width: 0.07, lifetime: 0.18, opacity: 0.55},
    blunt: {color: 0xdce8f5, accentColor: 0x9bb4cc, width: 0.15, lifetime: 0.22, opacity: 0.38},
    shock: {color: 0xe8eef5, accentColor: 0xffffff, width: 0.12, lifetime: 0.12, opacity: 0.42},
    cast: {color: 0x7ce8ff, accentColor: 0xffffff, width: 0.055, lifetime: 0.2, opacity: 0.45},
    breath: {color: 0xff8a3d, accentColor: 0xffd27a, width: 0.1, lifetime: 0.16, opacity: 0.5},
}

/** 吐息属性默认色表 */
const BREATH_COLORS: Readonly<Record<string, {readonly color: number; readonly accent: number}>> = {
    fire: {color: 0xff7a2a, accent: 0xffd86b},
    fireball: {color: 0xff6a1a, accent: 0xffe07d},
    lightning: {color: 0x78b8ff, accent: 0xe6f4ff},
    laser: {color: 0xff5266, accent: 0xffd6dc},
    natural: {color: 0xffb347, accent: 0xfff1c4},
}

/** 推导武器特效输入所需的最小字段集合 */
export interface AttackEffectWeaponLike {
    readonly id?: string
    readonly classId?: string
    readonly type: 'melee' | 'ranged'
    readonly mesh: {readonly id: string}
    readonly breathKind?: string
    readonly attackEffect?: AttackEffectConfig
}

const inferKind = (weapon: AttackEffectWeaponLike): AttackEffectKind => {
    if (weapon.type === 'ranged') {
        if (weapon.breathKind !== undefined) return 'breath'
        if (weapon.mesh.id === 'staff' || weapon.id === 'magic_wand') return 'cast'
        return 'none'
    }
    if (weapon.mesh.id === 'war_hammer' || weapon.classId === 'war_hammer') return 'blunt'
    if (weapon.mesh.id.startsWith('shield_') || weapon.classId === 'unarmed' || weapon.classId === 'horse_hooves') {
        return 'shock'
    }
    return 'blade'
}

/** 合并段覆盖、武器实例覆盖与类型默认预设，得到最终特效参数 */
export const resolveAttackEffect = (
    weapon: AttackEffectWeaponLike,
    segmentOverride?: AttackEffectConfig,
): ResolvedAttackEffect => {
    const weaponOverride = weapon.attackEffect
    const kind = segmentOverride?.kind ?? weaponOverride?.kind ?? inferKind(weapon)
    if (kind === 'none') {
        return {kind: 'none', color: 0xffffff, accentColor: 0xffffff, width: 0, lifetime: 0, opacity: 0}
    }
    const base = DEFAULT_ATTACK_EFFECTS[kind]
    const breathPalette = kind === 'breath' && weapon.breathKind !== undefined
        ? BREATH_COLORS[weapon.breathKind]
        : undefined
    const color = segmentOverride?.color ?? weaponOverride?.color ?? breathPalette?.color ?? base.color
    const accentColor = segmentOverride?.accentColor ?? weaponOverride?.accentColor ?? breathPalette?.accent ?? base.accentColor
    return {
        kind,
        color,
        accentColor,
        width: segmentOverride?.width ?? weaponOverride?.width ?? base.width,
        lifetime: segmentOverride?.lifetime ?? weaponOverride?.lifetime ?? base.lifetime,
        opacity: segmentOverride?.opacity ?? weaponOverride?.opacity ?? base.opacity,
    }
}
