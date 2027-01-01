import type {EntityType} from '../entity/constants.ts'
import type {StringLocaleKey} from '../i18n/index.ts'
import type {IconName} from './icons/sprite.ts'

/** 实体列表分组标识（与展示名解耦，展示名走本地化） */
export const ENTITY_GROUPS = ['character', 'box', 'area', 'terrain', 'building', 'fragment', 'interactable', 'item', 'diorama', 'slope', 'other'] as const
export type EntityGroup = typeof ENTITY_GROUPS[number]

export const TYPE_GROUPS: Record<EntityType, EntityGroup> = {
    character: 'character',
    'box': 'box',
    'area': 'area',
    terrain: 'terrain',
    'building_generator': 'building',
    'fragment/common': 'fragment',
    'interactable': 'interactable',
    item: 'item',
    diorama: 'diorama',
    slope_block: 'slope',
}

export const GROUP_LABELS: Record<EntityGroup, StringLocaleKey> = {
    character: 'element.group.character',
    box: 'element.group.box',
    area: 'element.group.area',
    terrain: 'element.group.terrain',
    building: 'element.group.building',
    fragment: 'element.group.fragment',
    interactable: 'element.group.interactable',
    item: 'element.group.item',
    diorama: 'element.group.diorama',
    slope: 'element.group.slope',
    other: 'element.group.other',
}

export const TYPE_ICONS: Record<EntityType, IconName> = {
    character: 'entity-character',
    'box': 'entity-box',
    'area': 'entity-area',
    terrain: 'entity-terrain',
    'building_generator': 'entity-building',
    'fragment/common': 'entity-fragment',
    'interactable': 'entity-interactable',
    item: 'entity-item',
    diorama: 'entity-diorama',
    slope_block: 'entity-slope',
}

export const GROUP_ICONS: Record<EntityGroup, IconName> = {
    character: 'entity-character',
    box: 'entity-box',
    area: 'entity-area',
    terrain: 'entity-terrain',
    building: 'entity-building',
    fragment: 'entity-fragment',
    interactable: 'entity-interactable',
    item: 'entity-item',
    diorama: 'entity-diorama',
    slope: 'entity-slope',
    other: 'entity-list',
}

export interface ElementRowSnapshot {
    readonly parentId?: number
    readonly ownerNodeId?: string
    readonly key: string
    readonly id: number
    readonly type: EntityType
    readonly badgeLabel: string
    readonly badgeColor: string
    readonly rowText: string
    readonly selected: boolean
}

export interface ElementEntityNode {
    readonly row: ElementRowSnapshot
    readonly nodeGroups: readonly ElementBlueprintNodeGroup[]
    readonly totalDescendants: number
}

export interface ElementBlueprintNodeGroup {
    readonly key: string
    readonly nodeId: string
    readonly isRootZone: boolean
    readonly groups: readonly ElementTypeGroup[]
    readonly totalCount: number
}

export interface ElementTypeGroup {
    readonly key: string
    readonly group: EntityGroup
    readonly labelKey: StringLocaleKey
    readonly items: readonly ElementEntityNode[]
    readonly totalCount: number
}

export interface ElementTreeResult {
    readonly groups: readonly ElementTypeGroup[]
    readonly collapsibleKeys: readonly string[]
}

const ROOT_ZONE_ID = '@root'

const rowMatchesQuery = (
    row: ElementRowSnapshot,
    normalizedQuery: string,
    labelOf: (key: StringLocaleKey) => string,
): boolean => {
    const group = TYPE_GROUPS[row.type] ?? 'other'
    return (
        row.rowText.toLowerCase().includes(normalizedQuery) ||
        row.badgeLabel.toLowerCase().includes(normalizedQuery) ||
        row.type.toLowerCase().includes(normalizedQuery) ||
        String(row.id).includes(normalizedQuery) ||
        (row.ownerNodeId?.toLowerCase().includes(normalizedQuery) ?? false) ||
        labelOf(GROUP_LABELS[group]).toLowerCase().includes(normalizedQuery)
    )
}

const countGroupEntities = (groups: readonly ElementTypeGroup[]): number => {
    let total = 0
    for (const g of groups) {
        for (const item of g.items) {
            total += 1 + item.totalDescendants
        }
    }
    return total
}

/**
 * 构建多级递归实体树：类型分组 → 箱庭 → 蓝图节点(nodeId) → 类型分组 → 实体。
 * 支持任意层级的箱庭嵌套，并通过 ancestors 防止归属成环导致死循环。
 */
export const buildElementTree = (
    rows: readonly ElementRowSnapshot[],
    query: string,
    labelOf: (key: StringLocaleKey) => string,
    rootZoneLabel: string,
): ElementTreeResult => {
    const normalizedQuery = query.trim().toLowerCase()
    const hasQuery = normalizedQuery.length > 0

    // 记录所有可作为父容器的箱庭实体
    const dioramaById = new Map<number, ElementRowSnapshot>()
    for (const row of rows) {
        if (row.type === 'diorama') dioramaById.set(row.id, row)
    }

    // 预检箱庭父链是否成环；成环节点不挂入父级而直接回退到顶层，避免跨类型数字 id 碰撞
    const isInDioramaCycle = (startId: number): boolean => {
        const seen = new Set<number>()
        let current: number | undefined = startId
        while (current !== undefined) {
            if (seen.has(current)) return true
            seen.add(current)
            const nextParent: number | undefined = dioramaById.get(current)?.parentId
            if (nextParent === undefined || !dioramaById.has(nextParent)) return false
            current = nextParent
        }
        return false
    }

    // 把有效子实体归入对应父箱庭 id；找不到父箱庭或成环的回退到顶层
    const childrenByParent = new Map<number, ElementRowSnapshot[]>()
    const rootRows: ElementRowSnapshot[] = []
    for (const row of rows) {
        const pid = row.parentId
        const isCyclicDiorama = row.type === 'diorama' && isInDioramaCycle(row.id)
        if (pid !== undefined && !isCyclicDiorama && dioramaById.has(pid)) {
            let list = childrenByParent.get(pid)
            if (list === undefined) {
                list = []
                childrenByParent.set(pid, list)
            }
            list.push(row)
        } else {
            rootRows.push(row)
        }
    }

    const collapsibleKeys: string[] = []

    const buildEntityNode = (
        row: ElementRowSnapshot,
        ancestors: ReadonlySet<string>,
        parentMatched: boolean,
    ): ElementEntityNode | undefined => {
        const selfMatched = hasQuery && (parentMatched || rowMatchesQuery(row, normalizedQuery, labelOf))
        const rawChildren = row.type === 'diorama' && !ancestors.has(row.key)
            ? (childrenByParent.get(row.id) ?? [])
            : []

        if (rawChildren.length === 0) {
            if (hasQuery && !selfMatched) return undefined
            return {row, nodeGroups: [], totalDescendants: 0}
        }

        const nextAncestors = new Set(ancestors)
        nextAncestors.add(row.key)

        // 按蓝图节点 id 聚合并把 @root 排在具体结构节点之后
        const byNodeId = new Map<string, ElementRowSnapshot[]>()
        for (const child of rawChildren) {
            const nid = child.ownerNodeId && child.ownerNodeId.length > 0 ? child.ownerNodeId : ROOT_ZONE_ID
            let list = byNodeId.get(nid)
            if (list === undefined) {
                list = []
                byNodeId.set(nid, list)
            }
            list.push(child)
        }

        const sortedNodeIds = [...byNodeId.keys()].sort((a, b) => {
            if (a === ROOT_ZONE_ID) return 1
            if (b === ROOT_ZONE_ID) return -1
            return a.localeCompare(b)
        })

        const nodeGroups: ElementBlueprintNodeGroup[] = []
        let totalDescendants = 0
        for (const nodeId of sortedNodeIds) {
            const isRootZone = nodeId === ROOT_ZONE_ID
            const nodeDisplay = isRootZone ? rootZoneLabel : nodeId
            const nodeMatched = selfMatched || (hasQuery && nodeDisplay.toLowerCase().includes(normalizedQuery))
            const scopeKey = `${row.key}::node:${nodeId}`
            const childGroups = buildTypeGroups(byNodeId.get(nodeId)!, scopeKey, nextAncestors, nodeMatched)
            if (childGroups.length === 0) continue
            const totalCount = countGroupEntities(childGroups)
            totalDescendants += totalCount
            collapsibleKeys.push(scopeKey)
            nodeGroups.push({key: scopeKey, nodeId, isRootZone, groups: childGroups, totalCount})
        }

        if (hasQuery && !selfMatched && nodeGroups.length === 0) return undefined
        if (nodeGroups.length > 0) collapsibleKeys.push(row.key)
        return {row, nodeGroups, totalDescendants}
    }

    const buildTypeGroups = (
        list: readonly ElementRowSnapshot[],
        scopeKey: string,
        ancestors: ReadonlySet<string>,
        parentMatched: boolean,
    ): ElementTypeGroup[] => {
        const map = new Map<EntityGroup, ElementRowSnapshot[]>()
        for (const row of list) {
            const group = TYPE_GROUPS[row.type] ?? 'other'
            let bucket = map.get(group)
            if (bucket === undefined) {
                bucket = []
                map.set(group, bucket)
            }
            bucket.push(row)
        }

        const result: ElementTypeGroup[] = []
        for (const group of ENTITY_GROUPS) {
            const bucket = map.get(group)
            if (bucket === undefined || bucket.length === 0) continue
            const groupKey = `${scopeKey}::group:${group}`
            const groupMatched = parentMatched || (hasQuery && labelOf(GROUP_LABELS[group]).toLowerCase().includes(normalizedQuery))
            const items: ElementEntityNode[] = []
            for (const row of bucket) {
                const node = buildEntityNode(row, ancestors, groupMatched)
                if (node !== undefined) items.push(node)
            }
            if (items.length === 0) continue
            collapsibleKeys.push(groupKey)
            result.push({
                key: groupKey,
                group,
                labelKey: GROUP_LABELS[group],
                items,
                totalCount: items.length,
            })
        }
        return result
    }

    const rootGroups = buildTypeGroups(rootRows, 'root', new Set(), false)
    return {groups: rootGroups, collapsibleKeys}
}
