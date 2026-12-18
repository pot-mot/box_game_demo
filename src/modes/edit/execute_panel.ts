/**
 * 编辑模式——执行面板 UI
 * 提供：持续执行（Execute / Stop）、单步步进（Step）、N 步排队执行（Run）、重置（Reset）
 *
 * 语义约定（面板只负责交互状态，世界快照由 main.ts 持有）：
 * - Execute：开始步进；世界尚未步进过时把当前编辑状态记为还原基线（onToggle(true)）；
 * - Stop：仅停止世界步进，世界保持当前状态，**不触发还原**（onToggle(false)）；
 * - Reset：唯一的世界还原入口（onReset），停止步进并回到最近一次基线。
 * 面板自身置停时不再派发 onToggle(false)，由 onReset 订阅者统一处理执行态复位。
 */

import {ref} from 'vue'
import {mountVue} from '../../ui/mount.ts'
import ExecutePanelView from './ExecutePanel.vue'

type ToggleCallback = (entering: boolean) => void
type ResetCallback = () => void

export interface ExecutePanel {
    readonly update: () => void
    readonly isExecuting: () => boolean
    readonly pendingSteps: () => number
    onToggle: (cb: ToggleCallback) => void
    onReset: (cb: ResetCallback) => void
    enqueueSteps: (n: number) => void
    consumeStep: () => void
    forceStop: () => void
}

export const setupExecutePanel = (): ExecutePanel => {
    const executing = ref(false)
    const pending = ref(0)
    const toggleCallbacks: ToggleCallback[] = []
    const resetCallbacks: ResetCallback[] = []

    mountVue(ExecutePanelView, {
        executing,
        pending,
        onExecuteClick: () => {
            if (pending.value > 0) return
            executing.value = !executing.value
            for (const cb of toggleCallbacks) cb(executing.value)
        },
        onStepClick: () => {
            if (executing.value) return
            pending.value += 1
        },
        onRunStepsClick: (n: number) => {
            if (executing.value) return
            pending.value += n
        },
        onResetClick: () => {
            if (executing.value) executing.value = false
            pending.value = 0
            for (const cb of resetCallbacks) cb()
        },
    })

    return {
        /* Vue 响应式自动同步按钮态与文案，保留空操作 update 维持既有接口契约 */
        update: () => {},
        isExecuting: () => executing.value,
        pendingSteps: () => pending.value,
        onToggle: (cb: ToggleCallback) => { toggleCallbacks.push(cb) },
        onReset: (cb: ResetCallback) => { resetCallbacks.push(cb) },
        enqueueSteps: (n: number) => { pending.value += n },
        consumeStep: () => { if (pending.value > 0) pending.value-- },
        forceStop: () => {
            if (executing.value) {
                executing.value = false
                for (const cb of toggleCallbacks) cb(false)
            }
            pending.value = 0
        },
    }
}
