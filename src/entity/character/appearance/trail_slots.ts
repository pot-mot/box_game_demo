import type {Object3D} from 'three'
import type {AttackSegment} from '../../../character/weapon/attack_chain.ts'
import type {ResolvedAttackEffect} from '../../../character/weapon/attack_effect.ts'
import type {CreatureModel} from './types.ts'
import type {TrailSlotSample} from './weapon_trail.ts'

/** 过滤同一肢体上相邻的父子关节，只保留最末梢作为轨迹挂点（避免双线重叠）。 */
const DISTAL_OVERRIDES: readonly [proximal: string, distal: string][] = [
    ['wingLWrist', 'wingLClaw'],
    ['wingRWrist', 'wingRClaw'],
    ['jaw', 'mouthMount'],
    ['tailC', 'tailD'],
]

const pickDistalJoints = (jointIds: readonly string[]): string[] => {
    const set = new Set(jointIds)
    for (const [proximal, distal] of DISTAL_OVERRIDES) {
        if (set.has(proximal) && set.has(distal)) set.delete(proximal)
    }
    return [...set]
}

const isDescendantOf = (node: Object3D | null | undefined, ancestor: Object3D): boolean => {
    let cur: Object3D | null | undefined = node
    while (cur) {
        if (cur === ancestor) return true
        cur = cur.parent
    }
    return false
}

/**
 * 解析本帧全部需要产生轨迹的挂点（通用多槽：龙爪、翼刃双侧、狼爪、马蹄、双持副手、空手拳脚）。
 */
export const collectTrailSlots = (
    model: CreatureModel,
    segment: AttackSegment | undefined,
    active: boolean,
    offhandActive: boolean,
    effect: ResolvedAttackEffect,
    mainhandActive = active,
): TrailSlotSample[] => {
    const style = effect.kind === 'none'
        ? undefined
        : {thrust: segment?.thrustTrail, kind: effect.kind, color: effect.color, width: effect.width, lifetime: effect.lifetime, opacity: effect.opacity}

    if ((!active && !mainhandActive && !offhandActive) || !style) return []

    // 显式声明命中挂点关节的攻击段（飞龙翼爪/翼刃、狼爪、马蹄、尾扫等）：逐末梢关节生成独立轨迹。
    const mounts = segment?.hitMountJointIds
    if (mounts && mounts.length > 0) {
        if (!active) return []
        const result: TrailSlotSample[] = []
        for (const jointId of pickDistalJoints(mounts)) {
            const joint = model.jointGroups.get(jointId)
            if (!joint) continue
            // 挂点下若有武器尖端（如翼刃），优先用武器尖端；天然爪/蹄直接使用关节自身。
            const tip = model.weaponTip && isDescendantOf(model.weaponTip, joint)
                ? model.weaponTip
                : model.offhandWeaponTip && isDescendantOf(model.offhandWeaponTip, joint)
                    ? model.offhandWeaponTip
                    : joint
            result.push({key: `joint:${jointId}`, tip, active: true, style})
        }
        return result
    }

    const result: TrailSlotSample[] = []
    if (mainhandActive) {
        const mainTip = model.weaponTip
            ?? model.jointGroups.get('rightWeaponMount')
            ?? model.jointGroups.get('rightHandPivot')
        if (mainTip) result.push({key: 'main', tip: mainTip, active: true, style})
    }

    if (offhandActive) {
        const offTip = model.offhandWeaponTip
            ?? model.jointGroups.get('leftWeaponMount')
            ?? model.jointGroups.get('leftHandPivot')
        if (offTip) result.push({key: 'offhand', tip: offTip, active: true, style})
    }
    return result
}
