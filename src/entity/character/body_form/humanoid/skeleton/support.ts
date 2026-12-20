import type {SupportDefinition} from '../../common/support.ts'

/** 相位对应本体形步态轨道，偏移使用末端关节局部坐标。 */
export const SUPPORT_CHAINS = [
    {joints: ['rightLegHip', 'rightLegKnee', 'rightFoot'], walk: 0.25, run: 0.25, stance: 0.5, bend: 1, holdDistance: 0.12, replant: true},
    {joints: ['leftLegHip', 'leftLegKnee', 'leftFoot'], walk: 0.75, run: 0.75, stance: 0.5, bend: 1, holdDistance: 0.12, replant: true},
] as const satisfies readonly SupportDefinition[]
