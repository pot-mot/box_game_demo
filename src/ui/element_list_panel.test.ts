import {describe, it, expect, beforeEach} from 'vitest'
import {nextTick, ref} from 'vue'
import {refreshElementRows, setupElementListPanel} from './element_list_panel.ts'
import type {ElementRowSnapshot} from './ElementListPanel.vue'
import {createInputRegistry} from '../input/registry.ts'
import {createEmitter, type SourceEmitter} from '../entity/common/types/event_emitter.ts'
import type {EntityInfoSource} from '../entity/common/types/entity_info.ts'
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

const setPanelInfo = (source: EntityInfoSource, id: number, type: EntityType): void => {
    source.panelInfo.push({
        id,
        type,
        badgeLabel: type === 'diorama' ? 'D' : 'B',
        badgeColor: '#888888',
        rowText: `${type} ${id}`,
    })
}

const pressDelete = (): void => {
    window.dispatchEvent(new KeyboardEvent('keydown', {code: 'Delete'}))
    window.dispatchEvent(new KeyboardEvent('keyup', {code: 'Delete'}))
}

describe('编辑模式实体列表', () => {
    it('重复刷新复用未变化的列表，业务侧变更选择时整体替换展示快照', () => {
        const {source} = createFakeSource('box')
        setPanelInfo(source, 1, 'box')
        const rows = ref<readonly ElementRowSnapshot[]>([])
        refreshElementRows(rows, [source])
        const first = rows.value
        refreshElementRows(rows, [source])
        expect(rows.value).toBe(first)
        source.select(1)
        refreshElementRows(rows, [source])
        expect(rows.value).not.toBe(first)
        expect(first[0].selected).toBe(false)
        expect(rows.value[0].selected).toBe(true)
    })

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
        const update = setupElementListPanel([source], {
            debug: {setDebugVisible: () => {}, setDebugFocusedOnly: () => {}},
        })
        source.panelInfo.push({id: 1, type: 'character', badgeLabel: 'F0', badgeColor: '#111111', rowText: 'old'})
        update()
        await nextTick()
        const row = document.querySelector<HTMLElement>('[data-id="1"]')!
        expect(row.textContent).toContain('F0')
        expect(row.textContent).toContain('old')

        const entry = source.panelInfo[0]!
        entry.badgeLabel = 'F2'
        entry.badgeColor = '#ff0000'
        entry.rowTextOf = () => 'new'
        update()
        await nextTick()
        expect(row.textContent).toContain('F2')
        expect(row.textContent).toContain('new')
    })

    it('无选中且无悬停时不删除任何元素', () => {
        const {source, removed} = createFakeSource('box')
        setupElementListPanel([source])
        pressDelete()
        expect(removed).toEqual([])
    })

    it('共用折叠按钮，隐藏列表时清除悬停，展开后保留选择', async () => {
        const {source, removed} = createFakeSource('character')
        const update = setupElementListPanel([source])
        source.panelInfo.push({id: 1, type: 'character', badgeLabel: 'F0', badgeColor: '#111111', rowText: '#1'})
        update()
        await nextTick()

        const row = document.querySelector<HTMLElement>('[data-id="1"]')!
        const toggle = document.querySelector<HTMLButtonElement>('[aria-controls="element-list-content"]')!
        const list = document.querySelector<HTMLElement>('#element-list-content')!
        row.dispatchEvent(new MouseEvent('mouseenter'))
        toggle.click()
        await nextTick()
        expect(toggle.getAttribute('aria-expanded')).toBe('false')
        expect(list.style.display).toBe('none')
        pressDelete()
        expect(removed).toEqual([])

        source.select(1)
        update()
        toggle.click()
        await nextTick()
        expect(toggle.getAttribute('aria-expanded')).toBe('true')
        expect(list.style.display).not.toBe('none')
        expect(row.classList.contains('is-selected')).toBe(true)
    })
})
