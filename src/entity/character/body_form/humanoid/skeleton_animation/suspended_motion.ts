import type {ProgressAnimationLayer} from '../../common/skeleton_animation/progress_composition.ts'
import {SUSPENSION as motion} from '../state/constants.ts'
import {CHARACTER_JOINT_REST_POSITIONS, WALK_LEG_JOINTS} from './clips/rest_pose.ts'
import {ATTACK_CLIPS} from './attack_clips/index.ts'

const pulse = (t: number) => t > 0 && t < 1 ? Math.sin(Math.PI * t) ** 2 : 0

export const suspensionStyle = (weapon: string | undefined): keyof typeof motion.force => {
    switch (weapon) {
        case 'longbow':
        case 'crossbow':
        case 'shotgun':
        case 'staff':
        case 'magic_wand':
            return 'aim'
        case 'war_hammer':
        case 'heavy_sword':
            return 'heavy'
        case 'spear':
        case 'shield_small':
        case 'shield_medium':
        case 'shield_large':
            return 'thrust'
        default:
            return 'swing'
    }
}

// 组合图只采样归一化进度。攻击段的接触点和蓄势方向在建图时从作者数据读取一次。
export const suspensionLayer = (
    water: boolean, id?: string, style: keyof typeof motion.force = 'swing',
): ProgressAnimationLayer => {
    const clip = id === undefined ? undefined : ATTACK_CLIPS[id]
    let contact = 1
    let direction = 1
    if (clip) {
        const impact = clip.events?.find(event => event.name === 'hitbox_on')
        if (!impact) throw new Error(`悬空攻击缺少命中事件：${id}`)
        contact = impact.time / clip.duration
        const preload = clip.times.findIndex(t => t >= impact.time * motion.preload)
        direction = clip.joints.spine[preload][1] > 0 ? -1 : 1
    }
    const force = clip ? motion.force[style] : 0
    const {water: swim, flight, spine} = motion
    const drive = style === 'thrust' ? spine.thrust : spine.swing
    return {
        from: 0, to: 1, mode: 'additive',
        weight: water || !clip ? 1 : params => Number(params.airborne),
        source: {
            id: water ? 'humanoid:tread' : 'humanoid:hover',
            joints: [...WALK_LEG_JOINTS, 'pelvis', 'spine', 'chest'],
            sample: (p, params) => {
                const mirror = Number(params.mirror)
                const side = mirror * direction
                const phase = Number(params.suspensionProgress) * Math.PI * 2
                const wind = pulse(p / contact) * force
                const follow = pulse((p - contact + motion.followLead) / motion.followSpan) * force
                const twist = side * (motion.windTwist * wind - motion.followTwist * follow)
                const split = water
                    ? swim.kick * Math.sin(phase) * mirror + side * (swim.windSplit * wind - swim.followSplit * follow)
                    : mirror * (flight.split + flight.sway * Math.sin(phase)) * (clip ? 1 - pulse(p) : 1)
                const leg = water ? swim : flight
                const hip = leg.hip - leg.windHip * wind + leg.followHip * follow
                const knee = leg.knee + leg.windKnee * wind - (water ? swim.followKnee * follow : 0)
                const delay = water ? swim.fold * Math.sin(phase - motion.kneeLag) * mirror : -flight.fold * split
                const spread = motion.spread + motion.windSpread * wind
                const lift = water && style !== 'aim' ? swim.lift * Math.sin(phase * 2) : 0
                return {
                    rightLegHip: [hip - split, twist, -spread],
                    leftLegHip: [hip + split, twist, spread],
                    rightLegKnee: [knee + delay, 0, 0],
                    leftLegKnee: [knee - delay, 0, 0],
                    pelvis: {
                        rotation: [0, 0, 0],
                        position: [0, CHARACTER_JOINT_REST_POSITIONS.pelvis[1] + lift + spine.lift * follow, drive.reach * (follow - wind)],
                    },
                    spine: {
                        rotation: [(-spine.windPitch * wind + drive.pitch * follow) * 0.5, -twist * drive.counter * 0.5, side * spine.roll * wind * 0.5],
                        position: CHARACTER_JOINT_REST_POSITIONS.spine,
                    },
                    chest: {
                        rotation: [(-spine.windPitch * wind + drive.pitch * follow) * 0.5, -twist * drive.counter * 0.5, side * spine.roll * wind * 0.5],
                        position: CHARACTER_JOINT_REST_POSITIONS.chest,
                    },
                }
            },
        },
    }
}
