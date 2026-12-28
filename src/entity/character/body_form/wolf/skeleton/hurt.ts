import type {HurtBlockProfile} from '../../../../../character/hurt_blocks.ts'
import {boneHurtBuilder, boxHurt, segmentHurt} from '../../common/creature_runtime/hurt.ts'
import {buildWolfSkeleton} from './skeleton.ts'

const bone = boneHurtBuilder(buildWolfSkeleton())

const leg = (id: string, key: string, rear: boolean): HurtBlockProfile => [
    bone(id, key + 'Knee', rear ? 0.069 : 0.058),
    segmentHurt(id + 'Shin', key + 'Knee', [0, -0.123, rear ? -0.114 : -0.018], 0.037),
    segmentHurt(id + 'Pastern', key + 'Knee', [0, -0.2, rear ? -0.075 : 0.02], 0.03,
        [0, -0.123, rear ? -0.114 : -0.018]),
    boxHurt(id + 'Paw', key + 'Foot', [0, 0.036, 0.055], [0.053, 0.036, 0.078]),
]

export const WOLF_HURT_BLOCKS: HurtBlockProfile = [
    boxHurt('head', 'head', [0, 0.054, 0.115], [0.108, 0.103, 0.127]),
    boxHurt('muzzle', 'head', [0, 0.005, 0.313], [0.061, 0.055, 0.092]),
    bone('neck', 'head', 0.124),
    boxHurt('torso', 'body', [0, 0, 0.17], [0.145, 0.171, 0.191]),
    boxHurt('haunch', 'body', [0, 0.039, -0.19], [0.131, 0.131, 0.194]),
    bone('tail', 'tailB', 0.067), bone('tailMid', 'tailC', 0.085),
    segmentHurt('tailTip', 'tailC', [0, -0.113, -0.21], 0.053),
    ...leg('frontLeftLeg', 'fl', false), ...leg('frontRightLeg', 'fr', false),
    ...leg('rearLeftLeg', 'rl', true), ...leg('rearRightLeg', 'rr', true),
]
