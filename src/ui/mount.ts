import {createApp, type Component} from 'vue'

export interface VueMountHandle {
    /** 卸载组件并清理自建宿主节点（幂等，可重复调用） */
    readonly unmount: () => void
    /** 实际挂载容器 */
    readonly host: HTMLElement
}

/**
 * 将 Vue 组件挂载到指定容器，或自动创建 `display:contents` 宿主挂载到 `document.body`。
 * - 传入 `container` 时，`unmount` 仅卸载 Vue 实例，不移除外部容器；
 * - 未传 `container` 时，`unmount` 同时移除自建宿主节点。
 */
export const mountVue = <P extends Record<string, unknown>>(
    component: Component,
    props?: P,
    container?: HTMLElement,
): VueMountHandle => {
    const ownedHost = container === undefined
    const host = container ?? document.createElement('div')
    if (ownedHost) {
        host.style.display = 'contents'
        document.body.appendChild(host)
    }

    const app = createApp(component, props)
    app.mount(host)

    let unmounted = false
    const unmount = (): void => {
        if (unmounted) return
        unmounted = true
        app.unmount()
        if (ownedHost) host.remove()
    }

    return {unmount, host}
}
