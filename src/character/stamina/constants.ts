import type {StaminaDrainState, StaminaEntryAction} from './types.ts'

/** 基础行动预算，显式配置仍按各自的绝对值结算。 */
export const DEFAULT_STAMINA_MAX = 100
export const DEFAULT_STAMINA_REGEN_DELAY = 0.8
export const DEFAULT_STAMINA_REGEN_PER_SEC = 20
export const DEFAULT_STAMINA_DRAIN_PER_SEC = {
    sprinting: 5, flying: 4, blocking: 0,
} as const satisfies Record<StaminaDrainState, number>
export const DEFAULT_STAMINA_ENTRY_COST = {
    attack: 5, roll: 10, jump: 5,
} as const satisfies Record<StaminaEntryAction, number>
export const BLOCK_HIT_COST = 10
export const BLOCK_REGEN_MULTIPLIER = 0.5

/** 持续状态重新进入所需的最低体力比例（相对上限）：耗尽退出后需恢复到此比例才可再次进入，避免按住按键反复进出 */
export const STAMINA_SUSTAINED_ENTRY_MIN_RATIO = 0.1

/** 加速飞行按装备修正后的普通飞行费率结算。 */
export const FAST_FLIGHT_DRAIN_MULTIPLIER = 2
