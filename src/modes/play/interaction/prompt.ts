import {ref} from 'vue'
import type {InteractionTarget} from '../../../character/interaction/types.ts'
import {getInputRegistry} from '../../../input/registry.ts'
import {keyComboToDisplay} from '../../../input/display.ts'
import {getLocale, translate} from '../../../i18n/index.ts'
import {mountVue} from '../../../ui/mount.ts'
import InteractionPromptView from './InteractionPrompt.vue'

/** 目标位置每帧变化，只有列表、选中项、键位或语言改变时更新界面。 */
export const createInteractionPrompt = (onTap: (key: string) => void) => {
    const rows = ref<readonly {key: string; text: string}[]>([])
    const active = ref<string>()
    const hint = ref('')
    const actionKey = ref('')
    const handle = mountVue(InteractionPromptView, {rows, active, hint, actionKey, onTap})
    const input = getInputRegistry()
    let bindings = input.getBindings()
    let locale = getLocale()
    const update = (targets: readonly InteractionTarget[], selected: InteractionTarget | undefined): void => {
        if (!selected) {
            if (rows.value.length) rows.value = []
            return
        }
        if (bindings === input.getBindings() && locale === getLocale() && active.value === selected.key && rows.value.length === targets.length &&
            targets.every((t, i) => t.key === rows.value[i].key && t.prompt === rows.value[i].text)) return
        bindings = input.getBindings()
        locale = getLocale()
        const label = (action: 'interact' | 'interaction_prev' | 'interaction_next') =>
            bindings[action].map(keyComboToDisplay).join(' / ')
        rows.value = targets.map(t => ({key: t.key, text: t.prompt}))
        active.value = selected.key
        hint.value = targets.length > 1
            ? translate({key: 'play.prompt.switch', args: [label('interaction_prev'), label('interaction_next')]})
            : ''
        actionKey.value = label('interact')
    }
    return {update, dispose: handle.unmount}
}
