import {GAIT} from '../skeleton/support.ts'
import {defineCreatureProgressAnimation, type CreatureProgressConfig} from '../../common/skeleton_animation/progress_creature.ts'
import {buildWyvernSkeleton} from '../skeleton/skeleton.ts'
import {createWyvernPreviewClip} from './preview.ts'
import {wyvernAttackClip, wyvernBaseClip, WYVERN_PRESERVED_JOINTS} from './clips.ts'

const wyvernRot = (rest: Parameters<NonNullable<CreatureProgressConfig['weaponSwitch']>['sample']>[2], id: string): readonly [number, number, number] => {
    const pose = rest[id]
    if (pose === undefined) return [0, 0, 0]
    return 'rotation' in pose ? pose.rotation : pose
}

/** 双足飞龙动画定义：运行时统一走进度组合树；previewClip 采样同一棵树供骨骼编辑器使用。 */
const config: CreatureProgressConfig = {
    gait: GAIT,
    skeleton: buildWyvernSkeleton,
    baseClip: wyvernBaseClip,
    attackClip: wyvernAttackClip,
    turnAim: {body: 'body', neck: 'neck', head: 'head'},
    preservedJoints: WYVERN_PRESERVED_JOINTS,
    fallingJoints: ['lHip', 'lKnee', 'rHip', 'rKnee'],
    swimAttackLegs: ['lHip', 'lKnee', 'lHock', 'rHip', 'rKnee', 'rHock', 'tailA', 'tailB', 'tailC', 'tailD'],
    weaponSwitch: {
        joints: ['neck', 'head', 'jaw', 'wingLBase', 'wingRBase'],
        sample: (progress, _kind, rest) => {
            const reach = Math.sin(Math.PI * progress)
            const neck = wyvernRot(rest, 'neck')
            const head = wyvernRot(rest, 'head')
            const jaw = wyvernRot(rest, 'jaw')
            const wingL = wyvernRot(rest, 'wingLBase')
            const wingR = wyvernRot(rest, 'wingRBase')
            return {
                neck: [neck[0] - 0.35 * reach, neck[1], neck[2]],
                head: [head[0] - 0.2 * reach, head[1], head[2]],
                jaw: [jaw[0] + 0.3 * reach, jaw[1], jaw[2]],
                wingLBase: [wingL[0], wingL[1], wingL[2] + 0.28 * reach],
                wingRBase: [wingR[0], wingR[1], wingR[2] - 0.28 * reach],
            }
        },
    },
}

export const WYVERN_ANIMATION = defineCreatureProgressAnimation(config, createWyvernPreviewClip(config))
