import {ref} from 'vue'
import type {PanelContext} from '../../box/base/ui/index.ts'
import type {CharacterEntitySystem} from '../physics/world.ts'
import {mountVue, type VueMountHandle} from '../../../ui/mount.ts'
import CharacterPanel from './CharacterPanel.vue'

export const createCharacterPanel = (ctx: Omit<CharacterEntitySystem, 'panel'>): PanelContext => {
    const liveTick = ref(0)
    let handle: VueMountHandle | undefined

    return {
        render: (container: HTMLElement) => {
            if (ctx.getSelectedId() === undefined) return
            handle?.unmount()
            liveTick.value += 1
            handle = mountVue(CharacterPanel, {ctx, liveTick}, container)
        },
        destroy: () => {
            handle?.unmount()
            handle = undefined
        },
        update: () => {
            liveTick.value += 1
        },
    }
}
