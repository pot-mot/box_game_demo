import type {SupportDefinition} from '../../common/support.ts'

/** 相位对应本体形步态轨道，偏移使用末端关节局部坐标。 */
export const SUPPORT_CHAINS = [
    {joints: ['lHip', 'lKnee', 'lHock'], walk: 0, run: 0, stance: 0.6, bend: 1, sprintStance: 0.78, contact: [0, -0.066, 0.092], sole: [0.14, 0.235]},
    {joints: ['rHip', 'rKnee', 'rHock'], walk: 0.5, run: 0.5, stance: 0.6, bend: 1, sprintStance: 0.78, contact: [0, -0.066, 0.092], sole: [0.14, 0.235]},
    {joints: ['wingLBase', 'wingLElbow', 'wingLWrist', 'wingLClaw'],
        preserveBranches: ['wingLFingerA', 'wingLFingerB', 'wingLFingerC', 'wingLFingerD'],
        walk: 0.5, run: 0.5, stance: 0.6, bend: 1, sprintStance: 0.78, contact: [0, -0.046, 0.036], sole: [0.103, 0.18]},
    {joints: ['wingRBase', 'wingRElbow', 'wingRWrist', 'wingRClaw'],
        preserveBranches: ['wingRFingerA', 'wingRFingerB', 'wingRFingerC', 'wingRFingerD'],
        walk: 0, run: 0, stance: 0.6, bend: 1, sprintStance: 0.78, contact: [0, -0.046, 0.036], sole: [0.103, 0.18]},
] as const satisfies readonly SupportDefinition[]
