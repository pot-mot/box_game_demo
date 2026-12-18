import {shallowRef} from 'vue'
import type {EntityInfoSource, EntityPanelInfo} from '../entity/box/base/types/entity_info.ts'
import type {EntityType} from '../entity/constants.ts'
import {focusPanel} from './entity_control_panel.ts'
import {getInputRegistry} from '../input/registry.ts'
import {mountVue} from './mount.ts'
import ElementListPanel, {type ElementRowSnapshot} from './ElementListPanel.vue'

export interface ElementListPanelOptions {
    /** 面板顶部位置（px；编辑模式为显示控制小面板让出空间） */
    readonly top?: number
}

const snapshotsEqual = (a: readonly ElementRowSnapshot[], b: readonly ElementRowSnapshot[]): boolean => {
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) {
        const x = a[i]!
        const y = b[i]!
        if (
            x.key !== y.key ||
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

    const rows = shallowRef<readonly ElementRowSnapshot[]>([])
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

    mountVue(ElementListPanel, {
        top: options.top ?? 120,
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

    return () => {
        const next: ElementRowSnapshot[] = []
        for (const source of sources) {
            const selId = source.getSelectedId()
            const list: readonly EntityPanelInfo[] = source.panelInfo
            for (const entry of list) {
                next.push({
                    key: `${entry.type}-${entry.id}`,
                    id: entry.id,
                    type: entry.type,
                    badgeLabel: entry.badgeLabel,
                    badgeColor: entry.badgeColor,
                    rowText: entry.rowTextOf !== undefined ? entry.rowTextOf() : entry.rowText,
                    selected: entry.id === selId,
                })
            }
        }
        if (!snapshotsEqual(rows.value, next)) {
            rows.value = next
        }
    }
}
