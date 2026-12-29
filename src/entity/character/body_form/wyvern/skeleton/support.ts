import {movementDefaults} from '../../../../../character/movement.ts'
import type {GroundGait, SupportDefinition} from '../../common/support.ts'

const pace = movementDefaults('wyvern')
export const GAIT: GroundGait = {
    walking: {speed: pace.speed, stride: 1.42, lift: 0.173},
    sprinting: {speed: pace.sprintSpeed, stride: 2.08, lift: 0.265},
}

const FRONT = {advance: -0.02, height: 0.72, bias: 0.29, curl: 0.26}
const REAR = {advance: 0.02, height: 1, bias: 0.36, curl: 0.46}

/** 相位对应本体形步态轨道，偏移使用末端关节局部坐标。 */
export const SUPPORT_CHAINS = [
    {joints: ['lHip', 'lKnee', 'lHock'], swingProfile: REAR, walk: 0, run: 0, stance: 0.6, bend: 1, sprintStance: 0.44, contact: [0, -0.066, 0.092], sole: [0.14, 0.235]},
    {joints: ['rHip', 'rKnee', 'rHock'], swingProfile: REAR, walk: 0.5, run: 0.5, stance: 0.6, bend: 1, sprintStance: 0.44, contact: [0, -0.066, 0.092], sole: [0.14, 0.235]},
    {joints: ['wingLBase', 'wingLElbow', 'wingLWrist', 'wingLClaw'],
        preserveBranches: ['wingLFingerA', 'wingLFingerB', 'wingLFingerC', 'wingLFingerD'],
        swingProfile: FRONT, walk: 0.5, run: 0.5, stance: 0.6, bend: 1, sprintStance: 0.44, contact: [0, -0.046, 0.036], sole: [0.103, 0.18]},
    {joints: ['wingRBase', 'wingRElbow', 'wingRWrist', 'wingRClaw'],
        preserveBranches: ['wingRFingerA', 'wingRFingerB', 'wingRFingerC', 'wingRFingerD'],
        swingProfile: FRONT, walk: 0, run: 0, stance: 0.6, bend: 1, sprintStance: 0.44, contact: [0, -0.046, 0.036], sole: [0.103, 0.18]},
] as const satisfies readonly SupportDefinition[]
