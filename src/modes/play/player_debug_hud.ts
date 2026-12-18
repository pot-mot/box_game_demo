/**
 * 玩家调试 HUD — 默认隐藏，按键由输入动作 `toggle_debug_hud` 控制（默认 ~）。
 * 展示状态 / 装备 / 坐标 / 朝向 / 相机角度与技能计时等调试数据。
 */
import {ref, shallowRef} from 'vue'
import {mountVue} from '../../ui/mount.ts'
import PlayerDebugHudView from './PlayerDebugHud.vue'

/** 通用计时器行数据 */
export interface TimerRowData {
    label: string
    /** 0~1 进度条填充比例 */
    fillRatio: number
    fillColor: string
    text: string
    visible: boolean
}

/** 计时器单元格 — 技能行中动作/恢复/冷却三者之一 */
export interface TimerCellData {
    /** 0~1 进度条填充比例 */
    fillRatio: number
    fillColor: string
    text: string
}

/** 技能计时器行 — 单个技能槽的动作/恢复/冷却三个计时器同行展示 */
export interface SkillTimerRowData {
    label: string
    /** 动作时间计时（config.duration） */
    action: TimerCellData
    /** 恢复时间计时（config.recovery） */
    recovery: TimerCellData
    /** 冷却时间计时（config.cooldown，触发时开始） */
    cooldown: TimerCellData
}

export interface PlayerDebugHUDData {
    stateName: string
    stateTime: number
    timers: ReadonlyArray<TimerRowData>
    skillTimers: ReadonlyArray<SkillTimerRowData>
    /** 当前武器名（装备行显示） */
    weaponLabel: string
    /** 当前攻击模组中文名 */
    attackModuleLabel: string
    /** 玩家渲染插值坐标（身体中心） */
    positionX: number
    positionY: number
    positionZ: number
    /** 玩家朝向（度，0~360） */
    facingDeg: number
    /** 相机水平朝向（度，0~360） */
    cameraYawDeg: number
    /** 相机俯仰角（度，-90~90） */
    cameraPitchDeg: number
}

export interface PlayerDebugHUD {
    update: (data: PlayerDebugHUDData) => void
    setVisible: (visible: boolean) => void
    destroy: () => void
}

export const createPlayerDebugHUD = (): PlayerDebugHUD => {
    const visible = ref(false)
    const data = shallowRef<PlayerDebugHUDData | undefined>(undefined)
    let latest: PlayerDebugHUDData | undefined

    const handle = mountVue(PlayerDebugHudView, {visible, data})

    const update = (next: PlayerDebugHUDData): void => {
        latest = next
        if (!visible.value) return
        data.value = next
    }

    const setVisible = (nextVisible: boolean): void => {
        visible.value = nextVisible
        if (nextVisible && latest !== undefined) {
            data.value = latest
        }
    }

    const destroy = (): void => {
        handle.unmount()
    }

    return {update, setVisible, destroy}
}
