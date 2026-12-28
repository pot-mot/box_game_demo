import type {HurtBlockProfile} from '../../../../../character/hurt_blocks.ts'
import {boneHurtBuilder, boxHurt} from '../../common/creature_runtime/hurt.ts'
import {buildHorseSkeleton} from './skeleton.ts'

const bone = boneHurtBuilder(buildHorseSkeleton())

const leg = (id: string, key: string, rear: boolean): HurtBlockProfile => [
    bone(id, key + 'Knee', rear ? 0.117 : 0.096),
    bone(id + 'Shin', key + (rear ? 'Hock' : 'Fetlock'), rear ? 0.065 : 0.051),
    bone(id + 'Pastern', key + 'Foot', 0.046),
    boxHurt(id + 'Hoof', key + 'Foot', [0, 0.061, 0.025], [0.078, 0.061, 0.092]),
]

export const HORSE_HURT_BLOCKS: HurtBlockProfile = [
    boxHurt('head', 'head', [0, 0.02, 0.067], [0.128, 0.139, 0.158]),
    boxHurt('muzzle', 'head', [0, -0.017, 0.338], [0.087, 0.093, 0.127]),
    bone('neck', 'head', 0.14), bone('neckBase', 'neck', 0.176),
    boxHurt('torso', 'body', [0, 0, -0.171], [0.27, 0.287, 0.555]),
    boxHurt('chest', 'body', [0, 0.05, 0.298], [0.237, 0.286, 0.206]),
    bone('tail', 'tailB', 0.069), bone('tailMid', 'tailC', 0.075),
    ...leg('frontLeftLeg', 'fl', false), ...leg('frontRightLeg', 'fr', false),
    ...leg('rearLeftLeg', 'rl', true), ...leg('rearRightLeg', 'rr', true),
]
