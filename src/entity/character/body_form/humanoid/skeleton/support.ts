import {movementDefaults} from '../../../../../character/movement.ts'
import type {GroundGait, SupportDefinition} from '../../common/support.ts'

const pace = movementDefaults('humanoid')
export const GAIT: GroundGait = {
    pelvis: true,
    attackStep(pose, u, out) {
        const sword = pose === 'long_sword_one_handed_light_1' || pose === 'long_sword_one_handed_light_2'
        const axe = pose === 'dual_axe_dual_wield_light_1' || pose === 'dual_axe_dual_wield_light_2'
        const hammer = pose === 'war_hammer_two_handed_heavy_1' || pose === 'war_hammer_two_handed_heavy_2'
        if (!sword && !axe && !hammer) return false
        const ramp = (start: number, end: number) => {
            const t = Math.min(1, Math.max(0, (u - start) / (end - start)))
            return t * t * (3 - 2 * t)
        }
        const plant = ramp(0.23, 0.46)
        const recover = ramp(hammer ? 0.72 : 0.66, 0.96)
        const stance = plant - recover
        const load = ramp(0.08, 0.31) - ramp(0.36, 0.5)
        out.weight = ramp(0, 0.22) - ramp(0.82, 1)
        out.fixedHeight = pose === 'war_hammer_two_handed_heavy_2' ? stance : 0
        out.left = axe ? pose.endsWith('_2') : sword && pose.endsWith('_1')
        out.forward = (hammer ? 0.235 : axe ? 0.215 : 0.225) * stance
        const brace = ramp(0.04, 0.25)
        out.rear = -0.11 * (brace - recover)
        out.rearLift = 0.1 * brace * (1 - brace)
        out.lift = 4 * (0.062 * plant * (1 - plant) + 0.035 * recover * (1 - recover))
        out.drop = (hammer ? 0.071 : 0.032) * load
            + (hammer ? 0.122 : 0.079) * (ramp(0.31, hammer ? 0.58 : 0.49) - recover)
        out.shift = 0.056 * stance - 0.028 * load
        return true
    },
    walking: {speed: pace.speed, stride: 0.72, lift: 0.067},
    sprinting: {speed: pace.sprintSpeed, stride: 1.44, lift: 0.15},
}

/** 相位对应本体形步态轨道，偏移使用末端关节局部坐标。 */
export const SUPPORT_CHAINS = [
    {joints: ['rightLegHip', 'rightLegKnee', 'rightFoot'], walk: 0.275, run: 0.15, stance: 0.55, sprintStance: 0.3, bend: 1, holdDistance: 0.12, replant: true},
    {joints: ['leftLegHip', 'leftLegKnee', 'leftFoot'], walk: 0.775, run: 0.65, stance: 0.55, sprintStance: 0.3, bend: 1, holdDistance: 0.12, replant: true},
] as const satisfies readonly SupportDefinition[]
