import type {PanelContext} from '../../../entity/common/ui/index.ts'
import {mountVue, type VueMountHandle} from '../../../ui/mount.ts'
import DioramaPanel from './DioramaPanel.vue'
import {localizeText, localizeTitle} from '../../../i18n/dom.ts'
import {translate, type StringLocaleKey} from '../../../i18n/index.ts'
import type {BuildingNode, DioramaBlueprint, DioramaContext, DioramaNode, DioramaOptions, PopulationRule} from '../types.ts'
import {cloneBlueprint} from '../blueprint.ts'
import {createDioramaBlueprint, DIORAMA_RECIPE_IDS, findDioramaRecipe} from '../recipes/index.ts'
import {addRow, checkboxInput, createNumberInput, selectInput} from './panel_controls.ts'
import {renderNodesEditor} from './node_editor.ts'
import {renderPopulationEditor} from './population_editor.ts'

const DIORAMA_TABS = ['overview', 'nodes', 'population', 'json'] as const
type DioramaTab = typeof DIORAMA_TABS[number]

const TAB_LABEL_KEYS: Record<DioramaTab, StringLocaleKey> = {
    overview: 'diorama.panel.tab.overview',
    nodes: 'diorama.panel.tab.nodes',
    population: 'diorama.panel.tab.population',
    json: 'diorama.panel.tab.json',
}

export interface DioramaPanelOptions extends DioramaOptions {
    readonly getChildCount?: (id: number) => number
}

export const createDioramaPanel = (ctx: Omit<DioramaContext, 'panel'>, options: DioramaPanelOptions = {}): PanelContext => {
    const el = document.createElement('div')
    el.className = 'diorama-editor'
    let handle: VueMountHandle | undefined

    /* ── 顶部 Tab 导航 ── */
    const tabBar = document.createElement('div')
    tabBar.className = 'diorama-tabs'
    tabBar.setAttribute('role', 'tablist')
    const tabButtons = new Map<DioramaTab, HTMLButtonElement>()
    const tabCounts = new Map<DioramaTab, HTMLSpanElement>()
    const tabPanes = new Map<DioramaTab, HTMLElement>()
    el.appendChild(tabBar)

    const body = document.createElement('div')
    body.className = 'diorama-body dc-scroll'
    el.appendChild(body)

    let activeTab: DioramaTab = 'overview'

    const syncJsonText = (force: boolean): void => {
        if (blueprintDirty || document.activeElement === blueprintText) return
        const source = draft ?? selected()?.blueprint
        if (source === undefined) return
        if (!force && source === lastSerializedBlueprint) return
        blueprintText.value = JSON.stringify(source, null, 2)
        lastSerializedBlueprint = source
    }

    const setActiveTab = (tab: DioramaTab): void => {
        activeTab = tab
        for (const id of DIORAMA_TABS) {
            const btn = tabButtons.get(id)
            const pane = tabPanes.get(id)
            const active = id === tab
            if (btn !== undefined) {
                btn.classList.toggle('is-active', active)
                btn.setAttribute('aria-selected', String(active))
            }
            if (pane !== undefined) {
                pane.hidden = !active
            }
        }
        if (tab === 'json') syncJsonText(false)
    }

    for (const id of DIORAMA_TABS) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'diorama-tab'
        btn.dataset.tab = id
        btn.setAttribute('role', 'tab')
        const label = document.createElement('span')
        localizeText(label, TAB_LABEL_KEYS[id])
        btn.appendChild(label)
        if (id === 'nodes' || id === 'population') {
            const count = document.createElement('span')
            count.className = 'diorama-tab__count'
            count.textContent = '0'
            btn.appendChild(count)
            tabCounts.set(id, count)
        }
        btn.addEventListener('click', () => setActiveTab(id))
        tabBar.appendChild(btn)
        tabButtons.set(id, btn)

        const pane = document.createElement('div')
        pane.className = 'diorama-pane'
        pane.dataset.pane = id
        body.appendChild(pane)
        tabPanes.set(id, pane)
    }

    /* ── Tab 1: 概览生成 ── */
    const overviewPane = tabPanes.get('overview')!

    const recipeRow = document.createElement('label')
    recipeRow.className = 'dc-label'
    const recipeText = document.createElement('span')
    localizeText(recipeText, 'diorama.panel.recipe')
    recipeRow.appendChild(recipeText)
    const recipeSelect = selectInput(
        DIORAMA_RECIPE_IDS.map(id => ({value: id, label: () => translate(findDioramaRecipe(id)?.labelKey ?? 'diorama.recipe.fortress')})),
        DIORAMA_RECIPE_IDS[0] ?? '',
        () => {
            recipeDirty = true
            syncSizeBoundsForRecipe(recipeSelect.value, undefined)
        },
        'diorama-recipe',
    )
    recipeRow.appendChild(recipeSelect)
    overviewPane.appendChild(recipeRow)

    const seedRow = document.createElement('label')
    seedRow.className = 'dc-label'
    const seedText = document.createElement('span')
    localizeText(seedText, 'diorama.panel.seed')
    seedRow.appendChild(seedText)
    const seedInput = createNumberInput({step: '1', value: '1'})
    seedInput.id = 'diorama-seed'
    seedInput.addEventListener('input', () => { seedDirty = true })
    seedInput.addEventListener('change', () => { seedDirty = true })
    seedRow.appendChild(seedInput)
    overviewPane.appendChild(seedRow)

    const paths = checkboxInput(false, enabled => {
        ctx.setPathsVisible(enabled)
        paths.checked = ctx.pathsVisible()
    })
    paths.id = 'diorama-show-paths'
    addRow(overviewPane, 'diorama.panel.paths', paths)

    /* 可选三轴尺寸行（仅声明了 sizeBounds 的配方可见，自动应用最小/最大限制） */
    const sizeBox = document.createElement('div')
    sizeBox.id = 'diorama-size-box'
    sizeBox.className = 'dc-row diorama-size-box'
    sizeBox.style.display = 'none'
    const makeAxisInput = (id: string, axis: string): HTMLInputElement => {
        const wrap = document.createElement('label')
        wrap.className = 'dc-label diorama-size-axis'
        const lbl = document.createElement('span')
        lbl.textContent = axis
        const input = createNumberInput({step: '1', value: '64', style: 'width:3.5rem'})
        input.id = id
        input.addEventListener('input', () => { sizeDirty = true })
        input.addEventListener('change', () => { sizeDirty = true })
        wrap.append(lbl, input)
        sizeBox.appendChild(wrap)
        return input
    }
    const sizeXInput = makeAxisInput('diorama-size-x', 'X')
    const sizeYInput = makeAxisInput('diorama-size-y', 'Y')
    const sizeZInput = makeAxisInput('diorama-size-z', 'Z')
    overviewPane.appendChild(sizeBox)

    /* 规模摘要 */
    const summaryRow = document.createElement('div')
    summaryRow.className = 'diorama-summary'
    const makeStat = (key: StringLocaleKey): HTMLElement => {
        const cell = document.createElement('div')
        cell.className = 'diorama-summary__cell'
        const val = document.createElement('span')
        val.className = 'diorama-summary__val'
        val.textContent = '0'
        const lbl = document.createElement('span')
        lbl.className = 'diorama-summary__lbl'
        localizeText(lbl, key)
        cell.append(val, lbl)
        summaryRow.appendChild(cell)
        return val
    }
    const nodeStatVal = makeStat('diorama.panel.summary_nodes')
    const ruleStatVal = makeStat('diorama.panel.summary_rules')
    const childStatVal = makeStat('diorama.panel.summary_children')
    overviewPane.appendChild(summaryRow)

    let sizeDirty = false
    const syncSizeBoundsForRecipe = (recipeId: string, existing?: {readonly sizeX: number; readonly sizeY: number; readonly sizeZ: number}): void => {
        const bounds = findDioramaRecipe(recipeId)?.sizeBounds
        if (bounds === undefined) {
            sizeBox.style.display = 'none'
            return
        }
        sizeBox.style.display = ''
        sizeXInput.min = String(bounds.min.sizeX)
        sizeXInput.max = String(bounds.max.sizeX)
        sizeYInput.min = String(bounds.min.sizeY)
        sizeYInput.max = String(bounds.max.sizeY)
        sizeZInput.min = String(bounds.min.sizeZ)
        sizeZInput.max = String(bounds.max.sizeZ)
        const src = existing ?? bounds.defaultSize
        sizeXInput.value = String(src.sizeX)
        sizeYInput.value = String(src.sizeY)
        sizeZInput.value = String(src.sizeZ)
    }

    const buttons = {
        container: document.createElement('div'),
        applyBtn: document.createElement('button'),
        deleteBtn: document.createElement('button'),
    }
    buttons.container.className = 'dc-row diorama-overview-actions'
    buttons.applyBtn.className = 'dc-btn dc-btn--primary'
    buttons.deleteBtn.className = 'dc-btn dc-btn--danger'
    buttons.container.append(buttons.applyBtn, buttons.deleteBtn)
    localizeText(buttons.applyBtn, 'diorama.panel.rebuild')
    localizeText(buttons.deleteBtn, 'diorama.panel.delete')
    localizeTitle(buttons.deleteBtn, 'diorama.panel.delete_title')
    buttons.applyBtn.id = 'diorama-rebuild'
    buttons.deleteBtn.id = 'diorama-delete'
    overviewPane.appendChild(buttons.container)

    /* ── Tab 2 / Tab 3: 节点与规则编辑器容器 ── */
    const nodesPane = tabPanes.get('nodes')!
    const populationPane = tabPanes.get('population')!

    /* ── Tab 4: 高级 JSON（惰性序列化） ── */
    const jsonPane = tabPanes.get('json')!
    const advanced = document.createElement('div')
    advanced.id = 'diorama-advanced'
    advanced.className = 'diorama-json'
    const blueprintText = document.createElement('textarea')
    blueprintText.className = 'dc-input diorama-json__input'
    blueprintText.id = 'diorama-blueprint-json'
    blueprintText.addEventListener('input', () => { blueprintDirty = true })
    advanced.appendChild(blueprintText)
    const applyJsonBtn = document.createElement('button')
    applyJsonBtn.className = 'dc-btn dc-btn--primary'
    applyJsonBtn.id = 'diorama-apply-json'
    localizeText(applyJsonBtn, 'diorama.panel.apply_json')
    advanced.appendChild(applyJsonBtn)
    jsonPane.appendChild(advanced)

    /* ── 底部固定操作栏与诊断条 ── */
    const footer = document.createElement('div')
    footer.className = 'diorama-footer'
    const applyRow = document.createElement('div')
    applyRow.className = 'dc-row diorama-footer__actions'
    const applyDraft = document.createElement('button')
    applyDraft.className = 'dc-btn dc-btn--primary diorama-footer__apply'
    applyDraft.id = 'diorama-apply-draft'
    localizeText(applyDraft, 'diorama.panel.apply_draft')
    applyRow.appendChild(applyDraft)
    const unsavedHint = document.createElement('span')
    unsavedHint.className = 'dc-hint diorama-footer__unsaved'
    localizeText(unsavedHint, 'diorama.panel.unsaved')
    unsavedHint.style.display = 'none'
    applyRow.appendChild(unsavedHint)
    footer.appendChild(applyRow)

    const status = document.createElement('div')
    status.className = 'dc-scroll diorama-diagnostics'
    status.id = 'diorama-diagnostics'
    footer.appendChild(status)
    el.appendChild(footer)

    const selected = (): ReturnType<DioramaContext['getSelected']> => ctx.getSelected()

    /** 用户编辑中的字段不被逐帧刷新覆盖（点击按钮会让输入框失焦） */
    let boundEntityId: number | undefined
    let recipeDirty = false
    let seedDirty = false
    let blueprintDirty = false
    let draft: DioramaBlueprint | undefined
    let syncedBlueprint: DioramaBlueprint | undefined
    let lastSerializedBlueprint: DioramaBlueprint | undefined
    let draftDirty = false
    let selectedNodeIndex = -1
    let selectedRuleIndex = -1
    let nodeFilter = ''
    let ruleFilter = ''

    const clearUiDirty = (): void => {
        recipeDirty = false
        seedDirty = false
        blueprintDirty = false
    }

    const syncCounts = (): void => {
        const nodeCount = draft?.nodes.length ?? 0
        const ruleCount = draft?.population.length ?? 0
        nodeStatVal.textContent = String(nodeCount)
        ruleStatVal.textContent = String(ruleCount)
        const nodesBadge = tabCounts.get('nodes')
        const rulesBadge = tabCounts.get('population')
        if (nodesBadge !== undefined) nodesBadge.textContent = String(nodeCount)
        if (rulesBadge !== undefined) rulesBadge.textContent = String(ruleCount)
        const entity = selected()
        childStatVal.textContent = entity === undefined ? '0' : String(options.getChildCount?.(entity.id) ?? 0)
        unsavedHint.style.display = draftDirty ? '' : 'none'
    }

    const replaceNodes = (nodes: readonly DioramaNode[]): void => {
        if (draft === undefined) return
        draft = {...draft, nodes}
        draftDirty = true
        syncCounts()
    }

    const patchNode = (index: number, updater: (node: DioramaNode) => DioramaNode): void => {
        if (draft === undefined) return
        const node = draft.nodes[index]
        if (node === undefined) return
        const nodes = [...draft.nodes]
        nodes[index] = updater(node)
        replaceNodes(nodes)
    }

    const replaceRules = (population: readonly PopulationRule[]): void => {
        if (draft === undefined) return
        draft = {...draft, population}
        draftDirty = true
        syncCounts()
    }

    const patchRule = (index: number, updater: (rule: PopulationRule) => PopulationRule): void => {
        if (draft === undefined) return
        const rule = draft.population[index]
        if (rule === undefined) return
        const population = [...draft.population]
        population[index] = updater(rule)
        replaceRules(population)
    }

    const buildingNodes = (): BuildingNode[] =>
        (draft?.nodes ?? []).filter((node): node is BuildingNode => node.kind === 'building')

    const renderEditor = (): void => {
        renderNodesEditor(nodesPane, {
            getDraft: () => draft,
            getSelectedIndex: () => selectedNodeIndex,
            setSelectedIndex: (index) => { selectedNodeIndex = index },
            getFilter: () => nodeFilter,
            setFilter: (value) => { nodeFilter = value },
            replaceNodes,
            patchNode,
            buildingNodes,
            rerender: renderEditor,
        })
        renderPopulationEditor(populationPane, {
            getDraft: () => draft,
            getSelectedIndex: () => selectedRuleIndex,
            setSelectedIndex: (index) => { selectedRuleIndex = index },
            getFilter: () => ruleFilter,
            setFilter: (value) => { ruleFilter = value },
            replaceRules,
            patchRule,
            buildingNodes,
            rerender: renderEditor,
        })
        syncCounts()
        if (activeTab === 'json') syncJsonText(false)
    }

    const bindEntity = (entity: NonNullable<ReturnType<DioramaContext['getSelected']>>): void => {
        paths.disabled = !findDioramaRecipe(entity.blueprint.recipeId)?.getVerifiedPaths
        paths.checked = ctx.pathsVisible()
        boundEntityId = entity.id
        draft = cloneBlueprint(entity.blueprint)
        syncedBlueprint = entity.blueprint
        lastSerializedBlueprint = undefined
        draftDirty = false
        clearUiDirty()
        selectedNodeIndex = draft.nodes.length > 0 ? 0 : -1
        selectedRuleIndex = draft.population.length > 0 ? 0 : -1
        renderEditor()
    }

    applyDraft.addEventListener('click', () => {
        const entity = selected()
        if (entity === undefined || draft === undefined) return
        const diagnostics = ctx.rebuild(entity.id, draft)
        const failed = diagnostics.some(item => item.severity === 'error')
        draftDirty = failed
        if (!failed) {
            syncedBlueprint = entity.blueprint
            lastSerializedBlueprint = undefined
            paths.checked = ctx.pathsVisible()
            paths.disabled = !findDioramaRecipe(entity.blueprint.recipeId)?.getVerifiedPaths
        }
        syncCounts()
    })

    buttons.applyBtn.addEventListener('click', () => {
        const entity = selected()
        if (entity === undefined) return
        const seed = Number.parseInt(seedInput.value, 10)
        const recipe = findDioramaRecipe(recipeSelect.value)
        const size = recipe?.sizeBounds !== undefined
            ? {
                sizeX: Number.parseInt(sizeXInput.value, 10),
                sizeY: Number.parseInt(sizeYInput.value, 10),
                sizeZ: Number.parseInt(sizeZInput.value, 10),
            }
            : undefined
        const blueprint = createDioramaBlueprint(recipeSelect.value, Number.isFinite(seed) ? seed : 0, size)
        if (blueprint === undefined) return
        sizeDirty = false
        ctx.rebuild(entity.id, blueprint)
        bindEntity(entity)
        syncSizeBoundsForRecipe(entity.blueprint.recipeId, entity.blueprint.size)
    })

    buttons.deleteBtn.addEventListener('click', () => {
        const entity = selected()
        if (entity !== undefined) ctx.removeCascade(entity.id)
    })

    applyJsonBtn.addEventListener('click', () => {
        const entity = selected()
        if (entity === undefined || options.parseBlueprint === undefined) return
        let raw: unknown
        try {
            raw = JSON.parse(blueprintText.value)
        } catch {
            status.textContent = translate('diorama.panel.invalid_json')
            status.dataset.severity = 'error'
            return
        }
        const blueprint = options.parseBlueprint(raw)
        if (blueprint === undefined) {
            status.textContent = translate('diorama.panel.invalid_json')
            status.dataset.severity = 'error'
            return
        }
        ctx.rebuild(entity.id, blueprint)
        bindEntity(entity)
    })

    setActiveTab('overview')

    return {
        render: (container: HTMLElement) => {
            handle?.unmount()
            handle = mountVue(DioramaPanel, {editor: el}, container)
            const entity = selected()
            if (entity !== undefined) bindEntity(entity)
        },
        destroy: () => {
            handle?.unmount()
            handle = undefined
        },
        update: () => {
            const entity = selected()
            if (entity === undefined) return
            if (boundEntityId !== entity.id) {
                bindEntity(entity)
            } else if (!draftDirty && draft !== undefined && entity.blueprint !== syncedBlueprint) {
                bindEntity(entity)
            }
            if (!recipeDirty && document.activeElement !== recipeSelect) {
                recipeSelect.value = entity.blueprint.recipeId
                if (!sizeDirty) syncSizeBoundsForRecipe(entity.blueprint.recipeId, entity.blueprint.size)
            }
            if (!seedDirty && document.activeElement !== seedInput) seedInput.value = String(entity.seed)
            if (activeTab === 'json') syncJsonText(false)

            const hasError = entity.diagnostics.some(item => item.severity === 'error')
            const hasWarning = entity.diagnostics.some(item => item.severity === 'warning')
            const lines = entity.diagnostics.map(item => `${translate(item.severity === 'error' ? 'diorama.panel.error' : 'diorama.panel.warning')} ${item.message}`)
            status.textContent = lines.length === 0 ? translate('diorama.panel.ok') : lines.join('\n')
            status.dataset.severity = hasError ? 'error' : hasWarning ? 'warning' : 'ok'
        },
    }
}
