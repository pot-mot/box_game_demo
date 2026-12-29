import {movementDefaults} from '../../../../../character/movement.ts'
import type {GroundGait, SupportDefinition} from '../../common/support.ts'

const pace = movementDefaults('humanoid')
export const GAIT: GroundGait = {
    pelvis: true,
    walking: {speed: pace.speed, stride: 0.72, lift: 0.067},
    sprinting: {speed: pace.sprintSpeed, stride: 1.44, lift: 0.15},
}

/** 相位对应本体形步态轨道，偏移使用末端关节局部坐标。 */
export const SUPPORT_CHAINS = [
    {joints: ['rightLegHip', 'rightLegKnee', 'rightFoot'], walk: 0.275, run: 0.15, stance: 0.55, sprintStance: 0.3, bend: 1, holdDistance: 0.12, replant: true},
    {joints: ['leftLegHip', 'leftLegKnee', 'leftFoot'], walk: 0.775, run: 0.65, stance: 0.55, sprintStance: 0.3, bend: 1, holdDistance: 0.12, replant: true},
] as const satisfies readonly SupportDefinition[]
