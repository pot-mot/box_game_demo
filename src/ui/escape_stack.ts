/**
 * 全局面板关闭栈（框架无关）。
 * 按 LIFO（后开先关）顺序派发：触发 `close_panel` 动作（默认 Escape，可在操作设置中改绑）时，
 * 仅关闭栈顶最晚打开的浮层，例如「背包 → 物品详情」会先关闭物品详情，再次按下再关闭背包。
 */
import {getInputRegistry} from '../input/registry.ts'

type EscapeHandler = () => void

const stack: EscapeHandler[] = []
let fallbackListening = false
let hookedRegistry: ReturnType<typeof getInputRegistry> | undefined

/** 触发栈顶关闭器（若有），返回是否消费了本次关闭。 */
export const closeTopEscape = (): boolean => {
    const top = stack[stack.length - 1]
    if (top === undefined) return false
    top()
    return true
}

const onFallbackKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
    if (!closeTopEscape()) return
    event.preventDefault()
}

const tryHookRegistry = (): boolean => {
    try {
        const registry = getInputRegistry()
        if (hookedRegistry === registry) return true
        registry.onActionDown('close_panel', closeTopEscape)
        hookedRegistry = registry
        if (fallbackListening && typeof window !== 'undefined') {
            window.removeEventListener('keydown', onFallbackKeyDown)
            fallbackListening = false
        }
        return true
    } catch {
        hookedRegistry = undefined
        return false
    }
}

const syncListener = (): void => {
    if (typeof window === 'undefined') return
    if (tryHookRegistry()) return
    if (stack.length > 0 && !fallbackListening) {
        window.addEventListener('keydown', onFallbackKeyDown)
        fallbackListening = true
    } else if (stack.length === 0 && fallbackListening) {
        window.removeEventListener('keydown', onFallbackKeyDown)
        fallbackListening = false
    }
}

/** 登记一个关闭回调到栈顶，返回幂等注销函数。 */
export const pushEscapeHandler = (onClose: EscapeHandler): (() => void) => {
    stack.push(onClose)
    syncListener()
    let active = true
    return () => {
        if (!active) return
        active = false
        const index = stack.lastIndexOf(onClose)
        if (index >= 0) stack.splice(index, 1)
        syncListener()
    }
}

/** 当前栈深度（供测试校验）。 */
export const getEscapeStackSize = (): number => stack.length
