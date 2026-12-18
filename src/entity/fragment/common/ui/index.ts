import type {PanelContext} from '../../../box/base/ui'
import type {FragmentEntityContext, Fragment} from '../types'
import {mountVue, type VueMountHandle} from '../../../../ui/mount.ts'
import FragmentPanel from './FragmentPanel.vue'

export const formatRowText = (f: Fragment): string =>
    `${f.label}  (${f.mesh.position.x.toFixed(1)}, ${f.mesh.position.y.toFixed(1)}, ${f.mesh.position.z.toFixed(1)})  m:${f.config.mass.toFixed(2)}  ttl:${f.config.lifetime.toFixed(1)}`

export const createFragmentPanel = (ctx: Omit<FragmentEntityContext, 'panel'>): PanelContext => {
    let handle: VueMountHandle | undefined

    return {
        render: (container: HTMLElement) => {
            if (ctx.getSelected() === undefined) return
            handle?.unmount()
            handle = mountVue(FragmentPanel, {ctx}, container)
        },
        destroy: () => {
            handle?.unmount()
            handle = undefined
        },
    }
}
