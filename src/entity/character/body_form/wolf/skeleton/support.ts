import type {SupportDefinition} from '../../common/support.ts'

/** 相位对应本体形步态轨道，偏移使用末端关节局部坐标。 */
export const SUPPORT_CHAINS = [
    {joints: ['flHip', 'flKnee', 'flFoot'], contact: [0, 0, 0.05], sole: [0.08, 0.095], walk: 0, run: 0, stance: 0.58, bend: -1},
    {joints: ['frHip', 'frKnee', 'frFoot'], contact: [0, 0, 0.05], sole: [0.08, 0.095], walk: 0.5, run: 0, stance: 0.58, bend: -1},
    {joints: ['rlHip', 'rlKnee', 'rlFoot'], contact: [0, 0, 0.05], sole: [0.08, 0.095], walk: 0.5, run: 0.5, stance: 0.58, bend: 1},
    {joints: ['rrHip', 'rrKnee', 'rrFoot'], contact: [0, 0, 0.05], sole: [0.08, 0.095], walk: 0, run: 0.5, stance: 0.58, bend: 1},
] as const satisfies readonly SupportDefinition[]
