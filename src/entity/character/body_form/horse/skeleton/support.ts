import {movementDefaults} from '../../../../../character/movement.ts'
import type {GroundGait, SupportDefinition} from '../../common/support.ts'

const pace = movementDefaults('horse')
export const GAIT: GroundGait = {
    reachMargin: 0.014,
    walking: {speed: pace.speed, stride: 1.23, lift: 0.113},
    sprinting: {speed: pace.sprintSpeed, stride: 2.28, lift: 0.21},
}

const FRONT = {advance: -0.024, height: 1.09, bias: 0.53, curl: 0.91}
const REAR = {advance: 0.032, height: 0.86, bias: 0.18, curl: 0.62}

/** 相位对应本体形步态轨道，偏移使用末端关节局部坐标。 */
export const SUPPORT_CHAINS = [
    {joints: ['flHip', 'flKnee', 'flFetlock', 'flFoot'], contact: [0, 0, 0.025], sole: [0.102, 0.11], swingProfile: FRONT, walk: 0.75, run: 0.62, stance: 0.57, sprintStance: 0.25, bend: 1},
    {joints: ['frHip', 'frKnee', 'frFetlock', 'frFoot'], contact: [0, 0, 0.025], sole: [0.102, 0.11], swingProfile: FRONT, walk: 0.25, run: 0.5, stance: 0.57, sprintStance: 0.25, bend: 1},
    {joints: ['rlHip', 'rlKnee', 'rlHock', 'rlFoot'], contact: [0, 0, 0.025], sole: [0.102, 0.11], swingProfile: REAR, walk: 0, run: 0, stance: 0.57, sprintStance: 0.25, bend: 1},
    {joints: ['rrHip', 'rrKnee', 'rrHock', 'rrFoot'], contact: [0, 0, 0.025], sole: [0.102, 0.11], swingProfile: REAR, walk: 0.5, run: 0.875, stance: 0.57, sprintStance: 0.25, bend: 1},
] as const satisfies readonly SupportDefinition[]
