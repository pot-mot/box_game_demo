import {GAIT} from '../skeleton/support.ts'
import {defineCreatureProgressAnimation, type CreatureProgressConfig} from '../../common/skeleton_animation/progress_creature.ts'
import {buildHorseSkeleton} from '../skeleton/skeleton.ts'
import {createHorsePreviewClip} from './preview.ts'
import {horseAttackClip, horseBaseClip, HORSE_PRESERVED_JOINTS} from './clips.ts'

const horseRot = (rest: Parameters<NonNullable<CreatureProgressConfig['weaponSwitch']>['sample']>[2], id: string): readonly [number, number, number] => {
    const pose = rest[id]
    if (pose === undefined) return [0, 0, 0]
    return 'rotation' in pose ? pose.rotation : pose
}

/** 马动画定义：运行时统一走进度组合树；previewClip 采样同一棵树供骨骼编辑器使用。 */
const config: CreatureProgressConfig = {
    gait: GAIT,
    skeleton: buildHorseSkeleton,
    baseClip: horseBaseClip,
    attackClip: horseAttackClip,
    turnAim: {body: 'body', neck: 'neck', head: 'head'},
    preservedJoints: HORSE_PRESERVED_JOINTS,
    fallingJoints: ['flHip', 'flKnee', 'frHip', 'frKnee', 'rlHip', 'rlKnee', 'rrHip', 'rrKnee'],
    swimAttackLegs: ['rlHip', 'rlKnee', 'rlFoot', 'rrHip', 'rrKnee', 'rrFoot', 'tailA', 'tailB', 'tailC'],
    weaponSwitch: {
        joints: ['neck', 'head'],
        sample: (progress, _kind, rest) => {
            const reach = Math.sin(Math.PI * progress)
            const neck = horseRot(rest, 'neck')
            const head = horseRot(rest, 'head')
            return {
                neck: [neck[0] - 0.22 * reach, neck[1], neck[2]],
                head: [head[0] + 0.18 * reach, head[1], head[2]],
            }
        },
    },
}

export const HORSE_ANIMATION = defineCreatureProgressAnimation(config, createHorsePreviewClip(config))
