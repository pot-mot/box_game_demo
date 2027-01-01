import {localizePlaceholder, localizeText} from '../../../i18n/dom.ts'
import {createIcon} from '../../../ui/icons/icon.ts'
import {translate} from '../../../i18n/index.ts'
import {BUILDING_RECIPE_IDS} from '../../../entity/building_generator/types/index.ts'
import {recipeLabel} from '../../../entity/building_generator/ui/labels.ts'
import {DEFAULT_TERRAIN_CONFIG} from '../../../entity/terrain/base/validation.ts'
import {DEFAULT_AREA_CONFIG} from '../../../entity/area/validation.ts'
import {AREA_MATERIAL_IDS, AREA_SHAPE_KINDS, type AreaMaterialId, type AreaShapeKind} from '../../../entity/area/constants.ts'
import {SLOPE_BLOCK_MAX_SIZE} from '../../../entity/slope_block/constants.ts'
import type {SurfaceMaterialId} from '../../../render/materials/ids.ts'
import type {BuildingNode, ConnectionNode, DioramaBlueprint, DioramaNode} from '../types.ts'
import {
    AREA_MATERIAL_LABELS,
    NODE_KIND_ICONS,
    NODE_KIND_LABELS,
    SHAPE_LABELS,
    TERRAIN_GENERATORS,
    addButton,
    addRow,
    checkboxInput,
    createSection,
    defaultBuildingConfig,
    defaultId,
    defaultShape,
    materialEntries,
    nodeEntries,
    numberInput,
    selectInput,
    slotsOf,
    textInput,
    yawEntries,
} from './panel_controls.ts'

export interface NodeEditorDeps {
    readonly getDraft: () => DioramaBlueprint | undefined
    readonly getSelectedIndex: () => number
    readonly setSelectedIndex: (index: number) => void
    readonly getFilter: () => string
    readonly setFilter: (value: string) => void
    readonly replaceNodes: (nodes: readonly DioramaNode[]) => void
    readonly patchNode: (index: number, updater: (node: DioramaNode) => DioramaNode) => void
    readonly buildingNodes: () => BuildingNode[]
    readonly rerender: () => void
}

const renderNodeDetail = (parent: HTMLElement, index: number, node: DioramaNode, deps: NodeEditorDeps): void => {
    const detail = document.createElement('div')
    detail.className = 'dc-section'
    parent.appendChild(detail)

    addRow(detail, 'diorama.panel.node_id', textInput(node.nodeId, value => {
        deps.patchNode(index, current => ({...current, nodeId: value}))
        deps.rerender()
    }))
    addRow(detail, 'diorama.panel.yaw', selectInput(yawEntries(), String(node.yawQuarter), value => {
        deps.patchNode(index, current => ({...current, yawQuarter: Number(value)}))
    }))
    addRow(detail, 'panel.x', numberInput(node.position[0], value => {
        deps.patchNode(index, current => {
            const position = [value, current.position[1], current.position[2]] as [number, number, number]
            return {...current, position}
        })
    }, {step: '0.5'}))
    addRow(detail, 'panel.y', numberInput(node.position[1], value => {
        deps.patchNode(index, current => {
            const position = [current.position[0], value, current.position[2]] as [number, number, number]
            return {...current, position}
        })
    }, {step: '0.5'}))
    addRow(detail, 'panel.z', numberInput(node.position[2], value => {
        deps.patchNode(index, current => {
            const position = [current.position[0], current.position[1], value] as [number, number, number]
            return {...current, position}
        })
    }, {step: '0.5'}))

    if (node.kind === 'building') {
        detail.appendChild(createSection('panel.config'))
        addRow(detail, 'panel.recipe', selectInput(
            BUILDING_RECIPE_IDS.map(id => ({value: id, label: () => recipeLabel(id)})),
            node.config.recipe,
            value => {
                deps.patchNode(index, current => current.kind === 'building'
                    ? {...current, config: {...current.config, recipe: value}}
                    : current)
                deps.rerender()
            },
        ))
        addRow(detail, 'panel.seed', numberInput(node.config.seed, value => {
            deps.patchNode(index, current => current.kind === 'building'
                ? {...current, config: {...current.config, seed: Math.trunc(value)}}
                : current)
        }, {step: '1'}))
        detail.appendChild(createSection('panel.size_voxel'))
        addRow(detail, 'panel.x', numberInput(node.config.sizeX, value => {
            deps.patchNode(index, current => current.kind === 'building'
                ? {...current, config: {...current.config, sizeX: Math.max(1, Math.trunc(value))}}
                : current)
        }, {min: '1', step: '1'}))
        addRow(detail, 'panel.y', numberInput(node.config.sizeY, value => {
            deps.patchNode(index, current => current.kind === 'building'
                ? {...current, config: {...current.config, sizeY: Math.max(1, Math.trunc(value))}}
                : current)
        }, {min: '1', step: '1'}))
        addRow(detail, 'panel.z', numberInput(node.config.sizeZ, value => {
            deps.patchNode(index, current => current.kind === 'building'
                ? {...current, config: {...current.config, sizeZ: Math.max(1, Math.trunc(value))}}
                : current)
        }, {min: '1', step: '1'}))
        return
    }

    if (node.kind === 'terrain') {
        detail.appendChild(createSection('diorama.panel.terrain'))
        addRow(detail, 'panel.generator', selectInput(
            TERRAIN_GENERATORS.map(item => ({value: item.id, key: item.key})),
            node.config.generatorId,
            value => {
                deps.patchNode(index, current => current.kind === 'terrain'
                    ? {...current, config: {...current.config, generatorId: value}}
                    : current)
            },
        ))
        addRow(detail, 'panel.grid', numberInput(node.config.gridSize, value => {
            deps.patchNode(index, current => current.kind === 'terrain'
                ? {...current, config: {...current.config, gridSize: Math.max(2, Math.trunc(value))}}
                : current)
        }, {min: '2', step: '1'}))
        addRow(detail, 'panel.cell', numberInput(node.config.cellSize, value => {
            deps.patchNode(index, current => current.kind === 'terrain'
                ? {...current, config: {...current.config, cellSize: Math.max(0.1, value)}}
                : current)
        }, {min: '0.1', step: '0.1'}))
        addRow(detail, 'panel.min', numberInput(node.config.minHeight, value => {
            deps.patchNode(index, current => current.kind === 'terrain'
                ? {...current, config: {...current.config, minHeight: value}}
                : current)
        }, {step: '0.1'}))
        addRow(detail, 'panel.max', numberInput(node.config.maxHeight, value => {
            deps.patchNode(index, current => current.kind === 'terrain'
                ? {...current, config: {...current.config, maxHeight: value}}
                : current)
        }, {step: '0.1'}))
        addRow(detail, 'panel.friction', numberInput(node.config.friction, value => {
            deps.patchNode(index, current => current.kind === 'terrain'
                ? {...current, config: {...current.config, friction: Math.max(0, value)}}
                : current)
        }, {min: '0', step: '0.05'}))
        return
    }

    if (node.kind === 'area') {
        detail.appendChild(createSection('panel.shape'))
        addRow(detail, 'panel.shape_kind', selectInput(
            AREA_SHAPE_KINDS.map(kind => ({value: kind, key: SHAPE_LABELS[kind]})),
            node.config.shape.kind,
            value => {
                deps.patchNode(index, current => current.kind === 'area'
                    ? {...current, config: {...current.config, shape: defaultShape(value as AreaShapeKind)}}
                    : current)
                deps.rerender()
            },
        ))
        addRow(detail, 'panel.material', selectInput(
            AREA_MATERIAL_IDS.map(id => ({value: id, key: AREA_MATERIAL_LABELS[id]})),
            node.config.material,
            value => {
                deps.patchNode(index, current => current.kind === 'area'
                    ? {...current, config: {...current.config, material: value as AreaMaterialId}}
                    : current)
            },
        ))
        if (node.config.shape.kind === 'box') {
            addRow(detail, 'panel.x', numberInput(node.config.shape.width, value => {
                deps.patchNode(index, current => current.kind === 'area' && current.config.shape.kind === 'box'
                    ? {...current, config: {...current.config, shape: {...current.config.shape, width: Math.max(0.1, value)}}}
                    : current)
            }, {min: '0.1', step: '0.1'}))
            addRow(detail, 'panel.y', numberInput(node.config.shape.height, value => {
                deps.patchNode(index, current => current.kind === 'area' && current.config.shape.kind === 'box'
                    ? {...current, config: {...current.config, shape: {...current.config.shape, height: Math.max(0.1, value)}}}
                    : current)
            }, {min: '0.1', step: '0.1'}))
            addRow(detail, 'panel.z', numberInput(node.config.shape.depth, value => {
                deps.patchNode(index, current => current.kind === 'area' && current.config.shape.kind === 'box'
                    ? {...current, config: {...current.config, shape: {...current.config.shape, depth: Math.max(0.1, value)}}}
                    : current)
            }, {min: '0.1', step: '0.1'}))
        } else {
            addRow(detail, 'panel.radius', numberInput(node.config.shape.radius, value => {
                deps.patchNode(index, current => current.kind === 'area' && current.config.shape.kind !== 'box'
                    ? {...current, config: {...current.config, shape: {...current.config.shape, radius: Math.max(0.1, value)}}}
                    : current)
            }, {min: '0.1', step: '0.1'}))
            if (node.config.shape.kind === 'cylinder') {
                addRow(detail, 'panel.height', numberInput(node.config.shape.height, value => {
                    deps.patchNode(index, current => current.kind === 'area' && current.config.shape.kind === 'cylinder'
                        ? {...current, config: {...current.config, shape: {...current.config.shape, height: Math.max(0.1, value)}}}
                        : current)
                }, {min: '0.1', step: '0.1'}))
            }
        }
        return
    }

    if (node.kind === 'connection') {
        detail.appendChild(createSection('panel.config'))
        const candidates = deps.buildingNodes()
        const fromNode = candidates.find(item => item.nodeId === node.fromNodeId) ?? candidates[0]
        const toNode = candidates.find(item => item.nodeId === node.toNodeId) ?? candidates[1] ?? candidates[0]
        addRow(detail, 'diorama.panel.connection_kind', selectInput([
            {value: 'corridor', key: 'diorama.panel.corridor'},
            {value: 'stairs', key: 'diorama.panel.stairs'},
        ], node.connectionKind, value => {
            deps.patchNode(index, current => current.kind === 'connection'
                ? {...current, connectionKind: value as ConnectionNode['connectionKind']}
                : current)
            deps.rerender()
        }))
        addRow(detail, 'diorama.panel.from_node', selectInput(nodeEntries(candidates), fromNode?.nodeId ?? '', value => {
            const target = candidates.find(item => item.nodeId === value)
            deps.patchNode(index, current => current.kind === 'connection'
                ? {...current, fromNodeId: value, fromSlotId: target === undefined ? '' : slotsOf(target)[0]?.value ?? ''}
                : current)
            deps.rerender()
        }))
        addRow(detail, 'diorama.panel.from_slot', selectInput(
            fromNode === undefined ? [] : slotsOf(fromNode),
            node.fromSlotId,
            value => {
                deps.patchNode(index, current => current.kind === 'connection' ? {...current, fromSlotId: value} : current)
            },
        ))
        addRow(detail, 'diorama.panel.to_node', selectInput(nodeEntries(candidates), toNode?.nodeId ?? '', value => {
            const target = candidates.find(item => item.nodeId === value)
            deps.patchNode(index, current => current.kind === 'connection'
                ? {...current, toNodeId: value, toSlotId: target === undefined ? '' : slotsOf(target)[0]?.value ?? ''}
                : current)
            deps.rerender()
        }))
        addRow(detail, 'diorama.panel.to_slot', selectInput(
            toNode === undefined ? [] : slotsOf(toNode),
            node.toSlotId,
            value => {
                deps.patchNode(index, current => current.kind === 'connection' ? {...current, toSlotId: value} : current)
            },
        ))
        addRow(detail, 'diorama.panel.host_node', selectInput(
            nodeEntries(candidates),
            node.hostNodeId ?? node.fromNodeId,
            value => {
                deps.patchNode(index, current => current.kind === 'connection' ? {...current, hostNodeId: value} : current)
            },
        ))
        addRow(detail, 'panel.material', selectInput(materialEntries(), node.material, value => {
            deps.patchNode(index, current => current.kind === 'connection'
                ? {...current, material: value as ConnectionNode['material']}
                : current)
        }))
        addRow(detail, 'diorama.panel.width', numberInput(node.width ?? 2, value => {
            deps.patchNode(index, current => current.kind === 'connection'
                ? {...current, width: Math.max(1, value)}
                : current)
        }, {min: '1', step: '1'}))
        const railingRow = document.createElement('label')
        railingRow.className = 'dc-label'
        localizeText(railingRow, 'diorama.panel.railing')
        railingRow.appendChild(checkboxInput(node.railing ?? true, checked => {
            deps.patchNode(index, current => current.kind === 'connection' ? {...current, railing: checked} : current)
        }))
        detail.appendChild(railingRow)
        return
    }

    if (node.kind === 'slope_block') {
        detail.appendChild(createSection('panel.config'))
        addRow(detail, 'panel.height', numberInput(node.config.size, value => {
            deps.patchNode(index, current => current.kind === 'slope_block'
                ? {...current, config: {
                    ...current.config,
                    width: current.config.width ?? current.config.size,
                    size: Math.max(1, Math.min(SLOPE_BLOCK_MAX_SIZE, Math.trunc(value))),
                }}
                : current)
        }, {min: '1', max: String(SLOPE_BLOCK_MAX_SIZE), step: '1'}))
        addRow(detail, 'diorama.panel.width', numberInput(node.config.width ?? node.config.size, value => {
            deps.patchNode(index, current => current.kind === 'slope_block'
                ? {...current, config: {...current.config, width: Math.max(1, Math.min(SLOPE_BLOCK_MAX_SIZE, Math.trunc(value)))}}
                : current)
        }, {min: '1', max: String(SLOPE_BLOCK_MAX_SIZE), step: '1'}))
        addRow(detail, 'entity.slope_axis', selectInput([
            {value: 'x', key: 'panel.x'},
            {value: 'z', key: 'panel.z'},
        ], node.config.axis, value => {
            deps.patchNode(index, current => current.kind === 'slope_block'
                ? {...current, config: {...current.config, axis: value === 'z' ? 'z' : 'x'}}
                : current)
        }))
        addRow(detail, 'panel.material', selectInput(materialEntries(), node.config.material, value => {
            deps.patchNode(index, current => current.kind === 'slope_block'
                ? {...current, config: {...current.config, material: value as SurfaceMaterialId}}
                : current)
        }))
        return
    }

    detail.appendChild(createSection('diorama.panel.group_note'))
}

export const renderNodesEditor = (parent: HTMLElement, deps: NodeEditorDeps): void => {
    parent.replaceChildren()
    const draft = deps.getDraft()
    if (draft === undefined) return

    const toolbar = document.createElement('div')
    toolbar.className = 'dc-row diorama-toolbar'
    parent.appendChild(toolbar)
    const addNode = (kind: 'building' | 'terrain' | 'area'): void => {
        const blueprint = deps.getDraft()
        if (blueprint === undefined) return
        const nodeId = defaultId(kind, new Set(blueprint.nodes.map(node => node.nodeId)))
        const node: DioramaNode = kind === 'building'
            ? {kind, nodeId, position: [0, 0, 0], yawQuarter: 0, config: defaultBuildingConfig()}
            : kind === 'terrain'
                ? {kind, nodeId, position: [0, 0, 0], yawQuarter: 0, config: structuredClone(DEFAULT_TERRAIN_CONFIG)}
                : {kind, nodeId, position: [0, 0, 0], yawQuarter: 0, config: structuredClone(DEFAULT_AREA_CONFIG)}
        deps.replaceNodes([...blueprint.nodes, node])
        deps.setSelectedIndex(blueprint.nodes.length)
        deps.rerender()
    }
    addButton(toolbar, 'diorama.panel.add_building', () => addNode('building'), 'diorama-add-building', NODE_KIND_ICONS.building)
    addButton(toolbar, 'diorama.panel.add_terrain', () => addNode('terrain'), 'diorama-add-terrain', NODE_KIND_ICONS.terrain)
    addButton(toolbar, 'diorama.panel.add_area', () => addNode('area'), 'diorama-add-area', NODE_KIND_ICONS.area)
    addButton(toolbar, 'diorama.panel.add_connection', () => {
        const blueprint = deps.getDraft()
        if (blueprint === undefined) return
        const candidates = deps.buildingNodes()
        if (candidates.length < 2) return
        const from = candidates[0]!
        const to = candidates[1]!
        const node: ConnectionNode = {
            kind: 'connection',
            nodeId: defaultId('connection', new Set(blueprint.nodes.map(n => n.nodeId))),
            position: [0, 0, 0],
            yawQuarter: 0,
            connectionKind: 'corridor',
            fromNodeId: from.nodeId,
            fromSlotId: slotsOf(from)[0]?.value ?? '',
            toNodeId: to.nodeId,
            toSlotId: slotsOf(to)[0]?.value ?? '',
            hostNodeId: from.nodeId,
            material: 'wood',
            width: 2,
            railing: true,
        }
        deps.replaceNodes([...blueprint.nodes, node])
        deps.setSelectedIndex(blueprint.nodes.length)
        deps.rerender()
    }, 'diorama-add-connection', NODE_KIND_ICONS.connection)

    const filterInput = document.createElement('input')
    filterInput.type = 'search'
    filterInput.className = 'dc-input diorama-filter'
    filterInput.id = 'diorama-node-filter'
    localizePlaceholder(filterInput, 'diorama.panel.filter_nodes')
    filterInput.value = deps.getFilter()
    parent.appendChild(filterInput)

    const list = document.createElement('div')
    list.className = 'dc-list dc-scroll diorama-item-list'
    parent.appendChild(list)

    const renderListItems = (): void => {
        list.replaceChildren()
        const query = deps.getFilter().trim().toLowerCase()
        const selectedIndex = deps.getSelectedIndex()
        draft.nodes.forEach((node, index) => {
            const label = `${translate(NODE_KIND_LABELS[node.kind])} ${node.nodeId}`
            if (query.length > 0 && !label.toLowerCase().includes(query) && !node.kind.toLowerCase().includes(query)) {
                return
            }
            const row = document.createElement('div')
            row.className = 'dc-list-row'
            row.dataset.nodeIndex = String(index)
            if (index === selectedIndex) row.classList.add('is-selected')
            const text = document.createElement('span')
            text.textContent = label
            row.append(createIcon(NODE_KIND_ICONS[node.kind], {size: 'sm'}), text)
            row.addEventListener('click', () => {
                deps.setSelectedIndex(index)
                deps.rerender()
            })
            list.appendChild(row)
        })
    }

    filterInput.addEventListener('input', () => {
        deps.setFilter(filterInput.value)
        renderListItems()
    })
    renderListItems()

    const actionRow = document.createElement('div')
    actionRow.className = 'dc-row'
    parent.appendChild(actionRow)
    addButton(actionRow, 'common.remove', () => {
        const currentDraft = deps.getDraft()
        const selectedIndex = deps.getSelectedIndex()
        if (currentDraft === undefined || selectedIndex < 0) return
        deps.replaceNodes(currentDraft.nodes.filter((_, index) => index !== selectedIndex))
        deps.setSelectedIndex(Math.min(selectedIndex, (deps.getDraft()?.nodes.length ?? 0) - 1))
        deps.rerender()
    }, 'diorama-remove-node')

    const selectedNode = draft.nodes[deps.getSelectedIndex()]
    if (selectedNode !== undefined) renderNodeDetail(parent, deps.getSelectedIndex(), selectedNode, deps)
}
