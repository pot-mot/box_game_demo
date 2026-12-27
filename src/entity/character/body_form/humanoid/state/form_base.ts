import type {BodyFormBase} from '../../common/base.ts'
import type {BaseClipState} from '../../../../../character/state_machine/types.ts'
import {ZERO_PROFILE} from '../../../../../character/combat/defense.ts'
import {DEFAULT_CHARACTER_MAX_HEALTH, DEFAULT_POISE_MAX} from '../../../../../character/combat/constants.ts'
import {FAST_FLIGHT_FREQUENCY_SCALE, SWIM_KICK_CLIP_DURATION, BLOCKING_POSE_PERIOD, GUARD_BROKEN_POSE_DURATION} from '../../../appearance/constants.ts'
import {FLINCH_DURATION} from '../../../../../character/combat/attack_phases.ts'
import {DEFAULT_GET_UP_DURATION, DEFAULT_KNOCKDOWN_DURATION} from '../../../../../character/combat/constants.ts'
import {ROLL_DURATION} from '../../../../../character/combat/roll_skill.ts'
import {DRINK_DURATION} from '../../../../../character/state_machine/constants.ts'
import {INTERACTION_DURATION} from '../../../../../character/interaction/types.ts'
import {SWIM_BOOST_MULTIPLIER, LADDER_DISMOUNT_DURATION, LADDER_MOUNT_DURATION} from '../../../../../character/state_machine/constants.ts'
import {WALK_CYCLE_FREQ, SWIM_CYCLE_FREQ, JUMP_EXTEND_END, FALL_END} from './constants.ts'

/** 人形基础尺寸（scale=1）：人形是几何真源，其余体形各自声明自己的尺寸 */
export const HUMANOID_SIZE = {width: 0.25, height: 1, depth: 0.1625} as const
/** 人形眼高（脚底起算，scale=1） */
export const HUMANOID_EYE_HEIGHT = 0.4

/** 人形基础状态时长（状态系统 / 动画系统共用） */
export const HUMANOID_CLIP_STATE_META: Readonly<Record<BaseClipState, {duration: number; loop: boolean}>> = {
    idle: {duration: (Math.PI * 2) / 1.8, loop: true},
    walking: {duration: (Math.PI * 2) / WALK_CYCLE_FREQ, loop: true},
    sprinting: {duration: (Math.PI * 2) / (WALK_CYCLE_FREQ * 1.4), loop: true},
    jumping: {duration: JUMP_EXTEND_END, loop: false},
    falling: {duration: 1, loop: true},
    flying: {duration: (Math.PI * 2) / 1.4, loop: true},
    fast_flying: {duration: (Math.PI * 2) / 1.4 / FAST_FLIGHT_FREQUENCY_SCALE, loop: true},
    swimming: {duration: (Math.PI * 2) / SWIM_CYCLE_FREQ, loop: true},
    fast_swimming: {duration: (Math.PI * 2) / SWIM_CYCLE_FREQ, loop: true},
    ascending: {duration: (Math.PI * 2) / SWIM_CYCLE_FREQ, loop: true},
    fast_ascending: {duration: (Math.PI * 2) / SWIM_CYCLE_FREQ / SWIM_BOOST_MULTIPLIER, loop: true},
    descending: {duration: (Math.PI * 2) / SWIM_CYCLE_FREQ, loop: true},
    fast_descending: {duration: (Math.PI * 2) / SWIM_CYCLE_FREQ / SWIM_BOOST_MULTIPLIER, loop: true},
    swim_jumping: {duration: SWIM_KICK_CLIP_DURATION, loop: false},
    floating: {duration: (Math.PI * 2) / 1.6, loop: true},
    ladder_mount: {duration: LADDER_MOUNT_DURATION, loop: false},
    ladder_climb: {duration: 1.0, loop: true},
    ladder_dismount: {duration: LADDER_DISMOUNT_DURATION, loop: false},
    dying: {duration: FALL_END, loop: false},
    rolling: {duration: ROLL_DURATION, loop: false},
    flinching: {duration: FLINCH_DURATION, loop: false},
    interacting: {duration: INTERACTION_DURATION, loop: false},
    drinking: {duration: DRINK_DURATION, loop: false},
    knockdown: {duration: DEFAULT_KNOCKDOWN_DURATION, loop: false},
    getting_up: {duration: DEFAULT_GET_UP_DURATION, loop: false},
    blocking: {duration: BLOCKING_POSE_PERIOD, loop: true},
    guard_broken: {duration: GUARD_BROKEN_POSE_DURATION, loop: false},
}

/** 人形基础定义：基础属性、尺寸、动画时长；最终数值由 `resolveBodyFormBase` 计算 */
export const HUMANOID_BASE: BodyFormBase = {
    size: HUMANOID_SIZE,
    centerOffsetY: HUMANOID_SIZE.height / 2,
    eyeHeight: HUMANOID_EYE_HEIGHT,
    baseHealth: DEFAULT_CHARACTER_MAX_HEALTH,
    baseDefense: ZERO_PROFILE,
    baseAttack: ZERO_PROFILE,
    baseMoveSpeedMultiplier: 1,
    basePoise: DEFAULT_POISE_MAX,
    animation: HUMANOID_CLIP_STATE_META,
}
