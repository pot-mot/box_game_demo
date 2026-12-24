import {describe, it, expect, beforeEach, vi} from 'vitest'
import {mountVue} from '../mount.ts'
import NumberField from './NumberField.vue'
import ActionRow from './ActionRow.vue'
import InlineNotice from './InlineNotice.vue'
import {setLocale} from '../../i18n/index.ts'

describe('共享面板基础组件', () => {
    beforeEach(() => {
        document.body.innerHTML = ''
        setLocale('zh-cn')
    })

    it('NumberField 渲染为行内 label.dc-label，并支持默认值、size 变体与 disabled 透传', () => {
        const handleSm = mountVue(NumberField, {
            labelKey: 'panel.x',
            modelValue: '1.5',
            size: 'sm',
            disabled: true,
        })
        const root = handleSm.host.firstElementChild
        expect(root?.tagName).toBe('LABEL')
        expect(root?.classList.contains('dc-label')).toBe(true)

        const inputSm = root?.querySelector('input')
        expect(inputSm?.type).toBe('number')
        expect(inputSm?.classList.contains('dc-input')).toBe(true)
        expect(inputSm?.classList.contains('number-field__input--sm')).toBe(true)
        expect(inputSm?.step).toBe('0.01')
        expect(inputSm?.disabled).toBe(true)
        expect(inputSm?.value).toBe('1.5')
        handleSm.unmount()

        const handleMd = mountVue(NumberField, {
            labelKey: 'panel.x',
            modelValue: '2',
            size: 'md',
        })
        const inputMd = handleMd.host.querySelector('input')
        expect(inputMd?.classList.contains('number-field__input--md')).toBe(true)
        handleMd.unmount()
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

    it('ActionRow 渲染 dc-row dc-actions 与等宽按钮类，支持隐藏应用按钮', () => {
        const onApply = vi.fn()
        const onDelete = vi.fn()
        const full = mountVue(ActionRow, {onApply, onDelete})
        const row = full.host.firstElementChild
        expect(row?.classList.contains('dc-row')).toBe(true)
        expect(row?.classList.contains('dc-actions')).toBe(true)
        const btns = row?.querySelectorAll('button') ?? []
        expect(btns.length).toBe(2)
        expect(btns[0]?.classList.contains('dc-actions__btn')).toBe(true)
        expect(btns[1]?.classList.contains('dc-actions__btn')).toBe(true)
        full.unmount()

        const deleteOnly = mountVue(ActionRow, {showApply: false, onDelete})
        const onlyBtns = deleteOnly.host.querySelectorAll('button')
        expect(onlyBtns.length).toBe(1)
        expect(onlyBtns[0]?.classList.contains('dc-btn--danger')).toBe(true)
        expect(onlyBtns[0]?.classList.contains('dc-actions__btn')).toBe(true)
        deleteOnly.unmount()
    })

    it('InlineNotice 默认渲染 info/status，支持 tone、role 与 text 属性', () => {
        const defaultNotice = mountVue(InlineNotice, {text: '提示文案'})
        const p = defaultNotice.host.firstElementChild
        expect(p?.tagName).toBe('P')
        expect(p?.classList.contains('dc-notice')).toBe(true)
        expect(p?.classList.contains('dc-notice--info')).toBe(true)
        expect(p?.getAttribute('role')).toBe('status')
        expect(p?.textContent).toBe('提示文案')
        defaultNotice.unmount()

        const warnNotice = mountVue(InlineNotice, {tone: 'warning', text: '注意'})
        expect(warnNotice.host.firstElementChild?.classList.contains('dc-notice--warning')).toBe(true)
        warnNotice.unmount()

        const dangerNotice = mountVue(InlineNotice, {tone: 'danger', role: 'alert', text: '输入无效'})
        const el = dangerNotice.host.firstElementChild
        expect(el?.classList.contains('dc-notice--danger')).toBe(true)
        expect(el?.getAttribute('role')).toBe('alert')
        expect(el?.textContent).toBe('输入无效')
        dangerNotice.unmount()
    })
})
