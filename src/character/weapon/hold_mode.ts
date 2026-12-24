/**
 * 持握模式（角色当前如何握持武器 / 武器类可支持哪些握持方式）。
 *
 * 四态与武器类 / 持握逻辑对应：
 * - `one_handed` 单持：仅主手握持并攻击，副手可装备任意类别武器（握在左手）
 * - `two_handed` 双手共持：双手握同一把武器（攻击时由离线烘焙的支撑手双轨贴合主手武器）；副手武器挂背
 * - `dual_wield` 双持：左右手各握一把武器（需与主手同类近战，左手握副手武器）
 * - `sheathed` 收起武器：主副手武器全部挂背（不持握），出招回退天然空手，盾牌不参与格挡
 *
 * 攻击模组以 `holdMode` 字段复用这些语义；角色持久化的通用选择键是 `bodyState.attackModule`。
 * 武器通过 `attackModules` 声明可用模组，并以模组 id 为键提供攻击连段。
 */

import type {StringLocaleKey} from '../../i18n/index.ts'

export const HOLD_MODES = ['one_handed', 'two_handed', 'dual_wield', 'sheathed'] as const
export type HoldMode = typeof HOLD_MODES[number]

/** 持握模式本地化名键（面向玩家的面板 / 展示标签） */
export const HOLD_MODE_LABELS: Readonly<Record<HoldMode, StringLocaleKey>> = {
    one_handed: 'hold_mode.one_handed',
    two_handed: 'hold_mode.two_handed',
    dual_wield: 'hold_mode.dual_wield',
    sheathed: 'hold_mode.sheathed',
}

/** 运行时/存档校验：任意值是否可窄化为持握模式（旧存档安全回退用） */
export const isHoldMode = (value: unknown): value is HoldMode =>
    typeof value === 'string' && (HOLD_MODES as readonly string[]).includes(value)
