import {defineComponent, h, onBeforeUnmount, ref, render, Teleport, type Component} from 'vue'

export interface VueMountHandle {
    /** 幂等卸载面板及自建宿主，外部传入的容器由调用方管理。 */
    readonly unmount: () => void
    readonly host: HTMLElement
}

interface Panel extends VueMountHandle {
    readonly owned: boolean
    readonly component: Component
    readonly props?: Record<string, unknown>
}

const panels = new Map<number, Panel>()
const keys = ref<number[]>([])
let nextKey = 0
let attached = false

/** 整个应用只有一个面板出口，业务对象和组件定义不进入深层响应式代理。 */
export const PanelOutlet = defineComponent({
    name: 'PanelOutlet',
    setup: () => {
        attached = true
        onBeforeUnmount(() => {
            clearPanels()
            attached = false
        })
        return () => keys.value.map(key => {
            const panel = panels.get(key)!
            return h(Teleport, {key, to: panel.host}, [h(panel.component, panel.props)])
        })
    },
})

export const clearPanels = (): void => {
    for (const panel of panels.values()) {
        if (panel.owned) panel.host.remove()
    }
    panels.clear()
    keys.value = []
}

/** 应用内面板经同一棵组件树传送到目标容器，需要读取子节点时等待 nextTick。 */
export const mountVue = <P extends Record<string, unknown>>(
    component: Component,
    props?: P,
    container?: HTMLElement,
): VueMountHandle => {
    const host = container ?? document.createElement('div')
    if (!container) {
        host.style.display = 'contents'
        document.body.appendChild(host)
    }

    // 独立使用面板时没有应用出口，直接渲染虚拟节点，不另建 Vue 应用。
    if (!attached) {
        render(h(component, props), host)
        let mounted = true
        return {
            host,
            unmount: () => {
                if (!mounted) return
                mounted = false
                render(null, host)
                if (!container) host.remove()
            },
        }
    }

    const key = nextKey++
    const unmount = (): void => {
        if (!panels.delete(key)) return
        keys.value = Array.from(panels.keys())
        if (!container) host.remove()
    }
    panels.set(key, {host, owned: !container, component, props, unmount})
    keys.value.push(key)
    return {host, unmount}
}
