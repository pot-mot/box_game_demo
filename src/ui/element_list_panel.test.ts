import {describe, it, expect, beforeEach} from 'vitest'
import {nextTick} from 'vue'
import {setupElementListPanel} from './element_list_panel.ts'
import {createInputRegistry} from '../input/registry.ts'
import {createEmitter, type SourceEmitter} from '../entity/box/base/types/event_emitter.ts'
import type {EntityInfoSource} from '../entity/box/base/types/entity_info.ts'
import type {EntityType} from '../entity/constants.ts'

interface FakeSource {
    readonly source: EntityInfoSource
    readonly removed: number[]
}

/** 构造最小可用的实体来源（仅覆盖删除流程涉及的方法） */
const createFakeSource = (type: EntityType, selectedId?: number): FakeSource => {
    const events: SourceEmitter = createEmitter()
    let selected = selectedId
    const removed: number[] = []
    const source: EntityInfoSource = {
        type,
        events,
        panel: {render: () => {}, destroy: () => {}},
        panelInfo: [],
        getSelectedId: () => selected,
        select: (id) => { selected = id },
        remove: (id) => {
            removed.push(id)
            events.emit('delete', id, id === selected)
            if (id === selected) selected = undefined
        },
        getMeshes: () => [],
        getEntityList: () => [],
        spawnAt: () => {},
        syncPositions: () => {},
        setTransform: () => {},
    }
    return {source, removed}
}

const pressDelete = (): void => {
    window.dispatchEvent(new KeyboardEvent('keydown', {code: 'Delete'}))
    window.dispatchEvent(new KeyboardEvent('keyup', {code: 'Delete'}))
}

describe('元素列表面板：Delete 删除', () => {
    beforeEach(() => {
        document.body.innerHTML = ''
        localStorage.clear()
        createInputRegistry()
    })

    it('删除当前选中的元素', () => {
        const {source, removed} = createFakeSource('box', 7)
        setupElementListPanel([source])
        pressDelete()
        expect(removed).toEqual([7])
    })

    it('跨多个来源删除唯一被选中的元素', () => {
        const box = createFakeSource('box')
        const terrain = createFakeSource('terrain', 3)
        setupElementListPanel([box.source, terrain.source])
        pressDelete()
        expect(box.removed).toEqual([])
        expect(terrain.removed).toEqual([3])
    })

    it('每帧刷新徽章与行文本（阵营 / 倾向等变化即时同步）', async () => {
        const {source} = createFakeSource('character')
        const update = setupElementListPanel([source])
        source.panelInfo.push({id: 1, type: 'character', badgeLabel: 'F0', badgeColor: '#111111', rowText: 'old'})
        update()
        await nextTick()
        const row = document.querySelector<HTMLElement>('[data-id="1"]')!
        expect(row.children[0].textContent).toBe('F0')
        expect((row.children[0] as HTMLElement).style.background).not.toBe('')
        expect(row.children[1].textContent).toBe('old')

        const entry = source.panelInfo[0]!
        entry.badgeLabel = 'F2'
        entry.badgeColor = '#ff0000'
        entry.rowTextOf = () => 'new'
        update()
        await nextTick()
        expect(row.children[0].textContent).toBe('F2')
        expect(row.children[1].textContent).toBe('new')
    })

    it('无选中且无悬停时不删除任何元素', () => {
        const {source, removed} = createFakeSource('box')
        setupElementListPanel([source])
        pressDelete()
        expect(removed).toEqual([])
    })
})
