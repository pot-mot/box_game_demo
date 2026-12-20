import type {SupportDefinition} from '../../common/support.ts'

/** 相位对应本体形步态轨道，偏移使用末端关节局部坐标。 */
export const SUPPORT_CHAINS = [
    {joints: ['lHip', 'lKnee', 'lHock'], walk: 0, run: 0, stance: 0.6, bend: 1, sprintStance: 0.78, contact: [0, -0.045, 0.16]},
    {joints: ['rHip', 'rKnee', 'rHock'], walk: 0.5, run: 0.5, stance: 0.6, bend: 1, sprintStance: 0.78, contact: [0, -0.045, 0.16]},
    {joints: ['wingLBase', 'wingLElbow', 'wingLWrist', 'wingLClaw'], walk: 0.5, run: 0.5, stance: 0.6, bend: 1, sprintStance: 0.78, contact: [0, -0.04, 0]},
    {joints: ['wingRBase', 'wingRElbow', 'wingRWrist', 'wingRClaw'], walk: 0, run: 0, stance: 0.6, bend: 1, sprintStance: 0.78, contact: [0, -0.04, 0]},
] as const satisfies readonly SupportDefinition[]
