import {ref} from 'vue'
import type {PanelContext} from '../../box/base/ui'
import type {JointCascadeSettings} from '../../../skeleton/skeleton.ts'
import {clearSelectedVisuals} from '../render/joint_groups.ts'
import type {SkeletonSelection, SkeletonEntity} from '../world.ts'
import {mountVue, type VueMountHandle} from '../../../ui/mount.ts'
import SkeletonPanel from './SkeletonPanel.vue'

/** 面板所需的实体上下文（由 world 装配，两阶段初始化） */
export interface SkeletonPanelContext {
    getFocus: () => SkeletonEntity | undefined
    getSelection: () => SkeletonSelection | undefined
    /** 级联编辑设置（开关 + 层数，面板修改、指针读取） */
    getCascadeSettings: () => JointCascadeSettings
    /** 是否允许编辑（禁用时属性输入与操作按钮置灰） */
    isEditingEnabled: () => boolean
    /** 领域编辑后刷新：FK + 写回场景图 + 部件缩放 */
    refresh: () => void
    /** 重开面板（选中变化后由 world 调用） */
    reopen: () => void
}

/** 骨骼实体属性面板（PanelContext 协议，焦点在 focusPanel 容器） */
export const createSkeletonPanel = (ctx: SkeletonPanelContext): PanelContext => {
    const refreshTick = ref(0)
    let handle: VueMountHandle | undefined

    return {
        render: (container: HTMLElement) => {
            handle?.unmount()
            refreshTick.value += 1
            handle = mountVue(SkeletonPanel, {ctx, refreshTick}, container)
        },
        destroy: () => {
            handle?.unmount()
            handle = undefined
            const entity = ctx.getFocus()
            if (entity !== undefined) {
                clearSelectedVisuals(entity.visuals)
            }
        },
        update: () => {
            refreshTick.value += 1
        },
    }
}
