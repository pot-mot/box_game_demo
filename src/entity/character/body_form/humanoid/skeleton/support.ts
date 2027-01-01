import {movementDefaults} from '../../../../../character/movement.ts'
import {MODEL_BASE_HEIGHT} from '../../../../../render/constants.ts'
import type {GroundGait, SupportDefinition} from '../../common/support.ts'
import {ATTACK_CLIPS} from '../skeleton_animation/attack_clips/index.ts'
import {LANDMARKS} from './v2/constants.ts'

const pace = movementDefaults('humanoid')
// 用首个接触时刻的腿部姿态决定前脚。投射物先站稳再出手，空袭只在触地后接管支撑。
interface Footwork {
    left: boolean
    reach: number
    rear: number
    plant: number
    recover: number
    landing: boolean
}

const attackSteps = new Map<string, Footwork>()
for (const [id, clip] of Object.entries(ATTACK_CLIPS)) {
    const landing = id.includes('_air_')
    const ranged = !landing && !id.includes('_light_') && !id.includes('_heavy_')
    const heavy = id.includes('_heavy_')
    const thrown = /^(throwing_|grenade_|molotov_)/.test(id)
    const contact = clip.events?.find(event => event.name === 'hitbox_on')?.time ?? clip.duration * 0.46
    const plant = ranged ? 0.19 : Math.min(0.46, contact / clip.duration)
    const time = (landing ? 0.55 : ranged ? 0.4 : plant) * clip.duration
    const index = clip.times.findIndex(t => t >= time)
    const forward = (side: string) => {
        const hip = clip.joints[side + 'LegHip'][index][0]
        return -Math.sin(hip) - Math.sin(hip + clip.joints[side + 'LegKnee'][index][0])
    }
    const reach = id.startsWith('spear_') ? 0.225 : id.startsWith('unarmed_') ? 0.15
        : id.startsWith('short_sword_') ? 0.165 : heavy ? 0.21 : 0.185
    attackSteps.set(id, {
        left: forward('left') > forward('right'),
        reach: ranged ? (thrown ? 0.135 : 0.09) : reach,
        rear: ranged ? 0.065 : reach * 0.46,
        plant, landing,
        recover: landing ? 0.66 : ranged ? 0.64 : heavy || id.includes('_dual_wield_') ? 0.72 : 0.66,
    })
}

// 已单独校准过换脚与随挥的连段覆盖通用步长。
const registerSteps = (chain: string, feet: [boolean, boolean], reach: number, recover: number) => {
    feet.forEach((left, i) => {
        const step = attackSteps.get(chain + '_' + (i + 1))
        if (step) Object.assign(step, {left, reach, recover, rear: 0.11})
    })
}
registerSteps('long_sword_one_handed_light', [true, false], 0.225, 0.66)
registerSteps('long_sword_one_handed_heavy', [false, true], 0.21, 0.68)
registerSteps('dual_axe_dual_wield_light', [false, true], 0.215, 0.66)
registerSteps('dual_axe_dual_wield_heavy', [false, true], 0.22, 0.73)
registerSteps('war_hammer_two_handed_light', [false, true], 0.195, 0.69)
registerSteps('war_hammer_two_handed_heavy', [false, false], 0.235, 0.72)

export const GAIT: GroundGait = {
    pelvis: true,
    attackStep(pose, u, out) {
        const step = attackSteps.get(pose)
        if (!step) return false
        const ramp = (start: number, end: number) => {
            const t = Math.min(1, Math.max(0, (u - start) / (end - start)))
            return t * t * (3 - 2 * t)
        }
        const plant = step.landing ? ramp(0.27, 0.48) : ramp(step.plant * 0.5, step.plant)
        const recover = ramp(step.recover, 0.96)
        const stance = plant - recover
        out.weight = ramp(0, step.plant * 0.5) - ramp(0.82, 1)
        out.fixedHeight = pose === 'war_hammer_two_handed_heavy_2' ? stance : 0
        out.left = step.left
        out.forward = step.reach * stance
        const brace = step.landing ? plant : ramp(0, step.plant * 0.5)
        out.rear = -step.rear * (brace - recover)
        out.rearLift = step.landing ? 0 : Math.min(0.1, step.rear) * brace * (1 - brace)
        const lift = step.landing ? 0 : Math.min(0.062, step.reach * 0.3)
        out.lift = 4 * (lift * plant * (1 - plant) + Math.min(0.035, step.reach * 0.18) * recover * (1 - recover))
        return true
    },
    walking: {speed: pace.speed, stride: 1.04, lift: 0.067},
    sprinting: {speed: pace.sprintSpeed, stride: 1.44, lift: 0.18},
}

/** 相位对应本体形步态轨道，偏移与足底前后缘均使用末端关节局部坐标并同源于 V2 标志点。 */
const FOOT_CONTACT: readonly [number, number, number] = [0, -LANDMARKS.ankle * MODEL_BASE_HEIGHT, 0]
const FOOT_SOLE: readonly [number, number] = [LANDMARKS.heelBack * MODEL_BASE_HEIGHT, LANDMARKS.toeForward * MODEL_BASE_HEIGHT]
export const SUPPORT_CHAINS = [
    {joints: ['rightLegHip', 'rightLegKnee', 'rightFoot'], contact: FOOT_CONTACT, walk: 0.26, run: 0.13, stance: 0.52, sprintStance: 0.26, bend: 1, holdDistance: 0.12, replant: true, sole: FOOT_SOLE},
    {joints: ['leftLegHip', 'leftLegKnee', 'leftFoot'], contact: FOOT_CONTACT, walk: 0.76, run: 0.63, stance: 0.52, sprintStance: 0.26, bend: 1, holdDistance: 0.12, replant: true, sole: FOOT_SOLE},
] as const satisfies readonly SupportDefinition[]
