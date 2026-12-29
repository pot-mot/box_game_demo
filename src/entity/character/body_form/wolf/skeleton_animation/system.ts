import {GAIT} from '../skeleton/support.ts'
import {defineCreatureProgressAnimation, type CreatureProgressConfig} from '../../common/skeleton_animation/progress_creature.ts'
import {buildWolfSkeleton} from '../skeleton/skeleton.ts'
import {createWolfPreviewClip} from './preview.ts'
import {wolfAttackClip, wolfBaseClip, WOLF_PRESERVED_JOINTS} from './clips.ts'

const wolfRot = (rest: Parameters<NonNullable<CreatureProgressConfig['weaponSwitch']>['sample']>[2], id: string): readonly [number, number, number] => {
    const pose = rest[id]
    if (pose === undefined) return [0, 0, 0]
    return 'rotation' in pose ? pose.rotation : pose
}

/** 狼动画定义：运行时统一走进度组合树；previewClip 采样同一棵树供骨骼编辑器使用。 */
const config: CreatureProgressConfig = {
    gait: GAIT,
    skeleton: buildWolfSkeleton,
    baseClip: wolfBaseClip,
    attackClip: wolfAttackClip,
    turnAim: {body: 'body', neck: 'neck', head: 'head'},
    preservedJoints: WOLF_PRESERVED_JOINTS,
    fallingJoints: ['flHip', 'flKnee', 'frHip', 'frKnee', 'rlHip', 'rlKnee', 'rrHip', 'rrKnee'],
    swimAttackLegs: ['rlHip', 'rlKnee', 'rlFoot', 'rrHip', 'rrKnee', 'rrFoot', 'tailA', 'tailB', 'tailC'],
    weaponSwitch: {
        joints: ['neck', 'head', 'jaw', 'flHip', 'frHip'],
        sample: (progress, _kind, rest) => {
            const reach = Math.sin(Math.PI * progress)
            const neck = wolfRot(rest, 'neck')
            const head = wolfRot(rest, 'head')
            const jaw = wolfRot(rest, 'jaw')
            const flHip = wolfRot(rest, 'flHip')
            const frHip = wolfRot(rest, 'frHip')
            return {
                /* 头颈弯向背部挂点收放口咬剑，双前肢略微屈膝亮爪蓄势 */
                neck: [neck[0] - 0.55 * reach, neck[1] + 0.65 * reach, neck[2]],
                head: [head[0] - 0.25 * reach, head[1] + 0.45 * reach, head[2]],
                jaw: [jaw[0] + 0.35 * reach, jaw[1], jaw[2]],
                flHip: [flHip[0] - 0.25 * reach, flHip[1], flHip[2]],
                frHip: [frHip[0] + 0.15 * reach, frHip[1], frHip[2]],
            }
        },
    },
}

export const WOLF_ANIMATION = defineCreatureProgressAnimation(config, createWolfPreviewClip(config))
