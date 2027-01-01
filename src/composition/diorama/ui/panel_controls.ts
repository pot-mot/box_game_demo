import {movementDefaults} from '../../../character/movement.ts'
import {DEFAULT_JUMP_HEIGHT} from '../../../character/state_machine/constants.ts'
import {DEFAULT_CHARACTER_MAX_HEALTH} from '../../../character/combat/constants.ts'
import {localizeApply, localizeText} from '../../../i18n/dom.ts'
import {createIcon} from '../../../ui/icons/icon.ts'
import type {IconName} from '../../../ui/icons/sprite.ts'
import {translate, type StringLocaleKey} from '../../../i18n/index.ts'
import {SURFACE_MATERIAL_IDS} from '../../../render/materials/ids.ts'
import {BUILDING_PROP_KINDS} from '../../../entity/building_generator/props/kinds.ts'
import {BUILDING_RECIPE_IDS, buildingAnchors} from '../../../entity/building_generator/types/index.ts'
import {MATERIAL_LABELS, PROP_LABELS} from '../../../entity/building_generator/ui/labels.ts'
import type {AreaMaterialId, AreaShapeKind} from '../../../entity/area/constants.ts'
import type {AreaNode, BuildingNode, DioramaNode, PopulationRule} from '../types.ts'

export const DEFAULT_STEP = '0.01'

export const createNumberInput = (attrs: Record<string, string>): HTMLInputElement => {
    const input = document.createElement('input')
    input.type = 'number'
    input.className = 'dc-input'
    input.step = attrs.step ?? DEFAULT_STEP
    if (attrs.min !== undefined) input.min = attrs.min
    if (attrs.max !== undefined) input.max = attrs.max
    if (attrs.value !== undefined) input.value = attrs.value
    if (attrs.style) input.style.cssText = attrs.style
    input.addEventListener('change', () => {
        const val = parseFloat(input.value)
        if (isNaN(val)) return
        if (attrs.min !== undefined && val < parseFloat(attrs.min)) input.value = attrs.min
        if (attrs.max !== undefined && val > parseFloat(attrs.max)) input.value = attrs.max
    })
    return input
}

export const createSection = (key: StringLocaleKey): HTMLElement => {
    const section = document.createElement('div')
    section.className = 'dc-section'
    return localizeText(section, key)
}

export const NODE_KIND_LABELS: Record<DioramaNode['kind'], StringLocaleKey> = {
    building: 'diorama.node.building',
    terrain: 'diorama.node.terrain',
    area: 'diorama.node.area',
    slope_block: 'diorama.node.slope_block',
    connection: 'diorama.node.connection',
    group: 'diorama.node.group',
}

export const RULE_KIND_LABELS: Record<PopulationRule['kind'], StringLocaleKey> = {
    character: 'diorama.rule.character',
    interactable: 'diorama.rule.interactable',
    item: 'diorama.rule.item',
    box: 'diorama.rule.box',
    decor: 'diorama.rule.decor',
}

export const NODE_KIND_ICONS: Record<DioramaNode['kind'], IconName> = {
    building: 'entity-building',
    terrain: 'entity-terrain',
    area: 'entity-area',
    slope_block: 'entity-slope',
    connection: 'diorama-connection',
    group: 'diorama-group',
}

export const RULE_KIND_ICONS: Record<PopulationRule['kind'], IconName> = {
    character: 'entity-character',
    interactable: 'entity-interactable',
    item: 'entity-item',
    box: 'entity-box',
    decor: 'diorama-decor',
}

export const PLACEMENT_LABELS: Record<PopulationRule['placement'], StringLocaleKey> = {
    ground: 'diorama.panel.ground',
    roof: 'diorama.panel.roof',
    interior: 'diorama.panel.interior',
    anchor: 'diorama.panel.anchor',
}

export const TERRAIN_GENERATORS: ReadonlyArray<{id: string; key: StringLocaleKey}> = [
    {id: 'fbm', key: 'terrain_gen.fbm'},
    {id: 'flat', key: 'terrain_gen.flat'},
    {id: 'sine', key: 'terrain_gen.sine'},
    {id: 'steps', key: 'terrain_gen.steps'},
]

export const AREA_MATERIAL_LABELS: Record<AreaMaterialId, StringLocaleKey> = {
    water: 'material.area_water',
    air: 'material.area_air',
    force_field: 'material.area_force_field',
}

export const SHAPE_LABELS: Record<AreaShapeKind, StringLocaleKey> = {
    box: 'panel.shape.box',
    sphere: 'panel.shape.sphere',
    cylinder: 'panel.shape.cylinder',
}

export const TENDENCY_OPTIONS: ReadonlyArray<{value: string; key: StringLocaleKey}> = [
    {value: 'hostileAll', key: 'character.tendency.hostile_all'},
    {value: 'hostileExceptSelf', key: 'character.tendency.hostile_except_self'},
    {value: 'hostileTo', key: 'character.tendency.hostile_to'},
    {value: 'hostileExcept', key: 'character.tendency.hostile_except'},
    {value: 'pacifist', key: 'character.tendency.pacifist'},
]

export const PEACE_OPTIONS: ReadonlyArray<{value: string; key: StringLocaleKey}> = [
    {value: 'patrol', key: 'character.peace.patrol'},
    {value: 'build', key: 'character.peace.build'},
]

export const COMBAT_OPTIONS: ReadonlyArray<{value: string; key: StringLocaleKey}> = [
    {value: 'tactical', key: 'character.combat.tactical'},
    {value: 'aggressive', key: 'character.combat.aggressive'},
    {value: 'cowardly', key: 'character.combat.cowardly'},
]

export const ORIGIN_OPTIONS: ReadonlyArray<{value: string; key: StringLocaleKey}> = [
    {value: 'resident', key: 'character.origin.resident'},
    {value: 'fighter', key: 'character.origin.fighter'},
    {value: 'hunter', key: 'character.origin.hunter'},
    {value: 'roamer', key: 'character.origin.roamer'},
]

export type AreaConfigShape = AreaNode['config']['shape']

export interface SelectEntry {
    readonly value: string
    readonly key?: StringLocaleKey
    /** 动态标签（如按配方 id 计算） */
    readonly label?: () => string
}

export const addButton = (
    parent: HTMLElement,
    key: StringLocaleKey,
    onClick: () => void,
    id?: string,
    icon?: IconName,
): HTMLButtonElement => {
    const button = document.createElement('button')
    button.className = 'dc-btn'
    if (icon !== undefined) {
        const text = document.createElement('span')
        localizeText(text, key)
        button.append(createIcon(icon, {size: 'sm'}), text)
    } else {
        localizeText(button, key)
    }
    if (id !== undefined) button.id = id
    button.addEventListener('click', onClick)
    parent.appendChild(button)
    return button
}

export const addRow = (parent: HTMLElement, labelKey: StringLocaleKey, control: HTMLElement): void => {
    const row = document.createElement('label')
    row.className = 'dc-label'
    const text = document.createElement('span')
    localizeText(text, labelKey)
    row.appendChild(text)
    row.appendChild(control)
    parent.appendChild(row)
}

export const textInput = (value: string, onChange: (value: string) => void, id?: string): HTMLInputElement => {
    const input = document.createElement('input')
    input.type = 'text'
    input.className = 'dc-input'
    input.value = value
    if (id !== undefined) input.id = id
    input.addEventListener('change', () => onChange(input.value))
    return input
}

export const numberInput = (
    value: number,
    onChange: (value: number) => void,
    attrs: Record<string, string> = {},
): HTMLInputElement => {
    const input = createNumberInput({...attrs, value: String(value)})
    input.addEventListener('input', () => {
        const parsed = Number.parseFloat(input.value)
        if (Number.isFinite(parsed)) onChange(parsed)
    })
    return input
}

export const selectInput = (
    entries: readonly SelectEntry[],
    current: string,
    onChange: (value: string) => void,
    id?: string,
): HTMLSelectElement => {
    const select = document.createElement('select')
    select.className = 'dc-select'
    if (id !== undefined) select.id = id
    for (const entry of entries) {
        const option = document.createElement('option')
        option.value = entry.value
        const dynamicLabel = entry.label
        if (entry.key !== undefined) localizeText(option, entry.key)
        else if (dynamicLabel !== undefined) localizeApply(option, el => { el.textContent = dynamicLabel() })
        else option.textContent = entry.value
        select.appendChild(option)
    }
    select.value = current
    select.addEventListener('change', () => onChange(select.value))
    return select
}

export const checkboxInput = (checked: boolean, onChange: (checked: boolean) => void): HTMLInputElement => {
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.className = 'dc-check'
    input.checked = checked
    input.addEventListener('change', () => onChange(input.checked))
    return input
}

export const materialEntries = (): SelectEntry[] =>
    SURFACE_MATERIAL_IDS.map(id => ({value: id, key: MATERIAL_LABELS[id]}))

export const propEntries = (): SelectEntry[] =>
    BUILDING_PROP_KINDS.map(kind => ({value: kind, key: PROP_LABELS[kind]}))

export const yawEntries = (): SelectEntry[] => [0, 1, 2, 3].map(q => ({value: String(q), label: () => `${q * 90}°`}))

export const defaultId = (prefix: string, existing: ReadonlySet<string>): string => {
    let index = 1
    while (existing.has(`${prefix}_${index}`)) index++
    return `${prefix}_${index}`
}

export const defaultCharacterConfig = () => ({
    ...movementDefaults(),
    jumpHeight: DEFAULT_JUMP_HEIGHT,
    scale: 1,
    tendency: {tendencyId: 'hostileExceptSelf' as const},
    faction: 0,
    maxHealth: DEFAULT_CHARACTER_MAX_HEALTH,
    equipment: {limb: {}, weapon: {}, armor: {}},
    isPlayer: false,
})

export const defaultBuildingConfig = (): BuildingNode['config'] => ({
    recipe: BUILDING_RECIPE_IDS[0] ?? 'house',
    seed: 0,
    sizeX: 8,
    sizeY: 5,
    sizeZ: 8,
})

export const defaultShape = (kind: AreaShapeKind): AreaConfigShape => {
    if (kind === 'box') return {kind, width: 2, height: 2, depth: 2}
    if (kind === 'sphere') return {kind, radius: 1}
    return {kind, radius: 1, height: 2}
}

export const slotsOf = (node: BuildingNode): SelectEntry[] => {
    const ids = [
        ...buildingAnchors(node.config).map(anchor => anchor.id),
        ...(node.slots ?? []).map(slot => slot.id),
    ]
    return [...new Set(ids)].map(id => ({value: id, label: () => id}))
}

export const nodeEntries = (nodes: readonly DioramaNode[]): SelectEntry[] =>
    nodes.map(node => ({
        value: node.nodeId,
        label: () => `${translate(NODE_KIND_LABELS[node.kind])} ${node.nodeId}`,
    }))
