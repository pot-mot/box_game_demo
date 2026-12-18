import {ref} from 'vue'
import type {InteractionTarget} from '../../../character/interaction/types.ts'
import {translate} from '../../../i18n/index.ts'
import {mountVue} from '../../../ui/mount.ts'
import InteractionPromptView from './InteractionPrompt.vue'

/** 屏幕中下方交互提示条（响应式 + 脏检查刷新） */
export interface InteractionPrompt {
    update: (target: InteractionTarget | undefined) => void
    dispose: () => void
}

export const createInteractionPrompt = (): InteractionPrompt => {
    const text = ref<string | undefined>(undefined)
    const handle = mountVue(InteractionPromptView, {text})

    const update = (target: InteractionTarget | undefined): void => {
        if (target === undefined) {
            if (text.value !== undefined) text.value = undefined
            return
        }
        const next = translate({key: 'play.prompt.interact', args: [target.prompt]})
        if (next !== text.value) text.value = next
    }

    const dispose = (): void => {
        handle.unmount()
    }

    return {update, dispose}
}
