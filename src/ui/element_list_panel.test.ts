import {describe, it, expect, beforeEach} from 'vitest'
import {nextTick, ref} from 'vue'
import {refreshElementRows, setupElementListPanel} from './element_list_panel.ts'
import type {ElementRowSnapshot} from './ElementListPanel.vue'
import {createOwnershipStore} from '../types/ownership_store.ts'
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

    it('箱庭子实体按 nodeId 与实体类型多级分组，默认折叠，支持嵌套箱庭与自环防护', async () => {
        const diorama = createFakeSource('diorama')
        const box = createFakeSource('box')
        const ownership = createOwnershipStore()
        const idMap = new Map<string, number>([['d-outer', 1], ['d-inner', 2]])

        diorama.source.panelInfo.push(
            {id: 1, type: 'diorama', badgeLabel: 'D', badgeColor: '#111111', rowText: 'Outer'},
            {id: 2, type: 'diorama', badgeLabel: 'D', badgeColor: '#222222', rowText: 'Inner'},
        )
        box.source.panelInfo.push(
            {id: 10, type: 'box', badgeLabel: 'B', badgeColor: '#333333', rowText: 'KeepCrate'},
            {id: 11, type: 'box', badgeLabel: 'B', badgeColor: '#444444', rowText: 'InnerCrate'},
        )
        // 自环归属应被忽略，Outer 仍留在顶层
        ownership.set({type: 'diorama', runtimeId: 1}, {dioramaId: 'd-outer', nodeId: 'self'})
        ownership.set({type: 'diorama', runtimeId: 2}, {dioramaId: 'd-outer', nodeId: 'sub_zone'})
        ownership.set({type: 'box', runtimeId: 10}, {dioramaId: 'd-outer', nodeId: 'keep'})
        ownership.set({type: 'box', runtimeId: 11}, {dioramaId: 'd-inner', nodeId: 'vault'})

        const update = setupElementListPanel([diorama.source, box.source], {
            ownership,
            dioramaIdToEntityId: (did) => idMap.get(did),
        })
        update()
        await nextTick()

        // 顶层默认展开，但箱庭节点默认折叠，子实体不渲染
        expect(document.querySelector('[data-type="diorama"][data-id="1"]')).not.toBeNull()
        expect(document.querySelector('[data-type="diorama"][data-id="2"]')).toBeNull()
        expect(document.querySelector('[data-type="box"][data-id="10"]')).toBeNull()

        // 展开 Outer
        document.querySelector<HTMLButtonElement>('[data-type="diorama"][data-id="1"] .dc-list-expand')!.click()
        await nextTick()
        const keepNodeBtn = document.querySelector<HTMLButtonElement>('[data-node-id="keep"]')
        const subZoneBtn = document.querySelector<HTMLButtonElement>('[data-node-id="sub_zone"]')
        expect(keepNodeBtn).not.toBeNull()
        expect(subZoneBtn).not.toBeNull()
        expect(document.querySelector('[data-type="box"][data-id="10"]')).toBeNull()

        // 展开 keep nodeId 分组 → 再展开其内部类型分组
        keepNodeBtn!.click()
        await nextTick()
        keepNodeBtn!.parentElement!.querySelector<HTMLButtonElement>('.dc-list-group-title')!.click()
        await nextTick()
        expect(document.querySelector('[data-type="box"][data-id="10"]')).not.toBeNull()
    })

    it('搜索过滤自动展开匹配路径，清空后恢复折叠态；支持全部展开/全部折叠', async () => {
        const diorama = createFakeSource('diorama')
        const box = createFakeSource('box')
        const ownership = createOwnershipStore()
        diorama.source.panelInfo.push({id: 1, type: 'diorama', badgeLabel: 'D', badgeColor: '#111111', rowText: 'Castle'})
        box.source.panelInfo.push({id: 20, type: 'box', badgeLabel: 'B', badgeColor: '#333333', rowText: 'GoldenChest'})
        ownership.set({type: 'box', runtimeId: 20}, {dioramaId: 'd-1', nodeId: 'tower'})

        const update = setupElementListPanel([diorama.source, box.source], {
            ownership,
            dioramaIdToEntityId: (did) => did === 'd-1' ? 1 : undefined,
        })
        update()
        await nextTick()

        const search = document.querySelector<HTMLInputElement>('.element-list-search__input')!
        search.value = 'Golden'
        search.dispatchEvent(new Event('input'))
        await nextTick()
        expect(document.querySelector('[data-type="box"][data-id="20"]')).not.toBeNull()

        // 清空搜索后恢复默认折叠态
        search.value = ''
        search.dispatchEvent(new Event('input'))
        await nextTick()
        expect(document.querySelector('[data-type="box"][data-id="20"]')).toBeNull()

        // 全部展开（一次点击即展开所有层级） / 全部折叠
        const buttons = document.querySelectorAll<HTMLButtonElement>('.element-list-toolbar__btn')
        const expandAll = buttons[0]!
        const collapseAll = buttons[1]!
        expandAll.click()
        await nextTick()
        expect(document.querySelector('[data-type="box"][data-id="20"]')).not.toBeNull()

        collapseAll.click()
        await nextTick()
        expect(document.querySelector('[data-type="diorama"][data-id="1"]')).toBeNull()
    })

    it('互环箱庭不会因顶层存在同号其他类型实体而消失', async () => {
        const diorama = createFakeSource('diorama')
        const box = createFakeSource('box')
        const ownership = createOwnershipStore()
        const idMap = new Map<string, number>([['d-a', 1], ['d-b', 2]])

        diorama.source.panelInfo.push(
            {id: 1, type: 'diorama', badgeLabel: 'D', badgeColor: '#111111', rowText: 'CycleA'},
            {id: 2, type: 'diorama', badgeLabel: 'D', badgeColor: '#222222', rowText: 'CycleB'},
        )
        // 顶层存在同号 box #1，验证环检测不发生跨类型 id 碰撞
        box.source.panelInfo.push({id: 1, type: 'box', badgeLabel: 'B', badgeColor: '#333333', rowText: 'TopBox1'})
        ownership.set({type: 'diorama', runtimeId: 1}, {dioramaId: 'd-b', nodeId: 'n1'})
        ownership.set({type: 'diorama', runtimeId: 2}, {dioramaId: 'd-a', nodeId: 'n2'})

        const update = setupElementListPanel([diorama.source, box.source], {
            ownership,
            dioramaIdToEntityId: (did) => idMap.get(did),
        })
        update()
        await nextTick()

        expect(document.querySelector('[data-type="box"][data-id="1"]')).not.toBeNull()
        expect(document.querySelector('[data-type="diorama"][data-id="1"]')).not.toBeNull()
        expect(document.querySelector('[data-type="diorama"][data-id="2"]')).not.toBeNull()
    })
})
