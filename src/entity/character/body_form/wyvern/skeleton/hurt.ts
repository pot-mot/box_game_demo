import type {HurtBlockProfile} from '../../../../../character/hurt_blocks.ts'
import {boneHurtBuilder, boxHurt, segmentHurt} from '../../common/creature_runtime/hurt.ts'
import {buildWyvernSkeleton} from './skeleton.ts'

const bone = boneHurtBuilder(buildWyvernSkeleton())

const side = (id: string, key: string, wing: string): HurtBlockProfile => [
    bone(id + 'Leg', key + 'Knee', 0.172),
    segmentHurt(id + 'Shin', key + 'Knee', [0, -0.36, -0.437], 0.098),
    segmentHurt(id + 'Ankle', key + 'Knee', [0, -0.555, -0.36], 0.068, [0, -0.36, -0.437]),
    boxHurt(id + 'Foot', key + 'Hock', [0, 0, 0.097], [0.131, 0.065, 0.151]),
    bone(wing, 'wing' + key.toUpperCase() + 'Elbow', 0.127),
    bone(wing + 'Forearm', 'wing' + key.toUpperCase() + 'Wrist', 0.082),
    boxHurt(wing + 'Palm', 'wing' + key.toUpperCase() + 'Claw', [0, 0.023, 0.057], [0.101, 0.066, 0.094]),
    bone(wing + 'Wrist', 'wing' + key.toUpperCase() + 'Claw', 0.079),
]

export const WYVERN_HURT_BLOCKS: HurtBlockProfile = [
    boxHurt('head', 'head', [0, 0.067, 0.15], [0.204, 0.131, 0.211]),
    boxHurt('muzzle', 'head', [0, 0.003, 0.478], [0.13, 0.083, 0.165]),
    boxHurt('jaw', 'jaw', [0, -0.012, 0.153], [0.098, 0.036, 0.177]),
    bone('neck', 'head', 0.152), bone('neckBase', 'neck', 0.185),
    boxHurt('torso', 'body', [0, 0, 0.167], [0.35, 0.285, 0.327]),
    boxHurt('pelvis', 'body', [0, 0.02, -0.441], [0.311, 0.22, 0.295]),
    bone('tail', 'tailB', 0.166), bone('tailMid', 'tailC', 0.123), bone('tailEnd', 'tailD', 0.084),
    segmentHurt('tailTip', 'tailD', [0, 0, -0.266], 0.049),
    ...side('left', 'l', 'wingLeft'), ...side('right', 'r', 'wingRight'),
]
