import {ref, type Ref} from 'vue'
import type {OwnershipStore} from '../types/ownership_store.ts'
import type {EntityInfoSource, EntityPanelInfo} from '../entity/common/types/entity_info.ts'
import type {EntityType} from '../entity/constants.ts'
import {focusPanel} from './entity_control_panel.ts'
import {getInputRegistry} from '../input/registry.ts'
import {mountVue} from './mount.ts'
import type {ElementRowSnapshot} from './ElementListPanel.vue'
import type {DebugViewSource} from './DebugViewPanel.vue'
import EntitySidebar from './EntitySidebar.vue'

export interface ElementListPanelOptions {
    /** 左上方是否需要为工具栏留位。 */
    readonly belowToolbar?: boolean
    readonly debug?: DebugViewSource
    readonly ownership?: OwnershipStore
    readonly dioramaIdToEntityId?: (dioramaId: string) => number | undefined
}

const snapshotsEqual = (a: readonly ElementRowSnapshot[], b: readonly ElementRowSnapshot[]): boolean => {
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) {
        const x = a[i]!
        const y = b[i]!
        if (
            x.key !== y.key ||
            x.parentId !== y.parentId ||
            x.ownerNodeId !== y.ownerNodeId ||
            x.badgeLabel !== y.badgeLabel ||
            x.badgeColor !== y.badgeColor ||
            x.rowText !== y.rowText ||
            x.selected !== y.selected
        ) {
            return false
        }
    }
    return true
}

/** 编辑与展示共用列表快照，从系统选择状态同步高亮。 */
export const refreshElementRows = (
    rows: Ref<readonly ElementRowSnapshot[]>,
    sources: readonly Pick<EntityInfoSource, 'getSelectedId' | 'panelInfo'>[],
    options: Pick<ElementListPanelOptions, 'ownership' | 'dioramaIdToEntityId'> = {},
): void => {
    const next: ElementRowSnapshot[] = []
    for (const source of sources) {
        const selId = source.getSelectedId()
        const list: readonly EntityPanelInfo[] = source.panelInfo
        for (const entry of list) {
            const owner = options.ownership?.get({type: entry.type, runtimeId: entry.id})
            const rawParentId = owner && options.dioramaIdToEntityId?.(owner.dioramaId)
            const parentId = entry.type === 'diorama' && rawParentId === entry.id ? undefined : rawParentId
            next.push({
                parentId,
                ownerNodeId: parentId === undefined ? undefined : owner?.nodeId,
                key: `${entry.type}-${entry.id}`,
                id: entry.id,
                type: entry.type,
                badgeLabel: entry.badgeLabel,
                badgeColor: entry.badgeColor,
                rowText: entry.rowTextOf?.() ?? entry.rowText,
                selected: entry.id === selId,
            })
        }
    }
    if (!snapshotsEqual(rows.value, next)) rows.value = next
}

export const setupElementListPanel = (
    sources: EntityInfoSource[],
    options: ElementListPanelOptions = {},
): (() => void) => {
    const sourcesByType = new Map(sources.map(s => [s.type, s]))

    for (const source of sources) {
        source.events.on('delete', (_id: number, wasSelected: boolean) => {
            if (wasSelected) focusPanel(undefined)
        })
    }

    const rows = ref<readonly ElementRowSnapshot[]>([])
    let hoveredId: number | undefined
    let hoveredType: EntityType | undefined

    const tryDeleteHovered = (): void => {
        if (hoveredId !== undefined && hoveredType !== undefined) {
            const source = sourcesByType.get(hoveredType)
            if (source !== undefined) {
                source.remove(hoveredId)
                hoveredId = undefined
                hoveredType = undefined
            }
        }
    }

    /** Delete：优先删除当前选中的元素；无选中时回退到指针悬停的列表项 */
    const tryDeleteSelected = (): void => {
        for (const source of sources) {
            const selectedId = source.getSelectedId()
            if (selectedId !== undefined) {
                source.remove(selectedId)
                return
            }
        }
        tryDeleteHovered()
    }

    const input = getInputRegistry()
    input.onActionDown('delete_entity', tryDeleteSelected)

    mountVue(EntitySidebar, {
        belowToolbar: options.belowToolbar,
        debug: options.debug,
        rows,
        onSelect: (type: EntityType, id: number) => {
            const source = sourcesByType.get(type)
            if (source === undefined) return
            sources.forEach(s => s.select(undefined))
            source.select(id)
            focusPanel(source.panel)
        },
        onDelete: (type: EntityType, id: number) => {
            sourcesByType.get(type)?.remove(id)
        },
        onHover: (type: EntityType | undefined, id: number | undefined) => {
            hoveredType = type
            hoveredId = id
        },
    })

    return () => refreshElementRows(rows, sources, options)
}
