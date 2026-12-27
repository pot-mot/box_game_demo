import {MELEE_ATTACK_SPEED} from '../../../../../../character/weapon/constants.ts'
import type {AuthoredAttackClip} from './types.ts'
import {SHORT_SWORD_CLIPS} from './short_sword.ts'
import {LONG_SWORD_CLIPS} from './long_sword.ts'
import {HEAVY_SWORD_CLIPS} from './heavy_sword.ts'
import {SPEAR_CLIPS} from './spear.ts'
import {DUAL_AXE_CLIPS} from './dual_axe.ts'
import {WAR_HAMMER_CLIPS} from './war_hammer.ts'
import {SHIELD_CLIPS} from './shields.ts'
import {RANGED_CLIPS} from './ranged.ts'
import {UNARMED_CLIPS} from './unarmed.ts'

const meleeClips: Readonly<Record<string, AuthoredAttackClip>> = {
    ...SHORT_SWORD_CLIPS,
    ...LONG_SWORD_CLIPS,
    ...HEAVY_SWORD_CLIPS,
    ...SPEAR_CLIPS,
    ...DUAL_AXE_CLIPS,
    ...WAR_HAMMER_CLIPS,
    ...SHIELD_CLIPS,
    ...UNARMED_CLIPS,
}

/** 作者数据保留原始秒数，组装时统一换算段长、关键帧和命中事件，支撑手烘焙也使用同一时间轴。 */
const retimeMelee = (clip: AuthoredAttackClip): AuthoredAttackClip => ({
    ...clip,
    duration: clip.duration / MELEE_ATTACK_SPEED,
    times: clip.times.map(time => time / MELEE_ATTACK_SPEED),
    events: clip.events?.map(event => ({...event, time: event.time / MELEE_ATTACK_SPEED})),
})

export const ATTACK_CLIPS: Readonly<Record<string, AuthoredAttackClip>> = {
    ...Object.fromEntries(Object.entries(meleeClips).map(([id, clip]) => [id, retimeMelee(clip)])),
    ...RANGED_CLIPS,
}
