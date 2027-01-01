import {describe, it, expect, beforeEach, vi} from 'vitest'
import {mountVue} from '../mount.ts'
import NumberField from './NumberField.vue'
import ActionRow from './ActionRow.vue'
import InlineNotice from './InlineNotice.vue'
import PanelCloseButton from './PanelCloseButton.vue'
import EntityPanelShell from './EntityPanelShell.vue'
import {getEscapeStackSize, pushEscapeHandler} from '../escape_stack.ts'
import {focusPanel, getCurrentPanel} from '../entity_control_panel.ts'
import {createInputRegistry} from '../../input/registry.ts'
import {setLocale} from '../../i18n/index.ts'

describe('共享面板基础组件', () => {
    beforeEach(() => {
        document.body.innerHTML = ''
        setLocale('zh-cn')
    })

    it('NumberField 透传禁用状态和当前值', () => {
        const handle = mountVue(NumberField, {
            labelKey: 'panel.x',
            modelValue: '1.5',
            disabled: true,
        })
        const input = handle.host.querySelector('input')
        expect(input?.disabled).toBe(true)
        expect(input?.value).toBe('1.5')
        handle.unmount()
    })

    it('NumberField change 时按 min / max 钳位并同步发出 update:modelValue 与 change', () => {
        const updates: string[] = []
        const onChange = vi.fn()
        const handle = mountVue(NumberField, {
            labelKey: 'panel.x',
            modelValue: '5',
            min: '0',
            max: '10',
            'onUpdate:modelValue': (val: string) => updates.push(val),
            onChange,
        })
        const input = handle.host.querySelector('input')!

        /* 小于最小值时钳位到 min */
        input.value = '-3'
        input.dispatchEvent(new Event('change'))
        expect(input.value).toBe('0')
        expect(updates).toEqual(['0'])
        expect(onChange).toHaveBeenCalledTimes(1)

        /* 大于最大值时钳位到 max */
        input.value = '25'
        input.dispatchEvent(new Event('change'))
        expect(input.value).toBe('10')
        expect(updates).toEqual(['0', '10'])
        expect(onChange).toHaveBeenCalledTimes(2)

        /* 区间内值不触发额外的 update:modelValue */
        input.value = '7'
        input.dispatchEvent(new Event('change'))
        expect(input.value).toBe('7')
        expect(updates).toEqual(['0', '10'])
        expect(onChange).toHaveBeenCalledTimes(3)

        handle.unmount()
    })

    it('隐藏应用按钮后仍可删除', () => {
        const onDelete = vi.fn()
        const handle = mountVue(ActionRow, {showApply: false, onDelete})
        const buttons = handle.host.querySelectorAll('button')
        expect(buttons).toHaveLength(1)
        buttons[0].click()
        expect(onDelete).toHaveBeenCalledOnce()
        handle.unmount()
    })

    it('通知默认声明状态，紧急消息可切换为警报', () => {
        const notice = mountVue(InlineNotice, {text: '提示文案'})
        expect(notice.host.querySelector('[role="status"]')?.textContent).toBe('提示文案')
        notice.unmount()
        const alert = mountVue(InlineNotice, {role: 'alert', text: '输入无效'})
        expect(alert.host.querySelector('[role="alert"]')?.textContent).toBe('输入无效')
        alert.unmount()
    })

    it('Escape 关闭栈按 LIFO 后开先关且注销幂等', () => {
        const order: string[] = []
        const offA = pushEscapeHandler(() => order.push('A'))
        const offB = pushEscapeHandler(() => order.push('B'))
        expect(getEscapeStackSize()).toBe(2)

        window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', cancelable: true}))
        expect(order).toEqual(['B'])

        offB()
        offB()
        expect(getEscapeStackSize()).toBe(1)

        window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', cancelable: true}))
        expect(order).toEqual(['B', 'A'])

        offA()
        expect(getEscapeStackSize()).toBe(0)
    })

    it('PanelCloseButton 与 EntityPanelShell 统一右上角关闭并支持 Escape', () => {
        createInputRegistry()
        const onClick = vi.fn()
        const btn = mountVue(PanelCloseButton, {onClick})
        const closeEl = btn.host.querySelector<HTMLButtonElement>('[data-action="close-panel"]')!
        expect(closeEl.querySelector('svg')).not.toBeNull()
        closeEl.click()
        expect(onClick).toHaveBeenCalledOnce()
        btn.unmount()

        let inner: ReturnType<typeof mountVue> | undefined
        const panel = {
            render: (container: HTMLElement) => {
                inner = mountVue(EntityPanelShell, {id: 'test-entity-panel', titleKey: 'panel.x'}, container)
            },
            destroy: () => {
                inner?.unmount()
                inner = undefined
            },
            update: () => {},
        }
        focusPanel(panel)
        expect(getCurrentPanel()).toBe(panel)
        document.querySelector<HTMLButtonElement>('#test-entity-panel [data-action="close-panel"]')!.click()
        expect(getCurrentPanel()).toBeUndefined()

        focusPanel(panel)
        window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', code: 'Escape', cancelable: true}))
        expect(getCurrentPanel()).toBeUndefined()
    })
})
