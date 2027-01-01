import {movementDefaults} from '../../../character/movement.ts'
import {localizePlaceholder, localizeText} from '../../../i18n/dom.ts'
import {createIcon} from '../../../ui/icons/icon.ts'
import {translate} from '../../../i18n/index.ts'
import type {BuildingPropKind} from '../../../entity/building_generator/props/kinds.ts'
import {DEFAULT_BOX_CONFIG} from '../../../entity/box/validation.ts'
import {INTERACTABLE_KINDS, INTERACTABLE_LABELS, type InteractableKind} from '../../../entity/interactable/kinds.ts'
import {defaultInteractableConfig} from '../../../entity/interactable/constants.ts'
import type {BuildingNode, DioramaBlueprint, PopulationRule} from '../types.ts'
import {
    COMBAT_OPTIONS,
    ORIGIN_OPTIONS,
    PEACE_OPTIONS,
    PLACEMENT_LABELS,
    RULE_KIND_ICONS,
    RULE_KIND_LABELS,
    TENDENCY_OPTIONS,
    addButton,
    addRow,
    checkboxInput,
    createSection,
    defaultCharacterConfig,
    defaultId,
    materialEntries,
    nodeEntries,
    numberInput,
    propEntries,
    selectInput,
    slotsOf,
    textInput,
    yawEntries,
} from './panel_controls.ts'

export interface PopulationEditorDeps {
    readonly getDraft: () => DioramaBlueprint | undefined
    readonly getSelectedIndex: () => number
    readonly setSelectedIndex: (index: number) => void
    readonly getFilter: () => string
    readonly setFilter: (value: string) => void
    readonly replaceRules: (rules: readonly PopulationRule[]) => void
    readonly patchRule: (index: number, updater: (rule: PopulationRule) => PopulationRule) => void
    readonly buildingNodes: () => BuildingNode[]
    readonly rerender: () => void
}

const renderRuleDetail = (parent: HTMLElement, index: number, rule: PopulationRule, deps: PopulationEditorDeps): void => {
    const detail = document.createElement('div')
    detail.className = 'dc-section'
    parent.appendChild(detail)

    addRow(detail, 'diorama.panel.rule_id', textInput(rule.id, value => {
        deps.patchRule(index, current => ({...current, id: value}))
        deps.rerender()
    }))
    addRow(detail, 'diorama.panel.zone', selectInput([
        {value: '', key: 'diorama.panel.root'},
        ...nodeEntries(deps.getDraft()?.nodes ?? []),
    ], rule.zoneId, value => {
        deps.patchRule(index, current => ({...current, zoneId: value}))
        deps.rerender()
    }))
    addRow(detail, 'diorama.panel.placement', selectInput(
        (['ground', 'roof', 'interior', 'anchor'] as const).map(value => ({value, key: PLACEMENT_LABELS[value]})),
        rule.placement,
        value => {
            deps.patchRule(index, current => ({
                ...current,
                placement: value as PopulationRule['placement'],
                anchorNodeId: value === 'ground' ? undefined : current.anchorNodeId,
                anchorSlotId: value === 'ground' ? undefined : current.anchorSlotId,
            }))
            deps.rerender()
        },
    ))
    addRow(detail, 'diorama.panel.count', numberInput(rule.count ?? 1, value => {
        deps.patchRule(index, current => ({...current, count: Math.max(1, Math.trunc(value))}))
    }, {min: '1', step: '1'}))
    addRow(detail, 'diorama.panel.spacing', numberInput(rule.minSpacing ?? 1.5, value => {
        deps.patchRule(index, current => ({...current, minSpacing: Math.max(0, value)}))
    }, {min: '0', step: '0.5'}))

    if (rule.placement !== 'ground') {
        const candidates = deps.buildingNodes()
        addRow(detail, 'diorama.panel.anchor_node', selectInput([
            {value: '', key: 'diorama.panel.auto'},
            ...nodeEntries(candidates),
        ], rule.anchorNodeId ?? '', value => {
            const target = candidates.find(node => node.nodeId === value)
            deps.patchRule(index, current => ({
                ...current,
                anchorNodeId: value === '' ? undefined : value,
                anchorSlotId: value === '' || target?.kind !== 'building'
                    ? undefined
                    : slotsOf(target)[0]?.value,
            }))
            deps.rerender()
        }))
        const anchorNode = candidates.find(node => node.nodeId === rule.anchorNodeId)
        addRow(detail, 'diorama.panel.anchor_slot', selectInput(
            anchorNode?.kind === 'building' ? slotsOf(anchorNode) : [],
            rule.anchorSlotId ?? '',
            value => {
                deps.patchRule(index, current => ({...current, anchorSlotId: value === '' ? undefined : value}))
            },
        ))
    }

    switch (rule.kind) {
        case 'box': {
            detail.appendChild(createSection('panel.size'))
            addRow(detail, 'panel.x', numberInput(rule.config.width, value => {
                deps.patchRule(index, current => current.kind === 'box'
                    ? {...current, config: {...current.config, width: Math.max(0.1, value)}}
                    : current)
            }, {min: '0.1', step: '0.1'}))
            addRow(detail, 'panel.y', numberInput(rule.config.height, value => {
                deps.patchRule(index, current => current.kind === 'box'
                    ? {...current, config: {...current.config, height: Math.max(0.1, value)}}
                    : current)
            }, {min: '0.1', step: '0.1'}))
            addRow(detail, 'panel.z', numberInput(rule.config.depth, value => {
                deps.patchRule(index, current => current.kind === 'box'
                    ? {...current, config: {...current.config, depth: Math.max(0.1, value)}}
                    : current)
            }, {min: '0.1', step: '0.1'}))
            addRow(detail, 'panel.material', selectInput(materialEntries(), rule.config.material, value => {
                deps.patchRule(index, current => current.kind === 'box'
                    ? {...current, config: {...current.config, material: value as typeof current.config.material}}
                    : current)
            }))
            addRow(detail, 'diorama.panel.mass', numberInput(rule.config.mass, value => {
                deps.patchRule(index, current => current.kind === 'box'
                    ? {...current, config: {...current.config, mass: Math.max(0, value)}}
                    : current)
            }, {min: '0', step: '0.1'}))
            addRow(detail, 'panel.friction', numberInput(rule.config.friction, value => {
                deps.patchRule(index, current => current.kind === 'box'
                    ? {...current, config: {...current.config, friction: Math.max(0, value)}}
                    : current)
            }, {min: '0', step: '0.05'}))
            return
        }
        case 'item': {
            addRow(detail, 'diorama.panel.def_id', textInput(rule.defId, value => {
                deps.patchRule(index, current => current.kind === 'item' ? {...current, defId: value} : current)
            }))
            addRow(detail, 'diorama.panel.count_per_spawn', numberInput(rule.countPerSpawn ?? 1, value => {
                deps.patchRule(index, current => current.kind === 'item'
                    ? {...current, countPerSpawn: Math.max(1, Math.trunc(value))}
                    : current)
            }, {min: '1', step: '1'}))
            return
        }
        case 'interactable': {
            const config = rule.config
            detail.appendChild(createSection('entity.params'))
            addRow(detail, 'entity.kind', selectInput(
                INTERACTABLE_KINDS.map(kind => ({value: kind, key: INTERACTABLE_LABELS[kind]})),
                config.kind,
                value => {
                    const kind = value as InteractableKind
                    deps.patchRule(index, current => {
                        if (current.kind !== 'interactable') return current
                        const next = defaultInteractableConfig(kind)
                        next.material = current.config.material
                        next.size = [...current.config.size] as [number, number, number]
                        next.channel = current.config.channel
                        return {...current, config: next}
                    })
                    deps.rerender()
                },
            ))
            addRow(detail, 'panel.material', selectInput(materialEntries(), config.material, value => {
                deps.patchRule(index, current => current.kind === 'interactable'
                    ? {...current, config: {...current.config, material: value as typeof current.config.material}}
                    : current)
            }))
            addRow(detail, 'entity.channel', textInput(config.channel, value => {
                deps.patchRule(index, current => current.kind === 'interactable'
                    ? {...current, config: {...current.config, channel: value}}
                    : current)
            }))
            addRow(detail, 'panel.x', numberInput(config.size[0], value => {
                deps.patchRule(index, current => current.kind === 'interactable'
                    ? {...current, config: {...current.config, size: [Math.max(0.1, value), current.config.size[1], current.config.size[2]]}}
                    : current)
            }, {min: '0.1', step: '0.1'}))
            addRow(detail, 'panel.y', numberInput(config.size[1], value => {
                deps.patchRule(index, current => current.kind === 'interactable'
                    ? {...current, config: {...current.config, size: [current.config.size[0], Math.max(0.1, value), current.config.size[2]]}}
                    : current)
            }, {min: '0.1', step: '0.1'}))
            addRow(detail, 'panel.z', numberInput(config.size[2], value => {
                deps.patchRule(index, current => current.kind === 'interactable'
                    ? {...current, config: {...current.config, size: [current.config.size[0], current.config.size[1], Math.max(0.1, value)]}}
                    : current)
            }, {min: '0.1', step: '0.1'}))

            if (config.kind === 'save_point' || config.kind === 'teleport') {
                addRow(detail, 'entity.name', textInput(config.name, value => {
                    deps.patchRule(index, current => current.kind === 'interactable' &&
                        (current.config.kind === 'save_point' || current.config.kind === 'teleport')
                        ? {...current, config: {...current.config, name: value}}
                        : current)
                }))
            } else if (config.kind === 'switch') {
                addRow(detail, 'entity.switch_mode', selectInput([
                    {value: 'toggle', key: 'entity.mode.toggle'},
                    {value: 'momentary', key: 'entity.mode.momentary'},
                ], config.mode, value => {
                    deps.patchRule(index, current => current.kind === 'interactable' && current.config.kind === 'switch'
                        ? {...current, config: {...current.config, mode: value as 'toggle' | 'momentary'}}
                        : current)
                }))
            } else if (config.kind === 'push_door_single' || config.kind === 'push_door_double') {
                addRow(detail, 'diorama.panel.yaw', selectInput(yawEntries(), String(config.hingeQuarter), value => {
                    deps.patchRule(index, current => current.kind === 'interactable' &&
                        (current.config.kind === 'push_door_single' || current.config.kind === 'push_door_double')
                        ? {...current, config: {...current.config, hingeQuarter: Number(value)}}
                        : current)
                }))
            } else if (config.kind === 'gate' || config.kind === 'elevator') {
                addRow(detail, 'entity.travel', numberInput(config.travel, value => {
                    deps.patchRule(index, current => current.kind === 'interactable' &&
                        (current.config.kind === 'gate' || current.config.kind === 'elevator')
                        ? {...current, config: {...current.config, travel: Math.max(0, value)}}
                        : current)
                }, {min: '0', step: '0.1'}))
                addRow(detail, 'entity.speed', numberInput(config.speed, value => {
                    deps.patchRule(index, current => current.kind === 'interactable' &&
                        (current.config.kind === 'gate' || current.config.kind === 'elevator')
                        ? {...current, config: {...current.config, speed: Math.max(0.1, value)}}
                        : current)
                }, {min: '0.1', step: '0.1'}))
            } else if (config.kind === 'chest') {
                addRow(detail, 'diorama.panel.capacity', numberInput(config.capacity, value => {
                    deps.patchRule(index, current => current.kind === 'interactable' && current.config.kind === 'chest'
                        ? {...current, config: {...current.config, capacity: Math.max(1, Math.trunc(value))}}
                        : current)
                }, {min: '1', step: '1'}))
            } else if (config.kind === 'breakable') {
                addRow(detail, 'panel.health', numberInput(config.health, value => {
                    deps.patchRule(index, current => current.kind === 'interactable' && current.config.kind === 'breakable'
                        ? {...current, config: {...current.config, health: Math.max(1, value)}}
                        : current)
                }, {min: '1', step: '1'}))
            }
            return
        }
        case 'decor': {
            addRow(detail, 'diorama.panel.prop_kind', selectInput(
                propEntries(),
                rule.propKind,
                value => {
                    deps.patchRule(index, current => current.kind === 'decor'
                        ? {...current, propKind: value as BuildingPropKind}
                        : current)
                },
            ))
            addRow(detail, 'panel.material', selectInput(materialEntries(), rule.material, value => {
                deps.patchRule(index, current => current.kind === 'decor'
                    ? {...current, material: value as typeof current.material}
                    : current)
            }))
            addRow(detail, 'diorama.panel.yaw', selectInput(yawEntries(), String(rule.yawQuarter ?? 0), value => {
                deps.patchRule(index, current => current.kind === 'decor'
                    ? {...current, yawQuarter: Number(value)}
                    : current)
            }))
            return
        }
        case 'character': {
            detail.appendChild(createSection('diorama.rule.character'))
            addRow(detail, 'diorama.panel.body_form', textInput(rule.config.bodyFormId ?? 'humanoid', value => {
                deps.patchRule(index, current => current.kind === 'character'
                    ? {...current, config: {...current.config, ...movementDefaults(value), bodyFormId: value === '' ? undefined : value}}
                    : current)
            }))
            addRow(detail, 'diorama.panel.scale', numberInput(rule.config.scale, value => {
                deps.patchRule(index, current => current.kind === 'character'
                    ? {...current, config: {...current.config, scale: Math.max(0.1, value)}}
                    : current)
            }, {min: '0.1', step: '0.1'}))
            addRow(detail, 'panel.faction', numberInput(rule.config.faction, value => {
                deps.patchRule(index, current => current.kind === 'character'
                    ? {...current, config: {...current.config, faction: Math.trunc(value)}}
                    : current)
            }, {step: '1'}))
            const playerRow = document.createElement('label')
            playerRow.className = 'dc-label'
            localizeText(playerRow, 'character.mark_player')
            playerRow.appendChild(checkboxInput(rule.config.isPlayer, checked => {
                deps.patchRule(index, current => current.kind === 'character'
                    ? {...current, config: {...current.config, isPlayer: checked}}
                    : current)
            }))
            detail.appendChild(playerRow)

            // 战斗与移动参数收纳到可折叠区块，减少角色规则单页长度
            const combatGroup = document.createElement('details')
            combatGroup.className = 'dc-section diorama-fold'
            combatGroup.open = true
            const combatSummary = document.createElement('summary')
            combatSummary.className = 'dc-label diorama-fold__summary'
            localizeText(combatSummary, 'diorama.panel.character_combat')
            combatGroup.appendChild(combatSummary)
            addRow(combatGroup, 'panel.health', numberInput(rule.config.maxHealth, value => {
                deps.patchRule(index, current => current.kind === 'character'
                    ? {...current, config: {...current.config, maxHealth: Math.max(1, value)}}
                    : current)
            }, {min: '1', step: '1'}))
            addRow(combatGroup, 'character.base_move_speed', numberInput(rule.config.speed, value => {
                deps.patchRule(index, current => current.kind === 'character'
                    ? {...current, config: {...current.config, speed: Math.max(0.1, value)}}
                    : current)
            }, {min: '0.1', step: '0.1'}))
            addRow(combatGroup, 'character.base_sprint_speed', numberInput(rule.config.sprintSpeed ?? movementDefaults(rule.config.bodyFormId).sprintSpeed, value => {
                deps.patchRule(index, current => current.kind === 'character'
                    ? {...current, config: {...current.config, sprintSpeed: Math.max(0.1, value)}}
                    : current)
            }, {min: '0.1', step: '0.1'}))
            addRow(combatGroup, 'character.base_jump_height', numberInput(rule.config.jumpHeight, value => {
                deps.patchRule(index, current => current.kind === 'character'
                    ? {...current, config: {...current.config, jumpHeight: Math.max(0.1, value)}}
                    : current)
            }, {min: '0.1', step: '0.1'}))
            detail.appendChild(combatGroup)

            const aiGroup = document.createElement('details')
            aiGroup.className = 'dc-section diorama-fold'
            const aiSummary = document.createElement('summary')
            aiSummary.className = 'dc-label diorama-fold__summary'
            localizeText(aiSummary, 'diorama.panel.character_ai')
            aiGroup.appendChild(aiSummary)
            addRow(aiGroup, 'character.ai_tendency', selectInput(
                TENDENCY_OPTIONS,
                rule.config.tendency.tendencyId,
                value => {
                    deps.patchRule(index, current => current.kind === 'character'
                        ? {
                            ...current,
                            config: {
                                ...current.config,
                                tendency: {
                                    ...current.config.tendency,
                                    tendencyId: value as typeof current.config.tendency.tendencyId,
                                },
                            },
                        }
                        : current)
                },
            ))
            addRow(aiGroup, 'character.peace_label', selectInput(
                PEACE_OPTIONS,
                rule.config.peaceStrategy ?? 'patrol',
                value => {
                    deps.patchRule(index, current => current.kind === 'character'
                        ? {...current, config: {...current.config, peaceStrategy: value as 'patrol' | 'build'}}
                        : current)
                },
            ))
            addRow(aiGroup, 'character.combat_label', selectInput(
                COMBAT_OPTIONS,
                rule.config.combatStrategy ?? 'tactical',
                value => {
                    deps.patchRule(index, current => current.kind === 'character'
                        ? {...current, config: {...current.config, combatStrategy: value as 'tactical' | 'aggressive' | 'cowardly'}}
                        : current)
                },
            ))
            addRow(aiGroup, 'character.origin_label', selectInput(
                ORIGIN_OPTIONS,
                rule.config.originStrategy ?? 'resident',
                value => {
                    deps.patchRule(index, current => current.kind === 'character'
                        ? {...current, config: {...current.config, originStrategy: value as 'resident' | 'fighter' | 'hunter' | 'roamer'}}
                        : current)
                },
            ))
            detail.appendChild(aiGroup)
            return
        }
    }
}

export const renderPopulationEditor = (parent: HTMLElement, deps: PopulationEditorDeps): void => {
    parent.replaceChildren()
    const draft = deps.getDraft()
    if (draft === undefined) return

    const toolbar = document.createElement('div')
    toolbar.className = 'dc-row diorama-toolbar'
    parent.appendChild(toolbar)

    const addRule = (kind: PopulationRule['kind']): void => {
        const blueprint = deps.getDraft()
        if (blueprint === undefined) return
        const id = defaultId(kind, new Set(blueprint.population.map(rule => rule.id)))
        const base = {id, zoneId: '', placement: 'ground' as const, count: 1, minSpacing: 1.5}
        const rule: PopulationRule = kind === 'box'
            ? {...base, kind, config: structuredClone(DEFAULT_BOX_CONFIG)}
            : kind === 'item'
                ? {...base, kind, defId: 'material_stone', countPerSpawn: 1}
                : kind === 'interactable'
                    ? {...base, kind, config: defaultInteractableConfig('chest')}
                    : kind === 'decor'
                        ? {...base, kind, propKind: 'lantern', material: 'wood', yawQuarter: 0}
                        : {...base, kind, config: defaultCharacterConfig()}
        deps.replaceRules([...blueprint.population, rule])
        deps.setSelectedIndex(blueprint.population.length)
        deps.rerender()
    }
    addButton(toolbar, 'diorama.panel.add_box', () => addRule('box'), 'diorama-add-box', RULE_KIND_ICONS.box)
    addButton(toolbar, 'diorama.panel.add_item', () => addRule('item'), 'diorama-add-item', RULE_KIND_ICONS.item)
    addButton(toolbar, 'diorama.panel.add_interactable', () => addRule('interactable'), 'diorama-add-interactable', RULE_KIND_ICONS.interactable)
    addButton(toolbar, 'diorama.panel.add_decor', () => addRule('decor'), 'diorama-add-decor', RULE_KIND_ICONS.decor)
    addButton(toolbar, 'diorama.panel.add_character', () => addRule('character'), 'diorama-add-character', RULE_KIND_ICONS.character)

    const filterInput = document.createElement('input')
    filterInput.type = 'search'
    filterInput.className = 'dc-input diorama-filter'
    filterInput.id = 'diorama-rule-filter'
    localizePlaceholder(filterInput, 'diorama.panel.filter_rules')
    filterInput.value = deps.getFilter()
    parent.appendChild(filterInput)

    const list = document.createElement('div')
    list.className = 'dc-list dc-scroll diorama-item-list'
    parent.appendChild(list)

    const renderListItems = (): void => {
        list.replaceChildren()
        const query = deps.getFilter().trim().toLowerCase()
        const selectedIndex = deps.getSelectedIndex()
        draft.population.forEach((rule, index) => {
            const label = `${translate(RULE_KIND_LABELS[rule.kind])} ${rule.id}`
            if (
                query.length > 0 &&
                !label.toLowerCase().includes(query) &&
                !rule.zoneId.toLowerCase().includes(query) &&
                !rule.kind.toLowerCase().includes(query)
            ) {
                return
            }
            const row = document.createElement('div')
            row.className = 'dc-list-row'
            row.dataset.ruleIndex = String(index)
            if (index === selectedIndex) row.classList.add('is-selected')
            const text = document.createElement('span')
            text.textContent = label
            row.append(createIcon(RULE_KIND_ICONS[rule.kind], {size: 'sm'}), text)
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
        deps.replaceRules(currentDraft.population.filter((_, index) => index !== selectedIndex))
        deps.setSelectedIndex(Math.min(selectedIndex, (deps.getDraft()?.population.length ?? 0) - 1))
        deps.rerender()
    }, 'diorama-remove-rule')

    const selectedRule = draft.population[deps.getSelectedIndex()]
    if (selectedRule !== undefined) renderRuleDetail(parent, deps.getSelectedIndex(), selectedRule, deps)
}
