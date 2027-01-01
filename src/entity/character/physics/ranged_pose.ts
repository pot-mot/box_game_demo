import {MathUtils, Quaternion, Vector3, type Object3D} from 'three'
import type {CreatureModel} from '../appearance/types.ts'
import type {RangedWeaponConfig} from '../../../character/weapon/ranged_weapon.ts'
import {launchPitch} from '../projectile/trajectory.ts'

const origin = new Vector3()
const axis = new Vector3()
const desired = new Vector3()
const parentInverse = new Quaternion()
const rotation = new Quaternion()
const correction = new Quaternion()
const identity = new Quaternion()
const armRotation = new Quaternion()
const armParent = new Quaternion()
const residual = new Quaternion()

/** 贴地和移动混合完成后，围绕胸椎整体调整上身，保持双手与武器的相对位置。
 * 第二次求解补偿第一次转动带来的发射点位移。释放后逐渐交还后坐和收招。 */
export const alignRangedPose = (
    model: CreatureModel, muzzle: Object3D, weapon: RangedWeaponConfig,
    target: {x: number, y: number, z: number}, charge: number | undefined, progress: number, leftHanded: boolean,
): void => {
    const chest = model.jointGroups.get('chest')
    if (!chest?.parent) return
    const weight = MathUtils.smoothstep(progress, 0.06, 0.32) * (1 - MathUtils.smoothstep(progress, 0.37, 0.59))
    if (weight === 0) return
    chest.parent.getWorldQuaternion(parentInverse).invert()
    muzzle.getWorldPosition(origin)
    const tip = muzzle === model.weaponTip ? model.weaponGroup : null
    if (tip) axis.subVectors(origin, tip.getWorldPosition(axis)).normalize().applyQuaternion(parentInverse)
    else axis.set(0, 0, 1)
    // 投掷单臂发力，手臂承担大部分俯仰，避免仰投时整段腰背向后折。
    const arm = weapon.projectile.kind === 'thrown_weapon'
        ? model.jointGroups.get(leftHanded ? 'leftArmShoulder' : 'rightArmShoulder') : undefined
    if (arm?.parent) {
        armRotation.copy(arm.quaternion)
        arm.parent.getWorldQuaternion(armParent).premultiply(parentInverse)
    }
    rotation.copy(chest.quaternion)
    for (let i = 0; i < 2; i++) {
        const dx = target.x - origin.x, dz = target.z - origin.z
        const distance = Math.hypot(dx, dz)
        const pitch = launchPitch(weapon, distance, target.y - origin.y, charge)
        const yaw = Math.atan2(dx, dz)
        desired.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
            .applyQuaternion(parentInverse)
        correction.setFromUnitVectors(axis, desired)
        // 大角度转身交给角色朝向，避免镜头越过身后时折腰。
        const angle = 2 * Math.acos(Math.min(1, correction.w))
        if (angle > 0.85) correction.slerp(identity, 1 - 0.85 / angle)
        correction.slerp(identity, 1 - weight)
        if (arm?.parent) {
            // 把上身空间的剩余旋转转换到肩关节局部空间。
            residual.copy(armParent).invert().multiply(correction).multiply(armParent).slerp(identity, 0.4)
            arm.quaternion.copy(armRotation).premultiply(residual)
            correction.slerp(identity, 0.6)
        }
        chest.quaternion.copy(rotation).premultiply(correction)
        if (i === 0) muzzle.getWorldPosition(origin)
    }
}
