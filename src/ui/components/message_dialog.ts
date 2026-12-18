import type {LocalKeyParam} from '../../i18n/index.ts'
import {translate} from '../../i18n/index.ts'
import type {SkippedEntity} from '../../save_load/validation.ts'
import {mountVue} from '../mount.ts'
import MessageDialog from './MessageDialog.vue'

export interface MessageDialogOptions {
    /** 标题文案键 */
    readonly titleKey: LocalKeyParam
    /** 正文（已本地化的纯文本，可为空串省略） */
    readonly message?: string
    /** 明细行（已本地化的纯文本，逐行展示于可滚动列表） */
    readonly details?: readonly string[]
    /** 关闭按钮文案键，默认 `common.close` */
    readonly closeKey?: LocalKeyParam
}

/**
 * 弹出阻塞式提示对话框（遮罩 + 面板 + 关闭按钮）。
 * 关闭（按钮 / 右上角图标 / 点击遮罩）后 resolve，便于按顺序串接多个提示。
 */
export const showMessageDialog = (options: MessageDialogOptions): Promise<void> => {
    const closeKey: LocalKeyParam = options.closeKey ?? 'common.close'

    return new Promise<void>(resolve => {
        let settled = false
        const handle = mountVue(MessageDialog, {
            titleKey: options.titleKey,
            ...(options.message !== undefined ? {message: options.message} : {}),
            ...(options.details !== undefined ? {details: options.details} : {}),
            closeKey,
            onClose: () => {
                if (settled) return
                settled = true
                handle.unmount()
                resolve()
            },
        })
    })
}

/**
 * 就「被跳过的存档元素」弹出提示：仅当存在跳过项时显示，列出全部 `index + type`。
 * @param skipped 校验层收集的跳过明细（为空则不弹窗，直接 resolve）
 */
export const showSkippedEntitiesNotice = (skipped: readonly SkippedEntity[]): Promise<void> => {
    if (skipped.length === 0) return Promise.resolve()
    const unknownType = translate('save.skipped_unknown_type')
    const details = skipped.map(entry =>
        translate({key: 'save.skipped_entry', args: [entry.index, entry.type ?? unknownType]}),
    )
    return showMessageDialog({
        titleKey: 'save.skipped_title',
        message: translate({key: 'save.skipped_message', args: [skipped.length]}),
        details,
    })
}
