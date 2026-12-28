import type {SupportDefinition} from '../../common/support.ts'

/** 相位对应本体形步态轨道，偏移使用末端关节局部坐标。 */
export const SUPPORT_CHAINS = [
    {joints: ['flHip', 'flKnee', 'flFetlock', 'flFoot'], contact: [0, 0, 0.025], sole: [0.102, 0.11], walk: 0.25, run: 0, stance: 0.62, bend: 1},
    {joints: ['frHip', 'frKnee', 'frFetlock', 'frFoot'], contact: [0, 0, 0.025], sole: [0.102, 0.11], walk: 0.75, run: 0, stance: 0.62, bend: 1},
    {joints: ['rlHip', 'rlKnee', 'rlHock', 'rlFoot'], contact: [0, 0, 0.025], sole: [0.102, 0.11], walk: 0, run: 0.5, stance: 0.62, bend: 1},
    {joints: ['rrHip', 'rrKnee', 'rrHock', 'rrFoot'], contact: [0, 0, 0.025], sole: [0.102, 0.11], walk: 0.5, run: 0.5, stance: 0.62, bend: 1},
] as const satisfies readonly SupportDefinition[]
