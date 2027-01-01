import {onBeforeUnmount, watch, type Ref} from 'vue'
import {pushEscapeHandler} from '../escape_stack.ts'

/** 面板可见时登记至全局 Escape 关闭栈，隐藏或卸载时自动注销。 */
export const useEscapeClose = (
    active: Ref<boolean> | (() => boolean),
    onClose: () => void,
): void => {
    let unregister: (() => void) | undefined

    const clear = (): void => {
        unregister?.()
        unregister = undefined
    }

    watch(
        active,
        isActive => {
            if (isActive) {
                if (unregister === undefined) unregister = pushEscapeHandler(onClose)
            } else {
                clear()
            }
        },
        {immediate: true},
    )

    onBeforeUnmount(clear)
}
