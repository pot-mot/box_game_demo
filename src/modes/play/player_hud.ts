/**
 * 玩家 HUD — 左上角常驻显示生命、韧性、体力、格挡与蓄力
 */
import {ref} from 'vue'
import {mountVue} from '../../ui/mount.ts'
import PlayerHudView from './PlayerHud.vue'

export interface PlayerHUDData {
    health: number
    maxHealth: number
    /** 当前韧性值 */
    poise: number
    /** 韧性上界 */
    poiseMax: number
    /** 当前体力值 */
    stamina: number
    /** 体力上限 */
    staminaMax: number
    /** 当前格挡槽值（仅持盾时有效） */
    guard: number
    /** 格挡槽上限（0 = 未持盾，隐藏格挡条） */
    guardMax: number
    /** 远程蓄力值（0~1） */
    charge: number
    /** 是否正在蓄力（显示蓄力条） */
    charging: boolean
}

export interface PlayerHUD {
    readonly consumableHost: HTMLElement
    update: (data: PlayerHUDData) => void
    setVisible: (visible: boolean) => void
    destroy: () => void
}

const hudDataEqual = (a: PlayerHUDData, b: PlayerHUDData): boolean =>
    a.health === b.health &&
    a.maxHealth === b.maxHealth &&
    a.poise === b.poise &&
    a.poiseMax === b.poiseMax &&
    a.stamina === b.stamina &&
    a.staminaMax === b.staminaMax &&
    a.guard === b.guard &&
    a.guardMax === b.guardMax &&
    a.charge === b.charge &&
    a.charging === b.charging

export const createPlayerHUD = (bottomRight = false): PlayerHUD => {
    const visible = ref(false)
    const data = ref<PlayerHUDData>({
        health: 0,
        maxHealth: 1,
        poise: 0,
        poiseMax: 1,
        stamina: 0,
        staminaMax: 1,
        guard: 0,
        guardMax: 0,
        charge: 0,
        charging: false,
    })

    const handle = mountVue(PlayerHudView, {visible, data, bottomRight})

    const update = (next: PlayerHUDData): void => {
        if (!hudDataEqual(data.value, next)) {
            data.value = {...next}
        }
    }

    const setVisible = (nextVisible: boolean): void => {
        visible.value = nextVisible
    }

    const destroy = (): void => {
        handle.unmount()
    }

    const consumableHost = handle.host.querySelector<HTMLElement>('#player-consumables')
    if (!consumableHost) {
        handle.unmount()
        throw new Error('玩家快捷栏挂载点缺失')
    }
    return {consumableHost, update, setVisible, destroy}
}
