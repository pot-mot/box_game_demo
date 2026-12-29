import {movementDefaults} from '../../../../../character/movement.ts'
import type {GroundGait, SupportDefinition} from '../../common/support.ts'

const pace = movementDefaults('wolf')
export const GAIT: GroundGait = {
    walking: {speed: pace.speed, stride: 0.685, lift: 0.08},
    sprinting: {speed: pace.sprintSpeed, stride: 1.26, lift: 0.14},
}

const FRONT = {advance: -0.052, height: 0.98, bias: 0.37, curl: 0.56}
const REAR = {advance: 0.052, height: 0.88, bias: 0.22, curl: 0.46}

/** 相位对应本体形步态轨道，偏移使用末端关节局部坐标。 */
export const SUPPORT_CHAINS = [
    {joints: ['flHip', 'flKnee', 'flFoot'], contact: [0, 0, 0.05], sole: [0.08, 0.095], swingProfile: FRONT, walk: 0, run: 0, stance: 0.54, sprintStance: 0.275, bend: -1},
    {joints: ['frHip', 'frKnee', 'frFoot'], contact: [0, 0, 0.05], sole: [0.08, 0.095], swingProfile: FRONT, walk: 0.5, run: 0.92, stance: 0.54, sprintStance: 0.275, bend: -1},
    {joints: ['rlHip', 'rlKnee', 'rlFoot'], contact: [0, 0, 0.05], sole: [0.08, 0.095], swingProfile: REAR, walk: 0.5, run: 0.51, stance: 0.54, sprintStance: 0.275, bend: 1},
    {joints: ['rrHip', 'rrKnee', 'rrFoot'], contact: [0, 0, 0.05], sole: [0.08, 0.095], swingProfile: REAR, walk: 0, run: 0.43, stance: 0.54, sprintStance: 0.275, bend: 1},
] as const satisfies readonly SupportDefinition[]
