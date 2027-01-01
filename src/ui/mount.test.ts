import {describe, it, expect, beforeEach, afterEach} from 'vitest'
import {defineComponent, h, inject, nextTick, onUnmounted, provide, render} from 'vue'
import {clearPanels, mountVue, PanelOutlet} from './mount.ts'
import {useI18n} from '../i18n/vue.ts'
import Icon from './icons/Icon.vue'
import {getLocale, setLocale} from '../i18n/index.ts'

describe('UI 挂载与响应式底座', () => {
    const initialLocale = getLocale()

    beforeEach(() => {
        document.body.innerHTML = ''
        localStorage.clear()
        setLocale('zh-cn')
    })

    afterEach(() => {
        setLocale(initialLocale)
    })

    it('传送面板继承应用上下文，离开模式时统一卸载且保留外部容器', async () => {
        const root = document.createElement('div')
        const target = document.createElement('div')
        document.body.append(root, target)
        const provider = defineComponent({
            setup: () => {
                provide('session', 'active')
                return () => h(PanelOutlet)
            },
        })
        let disposed = 0
        const child = defineComponent({
            setup: () => {
                const session = inject<string>('session')
                onUnmounted(() => { disposed++ })
                return () => h('span', session)
            },
        })
        render(h(provider), root)
        try {
            const first = mountVue(child)
            mountVue(child, undefined, target)
            await nextTick()
            expect(first.host.textContent).toBe('active')
            expect(target.textContent).toBe('active')
            clearPanels()
            await nextTick()
            first.unmount()
            expect(disposed).toBe(2)
            expect(first.host.isConnected).toBe(false)
            expect(target.isConnected).toBe(true)
            expect(target.textContent).toBe('')
        } finally {
            render(null, root)
            root.remove()
            target.remove()
        }
    })

    it('mountVue 支持自建宿主挂载与幂等卸载', () => {
        const Dummy = defineComponent({
            props: {label: {type: String, required: true}},
            setup(props) {
                return () => h('span', {id: 'dummy-node'}, props.label)
            },
        })

        const handle = mountVue(Dummy, {label: 'hello'})
        expect(document.querySelector('#dummy-node')?.textContent).toBe('hello')

        handle.unmount()
        expect(document.querySelector('#dummy-node')).toBeNull()
        expect(document.body.contains(handle.host)).toBe(false)

        /* 重复调用 unmount 不抛错 */
        expect(() => handle.unmount()).not.toThrow()
    })

    it('mountVue 挂载到外部容器时，卸载不移除外部容器', () => {
        const container = document.createElement('div')
        container.id = 'ext-host'
        document.body.appendChild(container)

        const Dummy = defineComponent({
            setup() {
                return () => h('p', 'inside')
            },
        })

        const handle = mountVue(Dummy, undefined, container)
        expect(container.textContent).toBe('inside')

        handle.unmount()
        expect(document.querySelector('#ext-host')).toBe(container)
        expect(container.textContent).toBe('')
    })

    it('useI18n 切换语言时自动更新组件文案', async () => {
        const Label = defineComponent({
            setup() {
                const {t} = useI18n()
                return () => h('div', {id: 'i18n-label'}, t('common.confirm'))
            },
        })

        const handle = mountVue(Label)
        expect(document.querySelector('#i18n-label')?.textContent).toBe('确认')

        setLocale('en')
        await nextTick()
        expect(document.querySelector('#i18n-label')?.textContent).toBe('Confirm')

        handle.unmount()
    })

    it('Icon.vue 正确渲染 SVG sprite 引用与尺寸/无障碍属性', () => {
        const handle = mountVue(Icon, {name: 'settings', size: 'lg', title: '设置'})
        const svg = handle.host.querySelector('svg')
        expect(svg).not.toBeNull()
        expect(svg?.getAttribute('class')).toContain('dc-icon')
        expect(svg?.getAttribute('class')).toContain('dc-icon--lg')
        expect(svg?.getAttribute('role')).toBe('img')
        expect(svg?.getAttribute('aria-label')).toBe('设置')
        expect(svg?.querySelector('use')?.getAttribute('href')).toBe('#dc-icon-settings')
        handle.unmount()
    })
})
