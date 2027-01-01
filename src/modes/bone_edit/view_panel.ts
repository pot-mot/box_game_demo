import type {SkeletonEntitiesContext} from '../../entity/skeleton/world.ts'
import {mountVue} from '../../ui/mount.ts'
import BoneViewPanelView from './BoneViewPanel.vue'

/** 骨骼编辑器左侧常驻面板：节点编辑开关 + 三层显示控制 */
export interface BoneViewPanel {
    readonly destroy: () => void
}

export const setupBoneViewPanel = (world: SkeletonEntitiesContext): BoneViewPanel => {
    const handle = mountVue(BoneViewPanelView, {world})

    return {
        destroy: () => { handle.unmount() },
    }
}
