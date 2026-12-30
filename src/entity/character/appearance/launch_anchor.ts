import type {RangedWeaponConfig} from '../../../character/weapon/ranged_weapon.ts'
import type {CreatureModel} from './types.ts'

/** 口部等专用挂点优先。弓箭从弓把、投掷物从手心脱离，枪弩和法术从武器末端射出。 */
export const launchAnchor = (model: CreatureModel, weapon: RangedWeaponConfig) => {
    const joint = weapon.mountJointId && model.jointGroups.get(weapon.mountJointId)
    if (joint) return joint
    const kind = weapon.projectile.kind
    return kind === 'arrow' || kind === 'thrown_weapon' ? model.weaponGroup : model.weaponTip ?? model.weaponGroup
}
