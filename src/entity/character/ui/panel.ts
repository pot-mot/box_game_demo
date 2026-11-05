import type {PanelContext} from '../../box/base/ui/index.ts'
import type {CharacterEntitySystem} from '../physics/world.ts'
import type {CharacterConfig, CharacterEntity} from '../../../character/types.ts'
import type {AttackConfig} from '../../../character/archetypes.ts'
import type {TendencyConfig, TendencyId} from '../../../character/faction.ts'
import {createLabeledNumberInput} from '../../../ui/components/number_input.ts'
import {createSection} from '../../../ui/components/section.ts'
import {createButtonRow} from '../../../ui/components/button_row.ts'
import {createEntityPanel} from '../../../ui/components/entity_panel.ts'
import {createIcon} from '../../../ui/icons/icon.ts'
import type {WeaponConfig, WeaponType} from '../../../character/weapon/catalog.ts'
import {findWeaponLike, weaponAttacksOf, weaponDisplayName, weaponsOfForm} from '../../../character/weapon/catalog.ts'
import {createWeaponRuntime, type WeaponRuntime} from '../../../character/weapon/weapon_runtime.ts'
import {resolveAttackModules} from '../../../character/combat/attack_modules.ts'
import {HANDEDNESS, HANDEDNESS_LABELS, isHandedness} from '../../../character/handedness.ts'
import type {RangedWeaponConfig} from '../../../character/weapon/ranged_weapon.ts'
import type {ChargeTuning} from '../../../character/weapon/charge_tuning.ts'
import {chainOf, segmentDisplayName, type WeaponAttacks} from '../../../character/weapon/attack_chain.ts'
import {equipBodyPartLabelKey} from '../../../character/equipment/types.ts'
import {armorPiecesOfSlot, armorPieceDisplayName, attackTermsOf, defenseTermsOf, findArmorPreset, findLimbPreset, limbPiecesOfSlot, moveSpeedTermsOf, pieceAllowedForBodyForm, poiseTermsOf, resolveArmorLoadout, resolveLimbLoadout, staminaDrainTermsOf, staminaEntryTermsOf, staminaRegenTermsOf, type StatTerm} from '../../../character/armor/catalog.ts'
import type {ArmorLoadout, ArmorPieceConfig, LimbLoadout, LimbPieceConfig} from '../../../character/armor/types.ts'
import type {DefenseProfile} from '../../../character/combat/defense.ts'
import type {DamageType, DamageTypeProfile} from '../../../character/combat/damage_type.ts'
import {DAMAGE_TYPE_LABELS} from '../../../character/combat/damage_type.ts'
import {isPeaceSubStrategy, isCombatSubStrategy, isOriginSubStrategy, PEACE_SUB_STRATEGIES, ORIGIN_SUB_STRATEGIES, type BoxSpawnEntry, type OriginSubStrategy} from '../../../character/ai_strategy/types.ts'
import {BOX_PRESET_IDS, isBoxPresetId, type BoxPresetId} from '../../../types/boxPreset.ts'
import type {LockPointConfig} from '../../../character/lock_point.ts'
import {resolveStaminaConfig} from '../../../character/stamina/runtime.ts'
import {
    DEFAULT_STAMINA_DRAIN_PER_SEC,
    DEFAULT_STAMINA_ENTRY_COST,
    DEFAULT_STAMINA_MAX,
    DEFAULT_STAMINA_REGEN_DELAY,
    DEFAULT_STAMINA_REGEN_PER_SEC,
} from '../../../character/stamina/constants.ts'
import type {StaminaConfig, StaminaDrainState, StaminaEntryAction} from '../../../character/stamina/types.ts'
import {CHARACTER_JOINT_IDS} from '../body_form/humanoid/skeleton_animation/clips/base_clips.ts'
import {buildCharacterSkeletonDefinition, humanoidJointDisplayName} from '../body_form/humanoid/skeleton/skeleton.ts'
import {BODY_FORM_IDS, BODY_FORMS, bodyFormOf, type BodyForm} from '../body_form/index.ts'
import {humanoidBodyStateOf} from '../body_form/humanoid/state/body_state.ts'
import {translate, type StringLocaleKey} from '../../../i18n/index.ts'
import {localizeText, localizeTitle, appendLocalizedText, localizeApply} from '../../../i18n/dom.ts'

/** 锁定点下拉关节选项：骨架定义关节名 + 关节 id（名称随语言切换重译） */
const JOINT_LOCK_POINT_OPTIONS: ReadonlyArray<{readonly id: string; readonly name: string}> = (() => {
    const names = new Map(buildCharacterSkeletonDefinition().joints.map(joint => [joint.id, joint.name]))
    return CHARACTER_JOINT_IDS.map(id => ({id, name: names.get(id) ?? id}))
})()

/** 锁定点偏移输入标签（X / Y / Z） */
const OFFSET_AXIS_LABELS: readonly StringLocaleKey[] = ['panel.x', 'panel.y', 'panel.z']
/** 新增锁定点的默认关节（髋部：接近身体中心，便于调整） */
const LOCK_POINT_DEFAULT_JOINT = 'spine'

/** 建造配置的箱型预设显示名键 */
const BOX_PRESET_LABEL_KEYS: Record<BoxPresetId, StringLocaleKey> = {
    common: 'character.preset.common',
    destructible: 'character.preset.destructible',
    burning: 'character.preset.burning',
    magnet: 'character.preset.magnet',
    elastic: 'character.preset.elastic',
}

/** 预设标识 → 本地化显示名（非法标识原样回显） */
const presetDisplayName = (preset: string): string =>
    isBoxPresetId(preset) ? translate(BOX_PRESET_LABEL_KEYS[preset]) : preset

/** 锁定点编辑缓存行（偏移为输入框原值字符串，Apply 时解析） */
interface LockPointEditRow {
    jointId: string
    offset: [string, string, string]
}

/** 下拉项：武器 id（option.value）+ 所属类型（option.dataset.weaponType，用于收窄类型） */
interface WeaponOption {
    readonly id: string
    readonly type: WeaponType
    readonly preset: WeaponConfig
}

/** 近战武器名（optgroup 标签） */
const WEAPON_GROUP_LABEL_MELEE: StringLocaleKey = 'character.weapon_group_melee'
/** 盾牌名（optgroup 标签；盾为近战类，单独成组） */
const WEAPON_GROUP_LABEL_SHIELD: StringLocaleKey = 'character.weapon_group_shield'
/** 远程武器名（optgroup 标签） */
const WEAPON_GROUP_LABEL_RANGED: StringLocaleKey = 'character.weapon_group_ranged'

/** 行为原点策略 → 下拉项文案 */
const ORIGIN_LABELS: Record<OriginSubStrategy, StringLocaleKey> = {
    resident: 'character.origin.resident',
    fighter: 'character.origin.fighter',
    hunter: 'character.origin.hunter',
    roamer: 'character.origin.roamer',
}

/** 武器预设 → 下拉项文案（远程附带模式标记，便于区分特殊弹道） */
const describeWeapon = (w: WeaponConfig): string => {
    const name = weaponDisplayName(w)
    if (w.type === 'melee') return `${name} (dmg:${w.damage})`
    const tags: string[] = []
    if (w.spreadCount !== undefined) tags.push(translate({key: 'character.tag.spread', args: [String(w.spreadCount)]}))
    if (w.explosionRadius !== undefined) tags.push(translate({key: 'character.tag.explosion', args: [String(w.explosionRadius)]}))
    if (w.homingStrength !== undefined) tags.push(translate({key: 'character.tag.homing', args: [String(w.homingStrength)]}))
    if (w.throwAngle !== undefined) tags.push(translate({key: 'character.tag.throw_arc', args: [(w.throwAngle * 180 / Math.PI).toFixed(0)]}))
    return `${name} (dmg:${w.damage} rng:${w.range})${tags.length > 0 ? ` [${tags.join(' ')}]` : ''}`
}

const weaponPresetsForSlot = (form: BodyForm, bodyPart: string): readonly WeaponConfig[] => {
    const all: readonly WeaponConfig[] = [...weaponsOfForm(form.id), ...(form.breathModules ?? [])]
    return all.filter(weapon => weapon.equipBodyParts.includes(bodyPart))
}

/** 武器下拉按近战 / 盾牌 / 远程分组（类型由所选武器决定，因此不再有独立「攻击类型」选择器） */
const buildWeaponOptions = (presets: readonly WeaponConfig[]): {melee: readonly WeaponOption[]; shield: readonly WeaponOption[]; ranged: readonly WeaponOption[]} => {
    const melee: WeaponOption[] = []
    const shield: WeaponOption[] = []
    const ranged: WeaponOption[] = []
    for (const preset of presets) {
        const option: WeaponOption = {id: preset.id, type: preset.type, preset}
        if (preset.type === 'melee') {
            if (preset.block !== undefined) shield.push(option)
            else melee.push(option)
        } else {
            ranged.push(option)
        }
    }
    return {melee, shield, ranged}
}

/**
 * 填充武器下拉：近战 / 盾牌 / 远程分组（withNone = 追加「无」空项，供副手选择）；选项文案随语言切换重译。
 * 选项 = 该体形拥有的武器（`weaponsOfForm(form.id)`；武器只属于一种体形）。会先清空现有选项。
 */
const fillWeaponSelect = (select: HTMLSelectElement, withNone: boolean, form: BodyForm, bodyPart?: string): void => {
    select.replaceChildren()
    if (withNone) {
        const none = document.createElement('option')
        none.value = ''
        localizeText(none, 'common.none')
        select.appendChild(none)
    }
    const weaponOptions = buildWeaponOptions(bodyPart !== undefined ? weaponPresetsForSlot(form, bodyPart) : weaponsOfForm(form.id))
    for (const group of [
        {labelKey: WEAPON_GROUP_LABEL_MELEE, options: weaponOptions.melee},
        {labelKey: WEAPON_GROUP_LABEL_SHIELD, options: weaponOptions.shield},
        {labelKey: WEAPON_GROUP_LABEL_RANGED, options: weaponOptions.ranged},
    ]) {
        const visible = group.options
        if (visible.length === 0) continue
        const optGroup = document.createElement('optgroup')
        localizeApply(optGroup, el => {
            if (el instanceof HTMLOptGroupElement) el.label = translate(group.labelKey)
        })
        for (const opt of visible) {
            const o = document.createElement('option')
            o.value = opt.id
            o.dataset.weaponType = opt.type
            localizeApply(o, el => { el.textContent = describeWeapon(opt.preset) })
            optGroup.appendChild(o)
        }
        select.appendChild(optGroup)
    }
}

/** 面板攻击区可见字段 */
interface AttackFields {
    readonly atkRange: HTMLInputElement
    readonly atkDmg: HTMLInputElement
    readonly atkCD: HTMLInputElement
    readonly atkChargeMult: HTMLInputElement
    readonly atkChargeTime: HTMLInputElement
    readonly bulletSpeed: HTMLInputElement
    readonly bulletKB: HTMLInputElement
    readonly bulletLife: HTMLInputElement
}

/** 数字转输入框文本（避免 3.0000000000000004 之类的浮点尾巴） */
const formatNumber = (value: number): string => String(Number(value.toFixed(4)))

/** 逐项数值来源文本（`名称 数值`） */
const renderStatTerm = (term: StatTerm): string => `${term.name} ${formatNumber(term.value)}`

/**
 * 属性 / 状态行的公式登记：基础值输入 + 加值 / 乘区取值 + 只读文本节点。
 * 展示形态「结果 | (基础值 + 逐项加值) × 逐项乘区」：结果在前，公式拆解逐项列出来源。
 */
interface StatFormula {
    readonly base: HTMLInputElement
    /** 加值项来源（防御 / 攻击 / 韧性等，逐项列出） */
    readonly addends: () => readonly StatTerm[]
    /** 乘区项来源（移速乘数等，逐项列出） */
    readonly multipliers: () => readonly StatTerm[]
    /** 结果文本（属性行 = 最终值；状态行 = 最大值） */
    readonly head: HTMLElement
    /** 加值文本节点（` + 名称 数值 …`，无来源时为空） */
    readonly addendSpan: HTMLElement
    /** 乘区文本节点（` × 名称 数值 …`，无来源时为空） */
    readonly mulSpan: HTMLElement
}

/** 渲染一行只读公式：结果 + `(基础值 + 逐项加值) × 逐项乘区`（前缀括号 / 分隔符由行内静态文本提供） */
const renderStatFormula = (entry: StatFormula): void => {
    const addends = entry.addends()
    const multipliers = entry.multipliers()
    const base = parseFloat(entry.base.value)
    let result = isNaN(base) ? 0 : base
    for (const term of addends) result += term.value
    for (const term of multipliers) result *= term.value
    entry.head.textContent = formatNumber(result)
    entry.addendSpan.textContent = addends.length > 0 ? ` + ${addends.map(renderStatTerm).join(' + ')}` : ''
    entry.mulSpan.textContent = multipliers.length > 0 ? ` × ${multipliers.map(renderStatTerm).join(' × ')}` : ''
}

/** 装备（护甲 / 肢体）预设 → 下拉项文案：列出非零的防御 / 攻击加成与移速修正（无修正时只显示名称） */
const describeArmorPiece = (piece: ArmorPieceConfig | LimbPieceConfig): string => {
    const tags: string[] = []
    if (piece.defense.physical > 0) tags.push(translate({key: 'character.tag.def_phys', args: [String(piece.defense.physical)]}))
    if (piece.defense.magic > 0) tags.push(translate({key: 'character.tag.def_magic', args: [String(piece.defense.magic)]}))
    if (piece.attack.physical > 0) tags.push(translate({key: 'character.tag.atk_phys', args: [String(piece.attack.physical)]}))
    if (piece.attack.magic > 0) tags.push(translate({key: 'character.tag.atk_magic', args: [String(piece.attack.magic)]}))
    if (piece.moveSpeedMultiplier !== 1) tags.push(translate({key: 'character.tag.move_speed', args: [formatNumber(piece.moveSpeedMultiplier)]}))
    const name = armorPieceDisplayName(piece)
    return tags.length > 0 ? translate({key: 'character.armor_desc', args: [name, tags.join(' ')]}) : name
}

/**
 * 面板装备区行映射：一行两列（左护甲 / 右肢体），按用户语义顺序 头部 → 手臂 → 身体 → 腿部。
 * 「身体」肢体对应胸甲槽位（同一身体区域）。两套槽位独立，缺省均为空。
 */
const EQUIP_ROWS: ReadonlyArray<{readonly armor: string; readonly limb: string}> = [
    {armor: 'head', limb: 'head'},
    {armor: 'torso', limb: 'torso'},
    {armor: 'chest', limb: 'body'},
    {armor: 'arms', limb: 'arms'},
    {armor: 'legs', limb: 'legs'},
    {armor: 'hooves', limb: 'claw'},
    {armor: 'tail', limb: 'tail'},
    {armor: 'wing', limb: 'wing'},
    {armor: 'wing_claw', limb: 'wing_claw'},
    {armor: 'claw', limb: 'wing_claw'},
    {armor: 'wing', limb: 'wing'},
    {armor: 'tail', limb: 'tail'},
]

/** 起手段冷却：取轻击链首段（角色的冷却覆写落在段定义上） */
const entryCooldownOfAttacks = (attacks: WeaponAttacks): number => {
    const entryId = chainOf(attacks, 'light').entries[0]?.segmentId
    return entryId === undefined ? 0 : (attacks.segments[entryId]?.cooldown ?? 0)
}

/** 武器预设的起手段冷却（换武器预填用；取默认持握模式的攻击链） */
const entryCooldownOf = (weapon: WeaponConfig): number => entryCooldownOfAttacks(weaponAttacksOf(weapon))

/** 远程武器特殊模式文案（散射 / 爆炸 / 追踪 / 抛物线） */
const rangedModeTags = (weapon: RangedWeaponConfig): readonly string[] => {
    const tags: string[] = []
    if (weapon.spreadCount !== undefined) tags.push(translate({key: 'character.tag.spread', args: [String(weapon.spreadCount)]}))
    if (weapon.explosionRadius !== undefined) tags.push(translate({key: 'character.tag.explosion', args: [String(weapon.explosionRadius)]}))
    if (weapon.homingStrength !== undefined) tags.push(translate({key: 'character.tag.homing', args: [String(weapon.homingStrength)]}))
    if (weapon.throwAngle !== undefined) tags.push(translate({key: 'character.tag.throw_arc', args: [(weapon.throwAngle * 180 / Math.PI).toFixed(0)]}))
    return tags
}

/** 武器有效蓄力调参（近战 heavyCharge / 远程 charge；无 = 不可蓄力） */
const chargeTuningOfWeapon = (weapon: WeaponConfig): ChargeTuning | undefined =>
    weapon.type === 'melee' ? weapon.heavyCharge : weapon.charge

/** 换武器时按武器预设预填数值覆写字段（冷却取起手段预设冷却；远程弹道仅在远程武器时展示） */
const autoFillFromWeapon = (weaponId: string, fields: AttackFields, tag?: HTMLElement): void => {
    const weapon = findWeaponLike(weaponId)
    if (weapon === undefined) return
    fields.atkDmg.value = formatNumber(weapon.damage)
    fields.atkCD.value = formatNumber(entryCooldownOf(weapon))
    const charge = chargeTuningOfWeapon(weapon)
    fields.atkChargeMult.value = formatNumber(charge?.maxChargeMultiplier ?? 100)
    fields.atkChargeTime.value = formatNumber(charge?.maxChargeTime ?? 1)
    const damageTypeLabel = `  ·  ${translate(DAMAGE_TYPE_LABELS[weapon.damageType])}`
    const weaponName = weaponDisplayName(weapon)
    if (tag !== undefined) {
        tag.textContent = weapon.type === 'ranged'
            ? [weaponName, ...rangedModeTags(weapon)].join('  ') + damageTypeLabel
            : weaponName + damageTypeLabel
    }
    if (weapon.type === 'ranged') {
        fields.atkRange.value = formatNumber(weapon.range)
        fields.bulletSpeed.value = formatNumber(weapon.projectileSpeed)
        fields.bulletKB.value = formatNumber(weapon.knockbackForce)
        fields.bulletLife.value = formatNumber(weapon.projectileLifetime)
    }
}

/** 当前选中武器（未选中返回 undefined）；类型由所选武器本身决定 */
const selectedWeaponOf = (select: HTMLSelectElement): WeaponConfig | undefined => {
    const weaponId = select.value
    return weaponId.length > 0 ? findWeaponLike(weaponId) : undefined
}

/** 读取某手当前武器运行时数值（含数值覆写；用于面板回显） */
const readRuntimeAttack = (weapon: WeaponConfig, attacks: WeaponAttacks): {
    readonly weaponId: string
    readonly damage: number
    readonly cooldown: number
    readonly charge?: ChargeTuning
    readonly ranged?: {readonly range: number; readonly bulletSpeed: number; readonly bulletKnockback: number; readonly bulletLifetime: number}
} => {
    const cooldown = entryCooldownOfAttacks(attacks)
    const charge = chargeTuningOfWeapon(weapon)
    if (weapon.type === 'ranged') {
        return {
            weaponId: weapon.id,
            damage: weapon.damage,
            cooldown,
            ...(charge !== undefined ? {charge} : {}),
            ranged: {
                range: weapon.range,
                bulletSpeed: weapon.projectileSpeed,
                bulletKnockback: weapon.knockbackForce,
                bulletLifetime: weapon.projectileLifetime,
            },
        }
    }
    return {weaponId: weapon.id, damage: weapon.damage, cooldown, ...(charge !== undefined ? {charge} : {})}
}

export const createCharacterPanel = (ctx: Omit<CharacterEntitySystem, 'panel'>): PanelContext => {
    const el = createEntityPanel('character-panel', 'character.title')
    el.style.cssText += ';min-width:260px'

    el.appendChild(createSection('panel.position'))
    const posX = createLabeledNumberInput(el, 'panel.x', {step: '0.01'})
    const posY = createLabeledNumberInput(el, 'panel.y', {step: '0.01'})
    const posZ = createLabeledNumberInput(el, 'panel.z', {step: '0.01'})
    const facingDeg = createLabeledNumberInput(el, 'character.facing', {min: '0', max: '360', step: '1', value: '0'})

    el.appendChild(createSection('panel.config'))

    /* 基础模组 + 允许飞行同一行（切换体形运行时重建骨架 / 外观 / 碰撞 / 受击 / 装备槽，见 world.setBodyForm） */
    const configRow = document.createElement('div')
    configRow.className = 'dc-row'
    const bodyFormLabel = document.createElement('label')
    bodyFormLabel.className = 'dc-label'
    appendLocalizedText(bodyFormLabel, 'character.body_form')
    bodyFormLabel.appendChild(document.createTextNode(' '))
    const bodyFormSelect = document.createElement('select')
    bodyFormSelect.id = 'body-form-select'
    bodyFormSelect.className = 'dc-select'
    for (const planId of BODY_FORM_IDS) {
        const o = document.createElement('option')
        o.value = planId
        localizeText(o, BODY_FORMS[planId].nameKey)
        bodyFormSelect.appendChild(o)
    }
    bodyFormLabel.appendChild(bodyFormSelect)
    configRow.appendChild(bodyFormLabel)

    /* 飞行开关：仅影响能否通过双击跳跃键进入飞行，不限制体形 */
    const flightCheck = document.createElement('input')
    flightCheck.type = 'checkbox'
    flightCheck.className = 'dc-check'
    flightCheck.id = 'chk-flight-enabled'
    const flightLabel = document.createElement('label')
    flightLabel.className = 'dc-label'
    flightLabel.htmlFor = 'chk-flight-enabled'
    localizeText(flightLabel, 'character.flight_enabled')
    flightLabel.style.cssText = 'cursor:pointer'
    configRow.appendChild(flightCheck)
    configRow.appendChild(flightLabel)
    el.appendChild(configRow)

    /* 惯用手：右撇子（默认）/ 左撇子（主副手槽位互换 + 动作与外观镜像） */
    const handednessLabel = document.createElement('label')
    handednessLabel.className = 'dc-label'
    appendLocalizedText(handednessLabel, 'character.handedness')
    handednessLabel.appendChild(document.createTextNode(' '))
    const handednessSelect = document.createElement('select')
    handednessSelect.id = 'handedness-select'
    handednessSelect.className = 'dc-select'
    for (const value of HANDEDNESS) {
        const o = document.createElement('option')
        o.value = value
        localizeText(o, HANDEDNESS_LABELS[value])
        handednessSelect.appendChild(o)
    }
    handednessLabel.appendChild(handednessSelect)
    el.appendChild(handednessLabel)

    el.appendChild(createSection('panel.faction'))
    const faction = createLabeledNumberInput(el, 'character.faction', {min: '0', step: '1', value: '0'})
    const tendencyLabel = document.createElement('label')
    tendencyLabel.className = 'dc-label'
    appendLocalizedText(tendencyLabel, 'character.ai_tendency')
    tendencyLabel.appendChild(document.createTextNode(' '))
    const tendSelect = document.createElement('select')
    tendSelect.className = 'dc-select'
    const TENDENCY_OPTIONS: ReadonlyArray<{value: TendencyId; labelKey: StringLocaleKey}> = [
        {value: 'hostileAll', labelKey: 'character.tendency.hostile_all'},
        {value: 'hostileExceptSelf', labelKey: 'character.tendency.hostile_except_self'},
        {value: 'hostileTo', labelKey: 'character.tendency.hostile_to'},
        {value: 'hostileExcept', labelKey: 'character.tendency.hostile_except'},
        {value: 'pacifist', labelKey: 'character.tendency.pacifist'},
    ]
    for (const opt of TENDENCY_OPTIONS) {
        const o = document.createElement('option')
        o.value = opt.value
        localizeText(o, opt.labelKey)
        tendSelect.appendChild(o)
    }
    tendencyLabel.appendChild(tendSelect)
    el.appendChild(tendencyLabel)

    const targetFactionsLabel = document.createElement('label')
    targetFactionsLabel.className = 'dc-label'
    const targetFactionsText = document.createElement('span')
    const targetFactionsLabelKey = (): StringLocaleKey =>
        tendSelect.value === 'hostileExcept' ? 'character.exclude_factions' : 'character.target_factions'
    localizeApply(targetFactionsText, el => { el.textContent = translate(targetFactionsLabelKey()) })
    targetFactionsLabel.appendChild(targetFactionsText)
    targetFactionsLabel.appendChild(document.createTextNode(' '))
    targetFactionsLabel.style.cssText = 'display:none'
    const targetFactionsInput = document.createElement('input')
    targetFactionsInput.type = 'text'
    targetFactionsInput.className = 'dc-input'
    targetFactionsInput.placeholder = '1,2,3'
    targetFactionsInput.style.cssText = 'width:80px;margin-left:4px'
    targetFactionsLabel.appendChild(targetFactionsInput)
    el.appendChild(targetFactionsLabel)

    const showTargetFactions = (): void => {
        const needs = tendSelect.value === 'hostileTo' || tendSelect.value === 'hostileExcept'
        targetFactionsLabel.style.display = needs ? '' : 'none'
        targetFactionsText.textContent = translate(targetFactionsLabelKey())
        if (!needs) targetFactionsInput.value = ''
    }
    tendSelect.onchange = showTargetFactions

    const buildTendencyConfig = (): TendencyConfig => {
        const tendencyId = tendSelect.value as TendencyId
        if (tendencyId === 'hostileTo' || tendencyId === 'hostileExcept') {
            const raw = targetFactionsInput.value.trim()
            const factions = raw.length > 0
                ? raw.split(',').map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n))
                : []
            return {tendencyId, targetFactions: factions}
        }
        return {tendencyId}
    }

    /* 装备模块：武器（下拉 + 数值覆写）与护甲（四槽下拉）统一放置 */
    el.appendChild(createSection('character.section.equip'))
    const atkRow = document.createElement('div')
    atkRow.className = 'dc-row'
    const weaponSelectLabel = document.createElement('label')
    weaponSelectLabel.className = 'dc-label'
    appendLocalizedText(weaponSelectLabel, 'character.weapon')
    weaponSelectLabel.appendChild(document.createTextNode(' '))
    const weaponSelect = document.createElement('select')
    weaponSelect.id = 'weapon-select'
    weaponSelect.className = 'dc-select'
    weaponSelect.style.cssText = 'max-width:180px'
    weaponSelectLabel.appendChild(weaponSelect)
    atkRow.appendChild(weaponSelectLabel)
    el.appendChild(atkRow)
    const attackSegmentTag = document.createElement('div')
    attackSegmentTag.className = 'dc-hint'
    attackSegmentTag.style.cssText = 'margin-top:2px'
    el.appendChild(attackSegmentTag)
    fillWeaponSelect(weaponSelect, false, bodyFormOf(undefined))

    const weaponTag = document.createElement('div')
    weaponTag.className = 'dc-hint'
    weaponTag.style.cssText = 'margin-top:2px;margin-bottom:4px'
    el.appendChild(weaponTag)

    /* 主手武器属性：伤害、冷却、蓄力与远程弹道；动作时长仍由武器模组决定。 */
    const createAttackFields = (): AttackFields => ({
        atkRange: createLabeledNumberInput(el, 'character.range', {min: '0.1', step: '0.1', value: '10'}),
        atkDmg: createLabeledNumberInput(el, 'character.damage', {min: '0.1', step: '0.1', value: '3'}),
        atkCD: createLabeledNumberInput(el, 'character.cooldown', {min: '0.1', step: '0.1', value: '0.5'}),
        atkChargeMult: createLabeledNumberInput(el, 'character.charge_power', {min: '100', step: '10', value: '200'}),
        atkChargeTime: createLabeledNumberInput(el, 'character.charge_time', {min: '0.1', step: '0.1', value: '1'}),
        bulletSpeed: createLabeledNumberInput(el, 'character.bullet_speed', {min: '1', step: '1', value: '20'}),
        bulletKB: createLabeledNumberInput(el, 'character.bullet_knockback', {min: '0', step: '0.5', value: '3'}),
        bulletLife: createLabeledNumberInput(el, 'character.bullet_life', {min: '0.5', step: '0.5', value: '3'}),
    })
    const mainAttackTitle = document.createElement('div')
    mainAttackTitle.className = 'dc-hint'
    localizeText(mainAttackTitle, 'character.attack_primary')
    el.appendChild(mainAttackTitle)
    const mainAttackFields = createAttackFields()

    /* 副手武器（仅声明 off_hand 槽位的体形） */
    const offhandRow = document.createElement('div')
    offhandRow.className = 'dc-row'
    const offhandLabel = document.createElement('label')
    offhandLabel.className = 'dc-label'
    appendLocalizedText(offhandLabel, 'character.offhand')
    offhandLabel.appendChild(document.createTextNode(' '))
    localizeTitle(offhandLabel, 'character.offhand_tip')
    const offhandSelect = document.createElement('select')
    offhandSelect.id = 'offhand-weapon-select'
    offhandSelect.className = 'dc-select'
    offhandSelect.style.cssText = 'max-width:180px'
    fillWeaponSelect(offhandSelect, false, bodyFormOf(undefined))
    offhandLabel.appendChild(offhandSelect)
    offhandRow.appendChild(offhandLabel)
    el.appendChild(offhandRow)

    const offhandAttackTitle = document.createElement('div')
    offhandAttackTitle.className = 'dc-hint'
    localizeText(offhandAttackTitle, 'character.attack_offhand')
    el.appendChild(offhandAttackTitle)
    const offhandAttackFields = createAttackFields()
    const offhandAttackHint = document.createElement('div')
    offhandAttackHint.className = 'dc-hint'
    localizeText(offhandAttackHint, 'character.attack_offhand_hint')
    el.appendChild(offhandAttackHint)

    /* 额外武器槽（狼头/爪、马蹄、龙翼爪/吐息）：按体形动态生成 */
    const extraWeaponRows = document.createElement('div')
    el.appendChild(extraWeaponRows)

    /* 攻击模组（选项 = 当前全部武器槽解析出的可用模组） */
    const attackModuleRow = document.createElement('div')
    attackModuleRow.className = 'dc-row'
    const attackModuleLabel = document.createElement('label')
    attackModuleLabel.className = 'dc-label'
    appendLocalizedText(attackModuleLabel, 'character.attack_module')
    attackModuleLabel.appendChild(document.createTextNode(' '))
    localizeTitle(attackModuleLabel, 'character.attack_module_tip')
    const attackModuleSelect = document.createElement('select')
    attackModuleSelect.id = 'attack-module-select'
    attackModuleSelect.className = 'dc-select'
    attackModuleLabel.appendChild(attackModuleSelect)
    attackModuleRow.appendChild(attackModuleLabel)
    el.appendChild(attackModuleRow)
    const attackModuleHint = document.createElement('div')
    attackModuleHint.className = 'dc-hint dc-text-warning'
    attackModuleHint.style.cssText = 'margin-bottom:4px;display:none'
    localizeText(attackModuleHint, 'character.attack_module_hint')
    el.appendChild(attackModuleHint)

    /* 装备下拉：从当前体形槽位表动态生成，首项「无」= 空槽 */
    const armorSelects = new Map<string, HTMLSelectElement>()
    const limbSelects = new Map<string, HTMLSelectElement>()

    /** 填充装备下拉（先清空；首项「无」+ 传入的预设列表） */
    const fillEquipSelect = (select: HTMLSelectElement, pieces: readonly (ArmorPieceConfig | LimbPieceConfig)[]): void => {
        select.replaceChildren()
        const noneOption = document.createElement('option')
        noneOption.value = ''
        noneOption.textContent = translate('common.none')
        select.appendChild(noneOption)
        for (const piece of pieces) {
            const option = document.createElement('option')
            option.value = piece.id
            localizeApply(option, el => { el.textContent = describeArmorPiece(piece) })
            select.appendChild(option)
        }
    }

    const equipmentLabelKey = (kind: 'armor' | 'limb', bodyPart: string): StringLocaleKey | undefined => {
        for (const form of Object.values(BODY_FORMS)) {
            const slot = form.equipSlots.find(candidate => candidate.kind === kind && candidate.bodyPart === bodyPart)
            if (slot?.nameKey !== undefined) return slot.nameKey
        }
        return equipBodyPartLabelKey(bodyPart)
    }

    const equipRowEls: Array<{readonly armor: string; readonly limb: string; readonly row: HTMLDivElement; readonly armorLabel: HTMLLabelElement; readonly limbLabel: HTMLLabelElement}> = []
    for (const {armor, limb} of EQUIP_ROWS) {
        const row = document.createElement('div')
        row.className = 'dc-row'

        const armorLabel = document.createElement('label')
        armorLabel.className = 'dc-label'
        const armorKey = equipmentLabelKey('armor', armor)
        if (armorKey !== undefined) appendLocalizedText(armorLabel, armorKey)
        else armorLabel.appendChild(document.createTextNode(armor))
        armorLabel.appendChild(document.createTextNode(' '))
        const armorSelect = document.createElement('select')
        armorSelect.id = `armor-slot-${armor}`
        armorSelect.className = 'dc-select'
        armorSelect.style.cssText = 'max-width:180px'
        fillEquipSelect(armorSelect, armorPiecesOfSlot(armor, bodyFormOf(undefined).id))
        armorLabel.appendChild(armorSelect)
        row.appendChild(armorLabel)
        armorSelects.set(armor, armorSelect)

        const limbLabel = document.createElement('label')
        limbLabel.className = 'dc-label'
        appendLocalizedText(limbLabel, 'character.limb_prefix')
        const limbKey = equipmentLabelKey('limb', limb)
        if (limbKey !== undefined) appendLocalizedText(limbLabel, limbKey)
        else limbLabel.appendChild(document.createTextNode(limb))
        limbLabel.appendChild(document.createTextNode(' '))
        localizeTitle(limbLabel, 'character.limb_tip')
        const limbSelect = document.createElement('select')
        limbSelect.id = `limb-slot-${limb}`
        limbSelect.className = 'dc-select'
        limbSelect.style.cssText = 'max-width:180px'
        fillEquipSelect(limbSelect, limbPiecesOfSlot(limb, bodyFormOf(undefined).id))
        limbLabel.appendChild(limbSelect)
        row.appendChild(limbLabel)
        limbSelects.set(limb, limbSelect)

        el.appendChild(row)
        equipRowEls.push({armor, limb, row, armorLabel, limbLabel})
    }

    /** 按体形计划的 equipSlots 隐藏不适用装备区域 */
    const applyEquipVisibility = (planId: string | undefined): void => {
        const slots = bodyFormOf(planId).equipSlots
        for (const entry of equipRowEls) {
            const hasArmor = slots.some(slot => slot.kind === 'armor' && slot.bodyPart === entry.armor)
            const hasLimb = slots.some(slot => slot.kind === 'limb' && slot.bodyPart === entry.limb)
            entry.armorLabel.style.display = hasArmor ? '' : 'none'
            entry.limbLabel.style.display = hasLimb ? '' : 'none'
            entry.row.style.display = hasArmor || hasLimb ? '' : 'none'
        }
    }

    /** 按体形重建护甲 / 肢体下拉选项（仅保留该体形声明的槽位与 allowedBodyFormIds 允许的装备） */
    const rebuildEquipSelects = (form: BodyForm): void => {
        for (const [slot, select] of armorSelects) fillEquipSelect(select, armorPiecesOfSlot(slot, form.id))
        for (const [slot, select] of limbSelects) fillEquipSelect(select, limbPiecesOfSlot(slot, form.id))
    }

    /** 目标体形允许的护甲条目（槽位声明 + allowedBodyFormIds；未知 / 跨体形 id 返回 undefined） */
    const armorPieceForForm = (form: BodyForm, slot: string, id: string | undefined): ArmorPieceConfig | undefined => {
        if (!form.equipSlots.some(candidate => candidate.kind === 'armor' && candidate.bodyPart === slot)) return undefined
        const piece = findArmorPreset(id)
        return piece !== undefined && piece.slot === slot && pieceAllowedForBodyForm(piece, form.id) ? piece : undefined
    }

    /** 目标体形允许的肢体条目（槽位声明 + allowedBodyFormIds；未知 / 跨体形 id 返回 undefined） */
    const limbPieceForForm = (form: BodyForm, slot: string, id: string | undefined): LimbPieceConfig | undefined => {
        if (!form.equipSlots.some(candidate => candidate.kind === 'limb' && candidate.bodyPart === slot)) return undefined
        const piece = findLimbPreset(id)
        return piece !== undefined && piece.slot === slot && pieceAllowedForBodyForm(piece, form.id) ? piece : undefined
    }

    /* 属性模块：状态类（生命 / 韧性）与属性类（攻击 / 防御 / 移速 / 跳跃高度 / 体型）排成公式行。
       展示形态「结果 | (基础值 + 逐项加值) × 逐项乘区」：结果在前，公式拆解逐项列出来源（如装备名）。
       每行只可编辑「当前值 / 基础值」输入框，加值 / 乘区 / 结果均为基于当前装备选择实时计算的只读文本。 */
    el.appendChild(createSection('character.section.attributes'))

    /** 读取当前护甲选择（空 value = 空槽；仅保留目标体形允许的条目） */
    const readArmorLoadout = (form: BodyForm): ArmorLoadout => {
        const loadout: Record<string, string> = {}
        for (const [slot, select] of armorSelects) {
            const piece = armorPieceForForm(form, slot, select.value)
            if (piece !== undefined) loadout[slot] = piece.id
        }
        return loadout
    }

    /** 读取当前肢体选择（空 value = 默认人类肢体；仅保留目标体形允许的条目） */
    const readLimbLoadout = (form: BodyForm): LimbLoadout => {
        const loadout: Record<string, string> = {}
        for (const [slot, select] of limbSelects) {
            const piece = limbPieceForForm(form, slot, select.value)
            if (piece !== undefined) loadout[slot] = piece.id
        }
        return loadout
    }

    /** 回显装备选择（仅当前体形允许的条目；未知 / 跨体形 id 视为空槽） */
    const echoEquipSelections = (entity: CharacterEntity, form: BodyForm): void => {
        for (const [slot, select] of armorSelects) {
            select.value = armorPieceForForm(form, slot, entity.state.combat.equipment.armor[slot])?.id ?? ''
        }
        for (const [slot, select] of limbSelects) {
            select.value = limbPieceForForm(form, slot, entity.state.combat.equipment.limb[slot])?.id ?? ''
        }
    }

    /* 当前选择解析后的护甲 / 肢体（公式的加值取值口径，与运行时 setCombatEquipment 一致） */
    const resolvedArmor = (): ReturnType<typeof resolveArmorLoadout> => resolveArmorLoadout(readArmorLoadout(bodyFormOf(bodyFormSelect.value)))
    const resolvedLimb = (): ReturnType<typeof resolveLimbLoadout> => resolveLimbLoadout(readLimbLoadout(bodyFormOf(bodyFormSelect.value)))

    /** 主手武器对指定攻击类别的加值项（武器伤害仅计入其固有攻击类别） */
    const weaponAttackTerms = (category: DamageType): StatTerm[] => {
        const weapon = selectedWeaponOf(weaponSelect)
        if (weapon === undefined || weapon.damageType !== category || weapon.damage <= 0) return []
        return [{name: weaponDisplayName(weapon), value: weapon.damage}]
    }

    /** 收集当前主手 / 副手武器对某项体力数值的乘区来源（仅列出非 1 项） */
    const weaponStaminaTerms = (valueOf: (weapon: WeaponConfig) => number | undefined): StatTerm[] => {
        const terms: StatTerm[] = []
        for (const weapon of [selectedWeaponOf(weaponSelect), selectedWeaponOf(offhandSelect)]) {
            if (weapon === undefined) continue
            const value = valueOf(weapon)
            if (value !== undefined && value !== 1) terms.push({name: weaponDisplayName(weapon), value})
        }
        return terms
    }

    /** 属性 / 状态行公式登记表 */
    const statFormulas: StatFormula[] = []
    /* 每个数值组独立成块级行：行内 `label` 连排会撑宽面板遮住左侧实体列表；允许换行以适配窄面板 */
    const formulaRow = (): HTMLDivElement => {
        const row = document.createElement('div')
        row.className = 'dc-row'
        row.style.cssText = 'flex-wrap:wrap'
        el.appendChild(row)
        return row
    }
    /** 在行内追加只读文本片段（公式括号 / 分隔符等），与输入框同字号 / 同前景色 */
    const formulaText = (row: HTMLElement, text: string): HTMLSpanElement => {
        const span = document.createElement('span')
        span.className = 'dc-formula'
        span.textContent = text
        row.appendChild(span)
        return span
    }
    /** 追加只读空文本节点（结果 / 加值 / 乘区），内容由 renderStatFormula 填充 */
    const formulaSlot = (row: HTMLElement): HTMLSpanElement => {
        const span = document.createElement('span')
        span.className = 'dc-formula'
        row.appendChild(span)
        return span
    }
    /** 属性类行前缀：结果槽 + ` | (`（随后由 createLabeledNumberInput 追加基础值输入） */
    const openAttributeRow = (row: HTMLElement): HTMLSpanElement => {
        const head = formulaSlot(row)
        formulaText(row, ' | (')
        return head
    }
    /** 状态类行前缀：` / ` + 最大值结果槽 + ` | (` */
    const openStateRow = (row: HTMLElement): HTMLSpanElement => {
        formulaText(row, ' / ')
        const head = formulaSlot(row)
        formulaText(row, ' | (')
        return head
    }
    /** 行后缀：加值槽 + `)` + 乘区槽（置于基础值输入之后） */
    const closeFormulaRow = (row: HTMLElement): {addendSpan: HTMLSpanElement; mulSpan: HTMLSpanElement} => {
        const addendSpan = formulaSlot(row)
        formulaText(row, ')')
        const mulSpan = formulaSlot(row)
        return {addendSpan, mulSpan}
    }
    /** 登记一行公式：装备 / 武器 / 基础值变更时重算；语言切换自动重译（来源名随语言更新） */
    const registerFormula = (
        row: HTMLElement,
        base: HTMLInputElement,
        addends: () => readonly StatTerm[],
        multipliers: () => readonly StatTerm[],
        head: HTMLElement,
        tail: {addendSpan: HTMLElement; mulSpan: HTMLElement},
    ): void => {
        const entry: StatFormula = {base, addends, multipliers, head, addendSpan: tail.addendSpan, mulSpan: tail.mulSpan}
        statFormulas.push(entry)
        localizeApply(row, () => { renderStatFormula(entry) })
    }

    /* 生命：当前值 / 最大值 | (基础值 + 加值) × 乘区（角色暂无装备生命加成：加值 / 乘区为空） */
    const hpRow = formulaRow()
    const curHP = createLabeledNumberInput(hpRow, 'character.cur_hp', {min: '0', step: '1', value: '15'})
    const hpHead = openStateRow(hpRow)
    const maxHP = createLabeledNumberInput(hpRow, 'character.base_hp', {min: '1', step: '1', value: '15'})
    registerFormula(hpRow, maxHP, () => [], () => [], hpHead, closeFormulaRow(hpRow))

    /* 攻击：结果 | (基础值 + 主手武器伤害 + 装备攻击加成) × 乘区（逐类别一行） */
    const atkPhysRow = formulaRow()
    const atkPhysHead = openAttributeRow(atkPhysRow)
    const baseAtkPhys = createLabeledNumberInput(atkPhysRow, 'character.base_atk_phys', {min: '0', step: '1', value: '0'})
    registerFormula(atkPhysRow, baseAtkPhys, () => [...weaponAttackTerms('physical'), ...attackTermsOf('physical', resolvedArmor(), resolvedLimb())], () => [], atkPhysHead, closeFormulaRow(atkPhysRow))
    const atkMagicRow = formulaRow()
    const atkMagicHead = openAttributeRow(atkMagicRow)
    const baseAtkMagic = createLabeledNumberInput(atkMagicRow, 'character.base_atk_magic', {min: '0', step: '1', value: '0'})
    registerFormula(atkMagicRow, baseAtkMagic, () => [...weaponAttackTerms('magic'), ...attackTermsOf('magic', resolvedArmor(), resolvedLimb())], () => [], atkMagicHead, closeFormulaRow(atkMagicRow))

    /* 防御：结果 | (基础值 + 装备防御加值) × 乘区（逐类别一行） */
    const defPhysRow = formulaRow()
    const defPhysHead = openAttributeRow(defPhysRow)
    const baseDefPhys = createLabeledNumberInput(defPhysRow, 'character.base_def_phys', {min: '0', step: '1', value: '0'})
    registerFormula(defPhysRow, baseDefPhys, () => defenseTermsOf('physical', resolvedArmor(), resolvedLimb()), () => [], defPhysHead, closeFormulaRow(defPhysRow))
    const defMagicRow = formulaRow()
    const defMagicHead = openAttributeRow(defMagicRow)
    const baseDefMagic = createLabeledNumberInput(defMagicRow, 'character.base_def_magic', {min: '0', step: '1', value: '0'})
    registerFormula(defMagicRow, baseDefMagic, () => defenseTermsOf('magic', resolvedArmor(), resolvedLimb()), () => [], defMagicHead, closeFormulaRow(defMagicRow))

    /* 移速：结果 | (基础值) × 装备移速乘区（装备为乘数而非加值） */
    const speedRow = formulaRow()
    const speedHead = openAttributeRow(speedRow)
    const speed = createLabeledNumberInput(speedRow, 'character.base_move_speed', {min: '0.1', step: '0.1', value: '6'})
    registerFormula(speedRow, speed, () => [], () => moveSpeedTermsOf(resolvedArmor(), resolvedLimb()), speedHead, closeFormulaRow(speedRow))

    /* 跳跃高度 / 体型：结果 = 基础值（无加值 / 乘区） */
    const jumpRow = formulaRow()
    const jumpHead = openAttributeRow(jumpRow)
    const jumpH = createLabeledNumberInput(jumpRow, 'character.base_jump_height', {min: '0.1', step: '0.1', value: '2'})
    registerFormula(jumpRow, jumpH, () => [], () => [], jumpHead, closeFormulaRow(jumpRow))
    const scaleRow = formulaRow()
    const scaleHead = openAttributeRow(scaleRow)
    const scale = createLabeledNumberInput(scaleRow, 'character.base_scale', {min: '0.1', step: '0.1', value: '1'})
    registerFormula(scaleRow, scale, () => [], () => [], scaleHead, closeFormulaRow(scaleRow))

    /** 重算所有公式行的只读文本（装备 / 武器选择 / 基础值输入变更时调用） */
    const refreshStatFormulas = (): void => {
        for (const entry of statFormulas) renderStatFormula(entry)
    }

    el.appendChild(createSection('character.section.poise'))
    /* 韧性：当前值 / 最大值 | (基础值 + 装备韧性加值) × 乘区 */
    const poiseRow = formulaRow()
    const poiseInput = createLabeledNumberInput(poiseRow, 'character.cur_poise', {min: '0', step: '1', value: '20'})
    const poiseHead = openStateRow(poiseRow)
    const poiseMaxInput = createLabeledNumberInput(poiseRow, 'character.base_poise', {min: '1', step: '1', value: '20'})
    registerFormula(poiseRow, poiseMaxInput, () => poiseTermsOf(resolvedArmor(), resolvedLimb()), () => [], poiseHead, closeFormulaRow(poiseRow))

    /* 韧性 / 倒地属性：受击后延迟回充参数 + 倒地/起身时长（逐项独立成块级行，避免行内连排撑宽面板） */
    const blockRow = (): HTMLDivElement => {
        const row = document.createElement('div')
        el.appendChild(row)
        return row
    }
    const poiseRegenDelayInput = createLabeledNumberInput(blockRow(), 'character.poise_regen_delay', {min: '0', step: '0.1', value: '1'})
    const poiseRegenRateInput = createLabeledNumberInput(blockRow(), 'character.poise_regen_rate', {min: '0', step: '1', value: '8'})
    const knockdownDurationInput = createLabeledNumberInput(blockRow(), 'character.knockdown_duration', {min: '0', step: '0.1', value: '1.4'})
    const getUpDurationInput = createLabeledNumberInput(blockRow(), 'character.get_up_duration', {min: '0', step: '0.1', value: '1.2'})

    /* 体力：上限 / 当前值 + 各动作消耗与恢复速度。展示形态与其他属性一致：
       结果 | (基础值 + 加值) × 逐项乘区；消耗 / 恢复的乘区来自武器与护甲 / 肢体。 */
    el.appendChild(createSection('character.section.stamina'))

    const staminaRow = formulaRow()
    const curStamina = createLabeledNumberInput(staminaRow, 'character.cur_stamina', {min: '0', step: '1', value: '20'})
    const staminaHead = openStateRow(staminaRow)
    const staminaMaxInput = createLabeledNumberInput(staminaRow, 'character.stamina_max', {min: '1', step: '1', value: '20'})
    registerFormula(staminaRow, staminaMaxInput, () => [], () => [], staminaHead, closeFormulaRow(staminaRow))

    const staminaRegenRateRow = formulaRow()
    const staminaRegenRateHead = openAttributeRow(staminaRegenRateRow)
    const staminaRegenRateInput = createLabeledNumberInput(staminaRegenRateRow, 'character.stamina_regen_rate', {min: '0', step: '0.1', value: '2'})
    registerFormula(
        staminaRegenRateRow,
        staminaRegenRateInput,
        () => [],
        () => [...weaponStaminaTerms(weapon => weapon.stamina?.regen), ...staminaRegenTermsOf(resolvedArmor(), resolvedLimb())],
        staminaRegenRateHead,
        closeFormulaRow(staminaRegenRateRow),
    )

    const staminaRegenDelayRow = document.createElement('div')
    el.appendChild(staminaRegenDelayRow)
    const staminaRegenDelayInput = createLabeledNumberInput(staminaRegenDelayRow, 'character.stamina_regen_delay', {min: '0', step: '0.1', value: '0.5'})

    const staminaDrainKeys: readonly {key: StaminaDrainState; labelKey: StringLocaleKey}[] = [
        {key: 'sprinting', labelKey: 'character.stamina_drain_sprinting'},
        {key: 'flying', labelKey: 'character.stamina_drain_flying'},
        {key: 'blocking', labelKey: 'character.stamina_drain_blocking'},
    ]
    const staminaDrainInputs = new Map<StaminaDrainState, HTMLInputElement>()
    for (const entry of staminaDrainKeys) {
        const row = formulaRow()
        const head = openAttributeRow(row)
        const input = createLabeledNumberInput(row, entry.labelKey, {min: '0', step: '0.05', value: '0.2'})
        registerFormula(
            row,
            input,
            () => [],
            () => [...weaponStaminaTerms(weapon => weapon.stamina?.drain?.[entry.key]), ...staminaDrainTermsOf(entry.key, resolvedArmor(), resolvedLimb())],
            head,
            closeFormulaRow(row),
        )
        staminaDrainInputs.set(entry.key, input)
    }

    const staminaEntryKeys: readonly {key: StaminaEntryAction; labelKey: StringLocaleKey}[] = [
        {key: 'attack', labelKey: 'character.stamina_entry_attack'},
        {key: 'roll', labelKey: 'character.stamina_entry_roll'},
        {key: 'jump', labelKey: 'character.stamina_entry_jump'},
    ]
    const staminaEntryInputs = new Map<StaminaEntryAction, HTMLInputElement>()
    for (const entry of staminaEntryKeys) {
        const row = formulaRow()
        const head = openAttributeRow(row)
        const input = createLabeledNumberInput(row, entry.labelKey, {min: '0', step: '0.1', value: '0.5'})
        registerFormula(
            row,
            input,
            () => [],
            () => [...weaponStaminaTerms(weapon => weapon.stamina?.entry?.[entry.key]), ...staminaEntryTermsOf(entry.key, resolvedArmor(), resolvedLimb())],
            head,
            closeFormulaRow(row),
        )
        staminaEntryInputs.set(entry.key, input)
    }

    /* 装备 / 武器下拉与基础值输入变更即时重算公式（武器决定攻击行的加值项） */
    for (const select of armorSelects.values()) select.onchange = refreshStatFormulas
    for (const select of limbSelects.values()) select.onchange = refreshStatFormulas
    weaponSelect.addEventListener('change', refreshStatFormulas)
    offhandSelect.addEventListener('change', refreshStatFormulas)
    for (const entry of statFormulas) entry.base.addEventListener('input', refreshStatFormulas)

    /** 读取基础防御（负值/空值安全回退 0） */
    const readBaseDefense = (): DefenseProfile => ({
        physical: Math.max(0, parseFloat(baseDefPhys.value) || 0),
        magic: Math.max(0, parseFloat(baseDefMagic.value) || 0),
    })

    /** 读取基础攻击加成（负值/空值安全回退 0） */
    const readBaseAttack = (): DamageTypeProfile => ({
        physical: Math.max(0, parseFloat(baseAtkPhys.value) || 0),
        magic: Math.max(0, parseFloat(baseAtkMagic.value) || 0),
    })

    /* 动态字段（坐标 / 朝向 / 当前生命 / 当前韧性）：逐帧实时同步运行时状态；
       用户一旦编辑即标记为「待应用」，在 Apply 或重新渲染前跳过刷新，避免覆盖尚未提交的输入 */
    const dirtyDynamic = new Set<HTMLInputElement>()
    for (const input of [posX, posY, posZ, facingDeg, curHP, poiseInput, curStamina]) {
        input.addEventListener('input', () => dirtyDynamic.add(input))
    }

    /* 锁定点区：默认身体中心点（不可编辑）+ 可增删改的关节锁定点（关节 id + 关节本地偏移） */
    el.appendChild(createSection('character.section.lock_points'))
    const defaultLockPointTag = document.createElement('div')
    defaultLockPointTag.className = 'dc-hint'
    defaultLockPointTag.style.cssText = 'margin-bottom:2px'
    localizeText(defaultLockPointTag, 'character.default_lock_point')
    el.appendChild(defaultLockPointTag)

    const lockPointsContainer = document.createElement('div')
    lockPointsContainer.className = 'dc-scroll'
    lockPointsContainer.style.cssText = 'max-height:120px;margin:2px 0'
    el.appendChild(lockPointsContainer)

    const addLockPointBtn = document.createElement('button')
    addLockPointBtn.className = 'dc-btn'
    localizeText(addLockPointBtn, 'character.add_lock_point')
    addLockPointBtn.style.cssText = 'font-size:12px'
    el.appendChild(addLockPointBtn)

    let cachedLockPoints: LockPointEditRow[] = []

    const refreshLockPointList = (): void => {
        lockPointsContainer.innerHTML = ''
        for (let index = 0; index < cachedLockPoints.length; index++) {
            const point = cachedLockPoints[index]
            const row = document.createElement('div')
            row.className = 'lock-point-row dc-row'
            row.style.cssText = 'gap:4px;font-size:11px;padding:2px 0'
            const jointSelect = document.createElement('select')
            jointSelect.className = 'lock-point-joint dc-select'
            jointSelect.style.cssText = 'max-width:118px;font-size:11px'
            for (const option of JOINT_LOCK_POINT_OPTIONS) {
                const o = document.createElement('option')
                o.value = option.id
                localizeApply(o, el => { el.textContent = `${humanoidJointDisplayName(option.id, option.name)} (${option.id})` })
                jointSelect.appendChild(o)
            }
            jointSelect.value = point.jointId
            jointSelect.onchange = () => { point.jointId = jointSelect.value }
            row.appendChild(jointSelect)
            for (let axis = 0; axis < point.offset.length; axis++) {
                const input = createLabeledNumberInput(row, OFFSET_AXIS_LABELS[axis], {step: '0.01', style: 'width:42px'})
                input.classList.add('lock-point-offset')
                input.value = point.offset[axis]
                input.oninput = () => { point.offset[axis] = input.value }
            }
            const delBtn = document.createElement('button')
            delBtn.className = 'dc-list-del'
            delBtn.appendChild(createIcon('close', {size: 'sm'}))
            delBtn.onclick = () => { cachedLockPoints.splice(index, 1); refreshLockPointList() }
            row.appendChild(delBtn)
            lockPointsContainer.appendChild(row)
        }
    }

    addLockPointBtn.onclick = () => {
        cachedLockPoints.push({jointId: LOCK_POINT_DEFAULT_JOINT, offset: ['0', '0', '0']})
        refreshLockPointList()
    }

    el.appendChild(createSection('character.section.player'))
    const playerRow = document.createElement('div')
    playerRow.className = 'dc-row'
    const playerCheck = document.createElement('input')
    playerCheck.type = 'checkbox'
    playerCheck.className = 'dc-check'
    playerCheck.id = 'chk-player'
    const playerLabel = document.createElement('label')
    playerLabel.className = 'dc-label'
    playerLabel.htmlFor = 'chk-player'
    localizeText(playerLabel, 'character.mark_player')
    playerLabel.style.cssText = 'cursor:pointer'
    playerRow.appendChild(playerCheck)
    playerRow.appendChild(playerLabel)
    el.appendChild(playerRow)

    /* AI 策略区（仅非玩家角色可见） */
    const aiSection = createSection('character.section.ai')
    el.appendChild(aiSection)

    /* 和平策略下拉框 */
    const peaceRow = document.createElement('div')
    peaceRow.className = 'dc-row'
    const peaceLabel = document.createElement('label')
    peaceLabel.className = 'dc-label'
    appendLocalizedText(peaceLabel, 'character.peace_label')
    peaceLabel.appendChild(document.createTextNode(' '))
    const peaceSelect = document.createElement('select')
    peaceSelect.className = 'dc-select'
    for (const s of PEACE_SUB_STRATEGIES) {
        const o = document.createElement('option')
        o.value = s
        localizeText(o, s === 'patrol' ? 'character.peace.patrol' : 'character.peace.build')
        peaceSelect.appendChild(o)
    }
    peaceLabel.appendChild(peaceSelect)
    peaceRow.appendChild(peaceLabel)
    el.appendChild(peaceRow)

    /* 战斗策略下拉框 */
    const combatRow = document.createElement('div')
    combatRow.className = 'dc-row'
    const combatLabel = document.createElement('label')
    combatLabel.className = 'dc-label'
    appendLocalizedText(combatLabel, 'character.combat_label')
    combatLabel.appendChild(document.createTextNode(' '))
    const combatSelect = document.createElement('select')
    combatSelect.className = 'dc-select'
    const COMBAT_OPTIONS: ReadonlyArray<{value: string; labelKey: StringLocaleKey}> = [
        {value: 'tactical', labelKey: 'character.combat.tactical'},
        {value: 'aggressive', labelKey: 'character.combat.aggressive'},
        {value: 'cowardly', labelKey: 'character.combat.cowardly'},
    ]
    for (const opt of COMBAT_OPTIONS) {
        const o = document.createElement('option')
        o.value = opt.value
        localizeText(o, opt.labelKey)
        combatSelect.appendChild(o)
    }
    combatLabel.appendChild(combatSelect)
    combatRow.appendChild(combatLabel)
    el.appendChild(combatRow)

    /* 行为原点策略下拉框 + 漫游者更新间隔（同处一行） */
    const originRow = document.createElement('div')
    originRow.className = 'dc-row'
    const originLabel = document.createElement('label')
    originLabel.className = 'dc-label'
    appendLocalizedText(originLabel, 'character.origin_label')
    originLabel.appendChild(document.createTextNode(' '))
    const originSelect = document.createElement('select')
    originSelect.className = 'dc-select'
    for (const s of ORIGIN_SUB_STRATEGIES) {
        const o = document.createElement('option')
        o.value = s
        localizeText(o, ORIGIN_LABELS[s])
        originSelect.appendChild(o)
    }
    originLabel.appendChild(originSelect)
    originRow.appendChild(originLabel)
    /* 更新间隔与原点策略同排（仅 roamer 策略可见，隐藏时仅收起该 label 而非整行） */
    const originIntervalInput = createLabeledNumberInput(originRow, 'character.origin.interval', {min: '1', step: '1', value: '20'})
    el.appendChild(originRow)

    /* 当前行为原点坐标（只读展示：随策略迁移实时刷新） */
    const originCoordsTag = document.createElement('div')
    originCoordsTag.id = 'origin-coords'
    originCoordsTag.className = 'dc-hint'
    originCoordsTag.style.cssText = 'margin-bottom:4px;white-space:pre-line'
    el.appendChild(originCoordsTag)

    /* 追击活动半径输入 */
    const chaseRadiusRow = document.createElement('div')
    chaseRadiusRow.className = 'dc-row'
    el.appendChild(chaseRadiusRow)
    const chaseRadiusInput = createLabeledNumberInput(chaseRadiusRow, 'character.chase_radius_label', {min: '0', step: '1', value: '20'})

    /* AI 反应式举盾窗口 / 冷却（仅非玩家 AI） */
    const blockReactionRow = document.createElement('div')
    blockReactionRow.className = 'dc-row'
    el.appendChild(blockReactionRow)
    const aiBlockDurationInput = createLabeledNumberInput(blockReactionRow, 'character.ai_block_duration_label', {min: '0.1', step: '0.1', value: '0.4'})
    const aiBlockCooldownInput = createLabeledNumberInput(blockReactionRow, 'character.ai_block_cooldown_label', {min: '0.1', step: '0.1', value: '1.2'})

    /* 导航感知开关 */
    const navRow = document.createElement('div')
    navRow.className = 'dc-row'
    navRow.style.cssText = 'margin-top:4px'
    const navCheck = document.createElement('input')
    navCheck.type = 'checkbox'
    navCheck.className = 'dc-check'
    navCheck.id = 'chk-nav'
    const navLabel = document.createElement('label')
    navLabel.className = 'dc-label'
    navLabel.htmlFor = 'chk-nav'
    localizeText(navLabel, 'character.enable_nav')
    navLabel.style.cssText = 'cursor:pointer'
    navRow.appendChild(navCheck)
    navRow.appendChild(navLabel)
    el.appendChild(navRow)

    /* 关闭 AI：勾选后停止该角色的 AI 输入（保持静止），不影响全局 AI 系统开关 */
    const aiDisabledRow = document.createElement('div')
    aiDisabledRow.className = 'dc-row'
    aiDisabledRow.style.cssText = 'margin-top:4px'
    const aiDisabledCheck = document.createElement('input')
    aiDisabledCheck.type = 'checkbox'
    aiDisabledCheck.className = 'dc-check'
    aiDisabledCheck.id = 'chk-ai-disabled'
    const aiDisabledLabel = document.createElement('label')
    aiDisabledLabel.className = 'dc-label'
    aiDisabledLabel.htmlFor = 'chk-ai-disabled'
    localizeText(aiDisabledLabel, 'character.disable_ai')
    aiDisabledLabel.style.cssText = 'cursor:pointer'
    aiDisabledRow.appendChild(aiDisabledCheck)
    aiDisabledRow.appendChild(aiDisabledLabel)
    el.appendChild(aiDisabledRow)

    /* 建造配置区（仅 build 策略可见）：标题与全部控件包进同一容器，统一显隐 */
    const buildPanel = document.createElement('div')
    el.appendChild(buildPanel)
    buildPanel.appendChild(createSection('character.section.build'))
    const buildIntervalInput = createLabeledNumberInput(buildPanel, 'character.build_interval', {min: '0.5', step: '0.1', value: '3'})
    const buildBoxTypesLabel = document.createElement('label')
    buildBoxTypesLabel.className = 'dc-label'
    localizeText(buildBoxTypesLabel, 'character.box_types')
    buildPanel.appendChild(buildBoxTypesLabel)
    buildPanel.appendChild(document.createElement('br'))

    /* 箱型概览列表容器 */
    const boxTypesContainer = document.createElement('div')
    boxTypesContainer.className = 'dc-scroll'
    boxTypesContainer.style.cssText = 'max-height:120px;margin:4px 0'
    buildPanel.appendChild(boxTypesContainer)

    /* 添加箱型按钮 */
    const addBoxTypeBtn = document.createElement('button')
    addBoxTypeBtn.className = 'dc-btn'
    localizeText(addBoxTypeBtn, 'character.add_box_type')
    addBoxTypeBtn.style.cssText = 'font-size:12px;margin-top:4px'
    buildPanel.appendChild(addBoxTypeBtn)
    buildPanel.appendChild(document.createElement('br'))

    /* 箱型详细配置弹出面板 */
    const detailPanel = document.createElement('div')
    detailPanel.style.cssText = 'display:none;background:var(--dc-bg-3);border:1px solid var(--dc-border);padding:8px;border-radius:var(--dc-radius);margin-top:6px'
    const detailTitle = document.createElement('div')
    detailTitle.className = 'dc-text-gold'
    detailTitle.style.cssText = 'font-weight:700;font-size:12px;margin-bottom:4px'
    detailPanel.appendChild(detailTitle)
    const detailFields = document.createElement('div')
    detailPanel.appendChild(detailFields)
    buildPanel.appendChild(detailPanel)

    /* 建造配置区显隐：仅非玩家且和平策略为 build 时展示，隐藏时收起详情弹窗 */
    const applyBuildVisibility = (peaceStrategy: string, isPlayer: boolean): void => {
        const show = !isPlayer && peaceStrategy === 'build'
        buildPanel.style.display = show ? '' : 'none'
        if (!show) detailPanel.style.display = 'none'
    }

    /* 原点策略区显隐：玩家隐藏整组；漫游者间隔仅 roamer 策略展示；原点坐标随之显隐 */
    const applyOriginVisibility = (originStrategy: string, isPlayer: boolean): void => {
        originRow.style.display = isPlayer ? 'none' : ''
        originIntervalInput.parentElement!.style.display = (!isPlayer && originStrategy === 'roamer') ? '' : 'none'
        originCoordsTag.style.display = isPlayer ? 'none' : ''
        chaseRadiusInput.parentElement!.style.display = isPlayer ? 'none' : ''
        blockReactionRow.style.display = isPlayer ? 'none' : ''
    }

    /** 玩家标记相关的面板显隐（仅更新界面；运行时标记在 Apply 时写入） */
    const applyPlayerPanelVisibility = (isPlayer: boolean): void => {
        aiSection.style.display = isPlayer ? 'none' : ''
        peaceRow.style.display = isPlayer ? 'none' : ''
        combatRow.style.display = isPlayer ? 'none' : ''
        navRow.style.display = isPlayer ? 'none' : ''
        aiDisabledRow.style.display = isPlayer ? 'none' : ''
        applyBuildVisibility(peaceSelect.value, isPlayer)
        applyOriginVisibility(originSelect.value, isPlayer)
    }

    /* 勾选玩家时立即更新面板显隐，无需等待 Apply */
    playerCheck.addEventListener('change', () => applyPlayerPanelVisibility(playerCheck.checked))

    const {container: btnRow, applyBtn, deleteBtn} = createButtonRow()
    el.appendChild(btnRow)

    peaceSelect.onchange = () => {
        applyBuildVisibility(peaceSelect.value, playerCheck.checked)
    }

    originSelect.onchange = () => {
        applyOriginVisibility(originSelect.value, playerCheck.checked)
    }

    /** 按武器类型显示远程弹道 / 蓄力字段（主手与副手各自独立） */
    const showAttackFields = (fields: AttackFields, weapon: WeaponConfig | undefined): void => {
        const isRanged = weapon !== undefined && weapon.type === 'ranged'
        fields.atkRange.parentElement!.style.display = isRanged ? '' : 'none';
        [fields.bulletSpeed, fields.bulletKB, fields.bulletLife].forEach(input => {
            input.parentElement!.style.display = isRanged ? '' : 'none'
        })
        const chargeable = weapon !== undefined && chargeTuningOfWeapon(weapon) !== undefined
        ;[fields.atkChargeMult, fields.atkChargeTime].forEach(input => {
            input.parentElement!.style.display = chargeable ? '' : 'none'
        })
    }

    /** 副手攻击数值区显隐：体形无 off_hand 槽时整组隐藏 */
    const applyOffhandFieldVisibility = (hasOffhand: boolean): void => {
        offhandAttackTitle.style.display = hasOffhand ? '' : 'none'
        offhandAttackHint.style.display = hasOffhand ? '' : 'none'
        if (hasOffhand) {
            showAttackFields(offhandAttackFields, selectedWeaponOf(offhandSelect))
            return
        }
        for (const input of [offhandAttackFields.atkDmg, offhandAttackFields.atkCD, offhandAttackFields.atkChargeMult,
            offhandAttackFields.atkChargeTime, offhandAttackFields.atkRange, offhandAttackFields.bulletSpeed,
            offhandAttackFields.bulletKB, offhandAttackFields.bulletLife]) {
            input.parentElement!.style.display = 'none'
        }
    }

    /** 由当前手所选武器 + 数值输入构造攻击配置（动作时长 / 动画仍由武器模组决定） */
    const attackConfigOf = (weapon: WeaponConfig | undefined, fields: AttackFields, fallbackId: string): AttackConfig => {
        const damage = parseFloat(fields.atkDmg.value)
        const cooldown = parseFloat(fields.atkCD.value)
        const chargeMult = parseFloat(fields.atkChargeMult.value)
        const chargeTime = parseFloat(fields.atkChargeTime.value)
        const chargeable = weapon !== undefined && chargeTuningOfWeapon(weapon) !== undefined
        return {
            weaponId: weapon?.id ?? fallbackId,
            ...(isNaN(damage) ? {} : {damage}),
            ...(isNaN(cooldown) ? {} : {cooldown}),
            ...(chargeable && !(isNaN(chargeMult) && isNaN(chargeTime)) ? {charge: {
                ...(isNaN(chargeMult) ? {} : {maxChargeMultiplier: chargeMult}),
                ...(isNaN(chargeTime) ? {} : {maxChargeTime: chargeTime}),
            }} : {}),
            ...(weapon !== undefined && weapon.type === 'ranged'
                ? {ranged: {
                    range: parseFloat(fields.atkRange.value),
                    bulletSpeed: parseFloat(fields.bulletSpeed.value),
                    bulletKnockback: parseFloat(fields.bulletKB.value),
                    bulletLifetime: parseFloat(fields.bulletLife.value),
                }}
                : {}),
        }
    }

    weaponSelect.onchange = () => {
        if (weaponSelect.value.length > 0) autoFillFromWeapon(weaponSelect.value, mainAttackFields, weaponTag)
        showAttackFields(mainAttackFields, selectedWeaponOf(weaponSelect))
        updateOffhandAvailability()
        rebuildAttackModuleOptions()
    }

    offhandSelect.onchange = () => {
        if (offhandSelect.value.length > 0) autoFillFromWeapon(offhandSelect.value, offhandAttackFields)
        showAttackFields(offhandAttackFields, selectedWeaponOf(offhandSelect))
        rebuildAttackModuleOptions()
    }

    const getSelected = (): CharacterEntity | undefined => {
        const id = ctx.getSelectedId()
        if (id === undefined) return undefined
        return ctx.getAll().find(c => c.state.identity.id === id)
    }

    /** 武器标签文本（当前选中武器 + 伤害类型；随语言切换重译） */
    const renderWeaponTag = (): string => {
        const sel = getSelected()
        if (sel === undefined) return ''
        const weapon = sel.state.combat.weapon
        const damageTypeLabel = `  ·  ${translate(DAMAGE_TYPE_LABELS[weapon.damageType])}`
        const name = weaponDisplayName(weapon)
        return weapon.type === 'ranged'
            ? [name, ...rangedModeTags(weapon)].join('  ') + damageTypeLabel
            : name + damageTypeLabel
    }

    /** 当前攻击段标签文本（武器名 · 段名 / 待机；随语言切换重译） */
    const renderAttackSegmentTag = (): string => {
        const sel = getSelected()
        if (sel === undefined) return ''
        const name = weaponDisplayName(sel.state.combat.weapon)
        const activeSegment = sel.state.combat.activeSegment
        return activeSegment === undefined
            ? `${name} · ${translate('character.idle')}`
            : `${name} · ${segmentDisplayName(activeSegment)}`
    }
    localizeApply(weaponTag, el => { el.textContent = renderWeaponTag() })
    localizeApply(attackSegmentTag, el => { el.textContent = renderAttackSegmentTag() })

    /** 当前副手选择（空 value = 无副手） */
    const selectedOffhandWeapon = (): WeaponConfig | undefined => selectedWeaponOf(offhandSelect)

    /** 主手为远程时副手不参与（禁用选择；数据保留，切回近战恢复展示与可用性） */
    const updateOffhandAvailability = (): void => {
        const main = selectedWeaponOf(weaponSelect)
        offhandSelect.disabled = main !== undefined && main.type === 'ranged'
    }

    /** 武器槽下拉（主手槽以外、off_hand 以外的额外槽位） */
    const extraWeaponSlotSelects = new Map<string, HTMLSelectElement>()

    /** 当前体形的首个武器槽 = 主武器槽 */
    const primarySlotOf = (form: BodyForm): string | undefined =>
        form.equipSlots.find(slot => slot.kind === 'weapon')?.bodyPart

    /**
     * 重建攻击模组选项：按**面板当前选中的全部武器槽**（主手 / 副手 / 额外槽）解析可用模组，
     * 不读取运行时装备。这样切换武器下拉后，选项立即反映「双手同类武器可双持」等可用性，
     * 无需先 Apply 再重开面板。
     */
    const rebuildAttackModuleOptions = (): void => {
        const sel = getSelected()
        const previous = attackModuleSelect.value
        attackModuleSelect.innerHTML = ''
        const form = bodyFormOf(bodyFormSelect.value)
        const slots = new Map<string, WeaponRuntime>()
        const primarySlot = primarySlotOf(form)
        if (primarySlot !== undefined && weaponSelect.value.length > 0) {
            slots.set(primarySlot, createWeaponRuntime(weaponSelect.value))
        }
        const hasOffhand = form.equipSlots.some(slot => slot.kind === 'weapon' && slot.bodyPart === 'off_hand')
        if (hasOffhand && offhandSelect.value.length > 0) {
            slots.set('off_hand', createWeaponRuntime(offhandSelect.value))
        }
        for (const [slot, select] of extraWeaponSlotSelects) {
            if (select.value.length > 0) slots.set(slot, createWeaponRuntime(select.value))
        }
        const modules = resolveAttackModules(slots)
        for (const [moduleId, module] of modules) {
            const option = document.createElement('option')
            option.value = moduleId
            localizeApply(option, el => { el.textContent = translate(module.def.nameKey) })
            attackModuleSelect.appendChild(option)
        }
        /* 优先保留面板原选择；不可用时回退运行时当前模组，再回退首个可用模组 */
        const runtimeModule = sel?.state.combat.attackModule
        const preferred = modules.has(previous)
            ? previous
            : runtimeModule !== undefined && modules.has(runtimeModule)
                ? runtimeModule
                : undefined
        attackModuleSelect.value = preferred ?? modules.keys().next().value ?? ''
        attackModuleHint.style.display = modules.size <= 1 ? 'none' : ''
    }

    /** 重建额外武器槽下拉（狼头/爪、马蹄、龙翼爪/吐息等） */
    const rebuildExtraWeaponSlots = (form: BodyForm, sel: CharacterEntity | undefined): void => {
        extraWeaponRows.replaceChildren()
        extraWeaponSlotSelects.clear()
        const primary = primarySlotOf(form)
        for (const slot of form.equipSlots) {
            if (slot.kind !== 'weapon' || slot.bodyPart === primary || slot.bodyPart === 'off_hand') continue
            const row = document.createElement('div')
            row.className = 'dc-row'
            const label = document.createElement('label')
            label.className = 'dc-label'
            if (slot.nameKey !== undefined) appendLocalizedText(label, slot.nameKey)
            else label.textContent = equipBodyPartLabelKey(slot.bodyPart) !== undefined
                ? translate(equipBodyPartLabelKey(slot.bodyPart)!)
                : slot.bodyPart
            label.appendChild(document.createTextNode(' '))
            const select = document.createElement('select')
            select.id = `weapon-slot-${slot.bodyPart}`
            select.className = 'dc-select'
            select.style.cssText = 'max-width:180px'
            fillWeaponSelect(select, false, form, slot.bodyPart)
            const current = sel?.state.combat.equipment.weapon[slot.bodyPart]
                ?? form.defaultWeaponLoadout[slot.bodyPart]
            if (current !== undefined) select.value = current
            select.addEventListener('change', refreshStatFormulas)
            /* 额外槽（如吐息）同样参与可用攻击模组解析，切换后即时刷新模组选项 */
            select.addEventListener('change', () => rebuildAttackModuleOptions())
            label.appendChild(select)
            row.appendChild(label)
            extraWeaponRows.appendChild(row)
            extraWeaponSlotSelects.set(slot.bodyPart, select)
        }
    }

    /** 体形下拉预览：立即按目标体形重建武器 / 装备候选项与显隐（不写入运行时，Apply 时提交） */
    const previewBodyForm = (form: BodyForm): void => {
        handednessLabel.style.display = form.editor.handedness ? '' : 'none'
        applyEquipVisibility(form.id)
        rebuildEquipSelects(form)
        const primarySlot = primarySlotOf(form)
        fillWeaponSelect(weaponSelect, false, form, primarySlot)
        fillWeaponSelect(offhandSelect, false, form, 'off_hand')
        const hasOffhand = form.equipSlots.some(slot => slot.kind === 'weapon' && slot.bodyPart === 'off_hand')
        offhandRow.style.display = hasOffhand ? '' : 'none'
        updateOffhandAvailability()
        rebuildExtraWeaponSlots(form, undefined)
        const primaryDefault = primarySlot !== undefined ? form.defaultWeaponLoadout[primarySlot] : undefined
        if (primaryDefault !== undefined) weaponSelect.value = primaryDefault
        const offhandDefault = form.defaultWeaponLoadout.off_hand
        if (offhandDefault !== undefined) offhandSelect.value = offhandDefault
        const main = selectedWeaponOf(weaponSelect)
        const offhand = selectedWeaponOf(offhandSelect)
        if (main !== undefined) autoFillFromWeapon(main.id, mainAttackFields, weaponTag)
        else weaponTag.textContent = ''
        if (offhand !== undefined) autoFillFromWeapon(offhand.id, offhandAttackFields)
        showAttackFields(mainAttackFields, main)
        showAttackFields(offhandAttackFields, offhand)
        applyOffhandFieldVisibility(hasOffhand)
        refreshStatFormulas()
        rebuildAttackModuleOptions()
    }

    /* 切换基础模组时立即刷新面板武器 / 装备候选项与显隐，无需等待 Apply */
    bodyFormSelect.addEventListener('change', () => previewBodyForm(bodyFormOf(bodyFormSelect.value)))

    /* 运行时箱型配置缓存（preset 为字符串，提交时经 isBoxPresetId 校验） */
    let cachedBoxTypes: Array<{
        preset: string
        probability: string
        minWidth: string; maxWidth: string
        minHeight: string; maxHeight: string
        minDepth: string; maxDepth: string
        mass: string; friction: string
    }> = []

    const refreshBoxTypeList = (): void => {
        boxTypesContainer.innerHTML = ''
        for (let i = 0; i < cachedBoxTypes.length; i++) {
            const bt = cachedBoxTypes[i]
            const row = document.createElement('div')
            row.className = 'dc-row'
            row.style.cssText = 'gap:4px;font-size:11px;padding:2px 0;cursor:pointer'
            row.textContent = `${presetDisplayName(bt.preset)} (${bt.probability}) ${bt.minWidth}-${bt.maxWidth}×${bt.minHeight}-${bt.maxHeight}×${bt.minDepth}-${bt.maxDepth}`
            row.title = translate('character.detail_hint')
            const delBtn = document.createElement('button')
            delBtn.className = 'dc-list-del'
            delBtn.appendChild(createIcon('close', {size: 'sm'}))
            delBtn.style.cssText = 'margin-left:auto'
            delBtn.onclick = (e) => { e.stopPropagation(); cachedBoxTypes.splice(i, 1); refreshBoxTypeList() }
            row.appendChild(delBtn)
            row.onclick = () => showDetail(i)
            boxTypesContainer.appendChild(row)
        }
    }

    const showDetail = (idx: number): void => {
        if (idx < 0 || idx >= cachedBoxTypes.length) { detailPanel.style.display = 'none'; return }
        const bt = cachedBoxTypes[idx]
        detailTitle.textContent = translate({key: 'character.detail_edit_title', args: [presetDisplayName(bt.preset)]})
        detailFields.innerHTML = ''
        /* 特性预设下拉：选项为全部预设；非法 / 未知值不预选 */
        const presetRow = document.createElement('div')
        presetRow.className = 'dc-row'
        presetRow.style.cssText = 'gap:4px;margin:2px 0'
        const presetLbl = document.createElement('span')
        presetLbl.textContent = translate('character.field.preset')
        presetLbl.className = 'dc-label'
        presetLbl.style.cssText = 'font-size:11px;width:100px'
        const presetSel = document.createElement('select')
        presetSel.className = 'dc-select'
        presetSel.style.cssText = 'font-size:11px'
        for (const preset of BOX_PRESET_IDS) {
            const opt = document.createElement('option')
            opt.value = preset
            localizeText(opt, BOX_PRESET_LABEL_KEYS[preset])
            presetSel.appendChild(opt)
        }
        presetSel.value = isBoxPresetId(bt.preset) ? bt.preset : ''
        presetSel.onchange = () => { bt.preset = presetSel.value; refreshBoxTypeList() }
        presetRow.appendChild(presetLbl); presetRow.appendChild(presetSel)
        detailFields.appendChild(presetRow)
        const addField = (labelKey: StringLocaleKey, key: keyof typeof bt): void => {
            const div = document.createElement('div')
            div.className = 'dc-row'
            div.style.cssText = 'gap:4px;margin:2px 0'
            const lbl = document.createElement('span')
            lbl.textContent = translate(labelKey)
            lbl.className = 'dc-label'
            lbl.style.cssText = 'font-size:11px;width:100px'
            const inp = document.createElement('input')
            inp.type = 'text'; inp.className = 'dc-input'; inp.style.cssText = 'width:60px;font-size:11px'
            inp.value = String(bt[key] ?? '')
            inp.oninput = () => { (bt as Record<string, string>)[key] = inp.value; refreshBoxTypeList() }
            div.appendChild(lbl); div.appendChild(inp)
            detailFields.appendChild(div)
        }
        addField('character.field.probability', 'probability')
        addField('character.field.min_w', 'minWidth'); addField('character.field.max_w', 'maxWidth')
        addField('character.field.min_h', 'minHeight'); addField('character.field.max_h', 'maxHeight')
        addField('character.field.min_d', 'minDepth'); addField('character.field.max_d', 'maxDepth')
        addField('character.field.mass', 'mass')
        addField('character.field.friction', 'friction')
        const closeBtn = document.createElement('button')
        closeBtn.className = 'dc-btn'
        closeBtn.textContent = translate('character.done')
        closeBtn.style.cssText = 'font-size:11px;margin-top:4px'
        closeBtn.onclick = () => { detailPanel.style.display = 'none' }
        detailFields.appendChild(closeBtn)
        detailPanel.style.display = 'block'
    }

    addBoxTypeBtn.onclick = () => {
        cachedBoxTypes.push({
            preset: 'common', probability: '0',
            minWidth: '0.5', maxWidth: '2',
            minHeight: '0.5', maxHeight: '2',
            minDepth: '0.5', maxDepth: '2',
            mass: '1', friction: '0.3',
        })
        refreshBoxTypeList()
    }

    /** 刷新当前行为原点坐标展示（玩家或 AI 未激活时留空） */
    const refreshOriginValue = (sel: CharacterEntity | undefined): void => {
        const origin = sel ? ctx.getOrigin?.(sel.state.identity.id) : undefined
        originCoordsTag.textContent = origin
            ? `${translate('character.origin.current')}: (${origin.x.toFixed(2)}, ${origin.y.toFixed(2)}, ${origin.z.toFixed(2)})`
            : ''
    }

    /** 逐帧刷新动态字段：仅跳过当前聚焦的输入框，其余实时同步运行时状态（坐标 / 朝向 / 当前生命 / 当前韧性 / 原点） */
    const refreshLiveValues = (): void => {
        const sel = getSelected()
        if (!sel) {
            originCoordsTag.textContent = ''
            return
        }
        const focus = document.activeElement
        const setIfUnfocused = (input: HTMLInputElement, value: string): void => {
            if (input !== focus && !dirtyDynamic.has(input)) input.value = value
        }
        setIfUnfocused(posX, sel.mesh.position.x.toFixed(2))
        setIfUnfocused(posY, sel.mesh.position.y.toFixed(2))
        setIfUnfocused(posZ, sel.mesh.position.z.toFixed(2))
        setIfUnfocused(facingDeg, String(Math.round(ctx.getFacing?.(sel.state.identity.id) ?? 0)))
        setIfUnfocused(curHP, formatNumber(sel.state.combat.health))
        setIfUnfocused(poiseInput, formatNumber(sel.state.combat.poise))
        setIfUnfocused(curStamina, formatNumber(sel.state.stamina.current))
        refreshOriginValue(sel)
    }

    /** 刷新全部配置字段（仅 render 时调用一次） */
    const refreshFullConfig = (): void => {
        const sel = getSelected()
        if (!sel) return
        /* 重新回显即清除「待应用」标记：面板显示值与运行时状态重新对齐 */
        dirtyDynamic.clear()

        speed.value = String(sel.state.config.speed)
        jumpH.value = String(sel.state.config.jumpHeight)
        scale.value = String(sel.state.config.scale)
        const selectedForm = bodyFormOf(sel.state.config.bodyFormId)
        handednessSelect.value = humanoidBodyStateOf(sel.state.bodyState).handedness
        handednessLabel.style.display = selectedForm.editor.handedness ? '' : 'none'
        bodyFormSelect.value = selectedForm.id
        applyEquipVisibility(sel.state.config.bodyFormId)
        rebuildEquipSelects(selectedForm)

        maxHP.value = String(sel.state.combat.maxHealth)
        curHP.value = String(sel.state.combat.health)
        faction.value = String(sel.state.combat.faction)
        tendSelect.value = sel.state.combat.tendencyConfig.tendencyId
        targetFactionsInput.value = sel.state.combat.tendencyConfig.targetFactions?.join(',') ?? ''
        showTargetFactions()

        /* 攻击区：装备武器 + 数值覆写（类型由武器决定，动作时长由武器模组决定，均不在面板暴露）。
         * 按当前体形重建武器选项（天然类别仅其所属体形可选）。 */
        const form = bodyFormOf(sel.state.config.bodyFormId)
        const primarySlot = primarySlotOf(form)
        fillWeaponSelect(weaponSelect, false, form, primarySlot)
        fillWeaponSelect(offhandSelect, false, form, 'off_hand')
        const hasOffhand = form.equipSlots.some(slot => slot.kind === 'weapon' && slot.bodyPart === 'off_hand')
        offhandRow.style.display = hasOffhand ? '' : 'none'
        rebuildExtraWeaponSlots(form, sel)
        const primaryWeaponId = primarySlot !== undefined ? sel.state.combat.equipment.weapon[primarySlot] : undefined
        weaponSelect.value = primaryWeaponId ?? ''
        const mainAttack = readRuntimeAttack(sel.state.combat.weapon, sel.state.combat.attacks)
        mainAttackFields.atkDmg.value = formatNumber(mainAttack.damage)
        mainAttackFields.atkCD.value = formatNumber(mainAttack.cooldown)
        if (mainAttack.charge !== undefined) {
            mainAttackFields.atkChargeMult.value = formatNumber(mainAttack.charge.maxChargeMultiplier)
            mainAttackFields.atkChargeTime.value = formatNumber(mainAttack.charge.maxChargeTime)
        }
        if (mainAttack.ranged !== undefined) {
            mainAttackFields.atkRange.value = formatNumber(mainAttack.ranged.range)
            mainAttackFields.bulletSpeed.value = formatNumber(mainAttack.ranged.bulletSpeed)
            mainAttackFields.bulletKB.value = formatNumber(mainAttack.ranged.bulletKnockback)
            mainAttackFields.bulletLife.value = formatNumber(mainAttack.ranged.bulletLifetime)
        }
        const offhandRuntime = sel.state.combat.offhand
        if (offhandRuntime === undefined) {
            const selectedOffhand = selectedWeaponOf(offhandSelect)
            if (selectedOffhand !== undefined) autoFillFromWeapon(selectedOffhand.id, offhandAttackFields)
        } else {
            const offhandAttack = readRuntimeAttack(offhandRuntime.weapon, offhandRuntime.attacks)
            offhandAttackFields.atkDmg.value = formatNumber(offhandAttack.damage)
            offhandAttackFields.atkCD.value = formatNumber(offhandAttack.cooldown)
            if (offhandAttack.charge !== undefined) {
                offhandAttackFields.atkChargeMult.value = formatNumber(offhandAttack.charge.maxChargeMultiplier)
                offhandAttackFields.atkChargeTime.value = formatNumber(offhandAttack.charge.maxChargeTime)
            }
            if (offhandAttack.ranged !== undefined) {
                offhandAttackFields.atkRange.value = formatNumber(offhandAttack.ranged.range)
                offhandAttackFields.bulletSpeed.value = formatNumber(offhandAttack.ranged.bulletSpeed)
                offhandAttackFields.bulletKB.value = formatNumber(offhandAttack.ranged.bulletKnockback)
                offhandAttackFields.bulletLife.value = formatNumber(offhandAttack.ranged.bulletLifetime)
            }
        }
        weaponTag.textContent = renderWeaponTag()
        attackSegmentTag.textContent = renderAttackSegmentTag()

        /* 副手武器与持握模式回显（未知 / 已移除的副手武器视为无） */
        const offhandWeapon = sel.state.combat.offhand?.weapon
        const offhandDefault = form.defaultWeaponLoadout.off_hand
        const offhandValid = offhandWeapon !== undefined && findWeaponLike(offhandWeapon.id) !== undefined
        offhandSelect.value = offhandValid
            ? offhandWeapon.id
            : offhandDefault !== undefined && findWeaponLike(offhandDefault) !== undefined
                ? offhandDefault
                : offhandSelect.options[0]?.value ?? ''
        updateOffhandAvailability()
        rebuildAttackModuleOptions()

        /* 护甲 / 肢体与防御回显：无效 / 槽位不匹配 / 跨体形的存档 id 显示为「无」 */
        echoEquipSelections(sel, form)
        baseDefPhys.value = formatNumber(sel.state.combat.baseDefense.physical)
        baseDefMagic.value = formatNumber(sel.state.combat.baseDefense.magic)
        baseAtkPhys.value = formatNumber(sel.state.combat.baseAttack.physical)
        baseAtkMagic.value = formatNumber(sel.state.combat.baseAttack.magic)
        poiseMaxInput.value = formatNumber(sel.state.combat.basePoiseMax)
        poiseInput.value = formatNumber(sel.state.combat.poise)
        poiseRegenDelayInput.value = formatNumber(sel.state.combat.poiseRegenDelay)
        poiseRegenRateInput.value = formatNumber(sel.state.combat.poiseRegenPerSec)
        knockdownDurationInput.value = formatNumber(sel.state.combat.knockdownDuration)
        getUpDurationInput.value = formatNumber(sel.state.combat.getUpDuration)

        /* 体力：面板显示基础配置（当前值逐帧刷新） */
        const staminaCfg = resolveStaminaConfig(sel.state.config)
        staminaMaxInput.value = formatNumber(staminaCfg.max)
        curStamina.value = formatNumber(sel.state.stamina.current)
        staminaRegenDelayInput.value = formatNumber(staminaCfg.regenDelay)
        staminaRegenRateInput.value = formatNumber(staminaCfg.regenPerSec)
        staminaDrainInputs.get('sprinting')!.value = formatNumber(staminaCfg.drainPerSec.sprinting)
        staminaDrainInputs.get('flying')!.value = formatNumber(staminaCfg.drainPerSec.flying)
        staminaDrainInputs.get('blocking')!.value = formatNumber(staminaCfg.drainPerSec.blocking)
        staminaEntryInputs.get('attack')!.value = formatNumber(staminaCfg.entryCost.attack)
        staminaEntryInputs.get('roll')!.value = formatNumber(staminaCfg.entryCost.roll)
        staminaEntryInputs.get('jump')!.value = formatNumber(staminaCfg.entryCost.jump)
        flightCheck.checked = sel.state.config.flightEnabled === true
        refreshStatFormulas()

        /* 额外锁定点回显（默认身体中心点固定，不在此列表） */
        cachedLockPoints = sel.state.lockPoints.map((point): LockPointEditRow => ({
            jointId: point.jointId,
            offset: [formatNumber(point.offset[0]), formatNumber(point.offset[1]), formatNumber(point.offset[2])],
        }))
        refreshLockPointList()

        playerCheck.checked = sel.state.identity.isPlayer
        peaceSelect.value = sel.state.ai.peaceStrategy
        combatSelect.value = sel.state.ai.combatStrategy
        navCheck.checked = sel.state.ai.navEnabled
        aiDisabledCheck.checked = sel.state.ai.aiEnabled === false
        originSelect.value = sel.state.ai.originStrategy
        originIntervalInput.value = formatNumber(sel.state.ai.originInterval)
        chaseRadiusInput.value = formatNumber(sel.state.ai.chaseLeashRadius)
        aiBlockDurationInput.value = formatNumber(sel.state.ai.aiBlockDuration)
        aiBlockCooldownInput.value = formatNumber(sel.state.ai.aiBlockCooldown)
        applyPlayerPanelVisibility(sel.state.identity.isPlayer)
        refreshOriginValue(sel)
        showAttackFields(mainAttackFields, selectedWeaponOf(weaponSelect))
        applyOffhandFieldVisibility(hasOffhand)
    }

    return {
        render: (container: HTMLElement) => {
            const sel = getSelected()
            if (!sel) return
            container.appendChild(el)
            el.style.display = 'block'

            refreshLiveValues()
            refreshFullConfig()

            const onApply = () => {
                const cur = getSelected()
                if (!cur) return
                ctx.setTransform(cur.state.identity.id,
                    {x: parseFloat(posX.value), y: parseFloat(posY.value), z: parseFloat(posZ.value)},
                    {x: 0, y: 0, z: 0},
                )
                /* 朝向（0-360°，0 = 世界 +Z 前方）：归一化后写入 facingAngles */
                const fd = parseFloat(facingDeg.value)
                if (!isNaN(fd)) ctx.setFacing?.(cur.state.identity.id, fd)
                if (playerCheck.checked) ctx.markPlayer(cur.state.identity.id)
                else if (cur.state.identity.isPlayer) ctx.unmarkPlayer()
                const isPlayer = playerCheck.checked
                applyPlayerPanelVisibility(isPlayer)
                ctx.setNavEnabled?.(cur.state.identity.id, navCheck.checked)
                ctx.setCharacterAIEnabled?.(cur.state.identity.id, !aiDisabledCheck.checked)
                const peaceStrat = peaceSelect.value
                if (isPeaceSubStrategy(peaceStrat)) {
                    ctx.setPeaceStrategy?.(cur.state.identity.id, peaceStrat)
                }
                const combatStrat = combatSelect.value
                if (isCombatSubStrategy(combatStrat)) {
                    ctx.setCombatStrategy?.(cur.state.identity.id, combatStrat)
                }
                /* 行为原点策略：切换时按策略复位原点（见 world.setOriginStrategy） */
                const originStrat = originSelect.value
                if (isOriginSubStrategy(originStrat)) {
                    ctx.setOriginStrategy?.(cur.state.identity.id, originStrat)
                }
                const originInterval = parseFloat(originIntervalInput.value)
                if (!isNaN(originInterval) && originInterval > 0) ctx.setOriginInterval?.(cur.state.identity.id, originInterval)
                const chaseRadius = parseFloat(chaseRadiusInput.value)
                if (!isNaN(chaseRadius) && chaseRadius > 0) ctx.setChaseLeashRadius?.(cur.state.identity.id, chaseRadius)
                const aiBlockDuration = parseFloat(aiBlockDurationInput.value)
                if (!isNaN(aiBlockDuration) && aiBlockDuration > 0) ctx.setAIBlockDuration?.(cur.state.identity.id, aiBlockDuration)
                const aiBlockCooldown = parseFloat(aiBlockCooldownInput.value)
                if (!isNaN(aiBlockCooldown) && aiBlockCooldown > 0) ctx.setAIBlockCooldown?.(cur.state.identity.id, aiBlockCooldown)
                /* 持久化建造配置：仅保留预设合法的条目（非法预设跳过，避免写入脏数据） */
                if (peaceStrat === 'build') {
                    const boxTypes: BoxSpawnEntry[] = []
                    for (const bt of cachedBoxTypes) {
                        if (!isBoxPresetId(bt.preset)) continue
                        boxTypes.push({
                            preset: bt.preset,
                            probability: parseFloat(bt.probability) || 0,
                            minWidth: parseFloat(bt.minWidth) || 0.5,
                            maxWidth: parseFloat(bt.maxWidth) || 2,
                            minHeight: parseFloat(bt.minHeight) || 0.5,
                            maxHeight: parseFloat(bt.maxHeight) || 2,
                            minDepth: parseFloat(bt.minDepth) || 0.5,
                            maxDepth: parseFloat(bt.maxDepth) || 2,
                            mass: parseFloat(bt.mass) || 1,
                            friction: parseFloat(bt.friction) || 0.3,
                        })
                    }
                    ctx.setPeaceConfig?.(cur.state.identity.id, {
                        buildInterval: parseFloat(buildIntervalInput.value) || 3,
                        boxTypes,
                    })
                }
                /* 攻击配置：主手 / 副手各自独立的数值覆写（动作时长/动画由武器模组决定，不在此提交） */
                const targetForm = bodyFormOf(bodyFormSelect.value)
                const selectedWeapon = selectedWeaponOf(weaponSelect)
                const newAttack = attackConfigOf(selectedWeapon, mainAttackFields, weaponSelect.value)
                const selectedOffhand = selectedOffhandWeapon()
                const hasOffhandSlot = targetForm.equipSlots.some(slot => slot.kind === 'weapon' && slot.bodyPart === 'off_hand')
                const offhandFallbackId = targetForm.defaultWeaponLoadout.off_hand
                const newOffhand: AttackConfig | null = !hasOffhandSlot
                    ? null
                    : attackConfigOf(selectedOffhand, offhandAttackFields, selectedOffhand?.id ?? offhandFallbackId ?? offhandSelect.value)
                /* 护甲 / 肢体装备在本次 Apply 中读取一次，供防御重算与韧性上界换算共用。
                 * 按目标体形过滤：切换体形时丢弃旧体形的同名槽位装备。 */
                const armorLoadout = readArmorLoadout(targetForm)
                const limbLoadout = readLimbLoadout(targetForm)
                /* 韧性属性（可选）：非法输入不写入，保留运行时原值 */
                const poiseCfg: Partial<CharacterConfig> = {}
                const parseOpt = (v: string): number | undefined => {
                    const n = parseFloat(v)
                    return isNaN(n) ? undefined : n
                }
                const poiseMaxValue = parseOpt(poiseMaxInput.value)
                if (poiseMaxValue !== undefined) poiseCfg.poiseMax = poiseMaxValue
                const poiseDelayValue = parseOpt(poiseRegenDelayInput.value)
                if (poiseDelayValue !== undefined) poiseCfg.poiseRegenDelay = poiseDelayValue
                const poiseRateValue = parseOpt(poiseRegenRateInput.value)
                if (poiseRateValue !== undefined) poiseCfg.poiseRegenPerSec = poiseRateValue
                const knockdownValue = parseOpt(knockdownDurationInput.value)
                if (knockdownValue !== undefined) poiseCfg.knockdownDuration = knockdownValue
                const getUpValue = parseOpt(getUpDurationInput.value)
                if (getUpValue !== undefined) poiseCfg.getUpDuration = getUpValue
                /* 体力基础配置：输入非法时按默认值回填，保证写入完整可校验配置 */
                const staminaConfig: StaminaConfig = {
                    max: parseOpt(staminaMaxInput.value) ?? DEFAULT_STAMINA_MAX,
                    regenDelay: parseOpt(staminaRegenDelayInput.value) ?? DEFAULT_STAMINA_REGEN_DELAY,
                    regenPerSec: parseOpt(staminaRegenRateInput.value) ?? DEFAULT_STAMINA_REGEN_PER_SEC,
                    entryCost: {
                        attack: parseOpt(staminaEntryInputs.get('attack')!.value) ?? DEFAULT_STAMINA_ENTRY_COST,
                        roll: parseOpt(staminaEntryInputs.get('roll')!.value) ?? DEFAULT_STAMINA_ENTRY_COST,
                        jump: parseOpt(staminaEntryInputs.get('jump')!.value) ?? DEFAULT_STAMINA_ENTRY_COST,
                    },
                    drainPerSec: {
                        sprinting: parseOpt(staminaDrainInputs.get('sprinting')!.value) ?? DEFAULT_STAMINA_DRAIN_PER_SEC,
                        flying: parseOpt(staminaDrainInputs.get('flying')!.value) ?? DEFAULT_STAMINA_DRAIN_PER_SEC,
                        blocking: parseOpt(staminaDrainInputs.get('blocking')!.value) ?? DEFAULT_STAMINA_DRAIN_PER_SEC,
                    },
                }
                /* 体形切换：先按所选基础模组运行时重构（骨架 / 外观 / 碰撞 / 装备槽），再应用其余配置 */
                ctx.setBodyForm?.(cur.state.identity.id, bodyFormSelect.value)
                /* 立即按新体形刷新装备区域可见性（不等下次回显） */
                applyEquipVisibility(bodyFormSelect.value)
                applyOffhandFieldVisibility(bodyFormOf(bodyFormSelect.value).equipSlots.some(slot => slot.kind === 'weapon' && slot.bodyPart === 'off_hand'))
                const handednessValue = handednessSelect.value
                const applyForm = bodyFormOf(bodyFormSelect.value)
                const primarySlot = primarySlotOf(applyForm) ?? 'main_hand'
                const weaponLoadout: Record<string, string> = {
                    ...Object.fromEntries(Object.entries(cur.state.combat.equipment.weapon).filter(([key]) => key !== primarySlot && key !== 'off_hand')),
                    [primarySlot]: newAttack.weaponId,
                }
                if (newOffhand !== null) weaponLoadout.off_hand = newOffhand.weaponId
                else delete weaponLoadout.off_hand
                for (const [slot, select] of extraWeaponSlotSelects) {
                    if (select.value.length > 0) weaponLoadout[slot] = select.value
                }
                ctx.updateCharacterConfig?.(cur.state.identity.id, {
                    speed: parseFloat(speed.value),
                    jumpHeight: parseFloat(jumpH.value),
                    scale: parseFloat(scale.value),
                    ...(isHandedness(handednessValue) ? {bodyState: {...cur.state.bodyState, handedness: handednessValue}} : {}),
                    ...poiseCfg,
                    flightEnabled: flightCheck.checked,
                    stamina: staminaConfig,
                }, newAttack, parseFloat(faction.value), parseFloat(maxHP.value), buildTendencyConfig(), parseFloat(curHP.value), {
                    baseDefense: readBaseDefense(),
                    baseAttack: readBaseAttack(),
                    equipment: {
                        limb: limbLoadout,
                        weapon: weaponLoadout,
                        armor: armorLoadout,
                    },
                }, newOffhand)
                /* 当前韧性：0..最大韧性（换装导致上界变化时由 setPoise 夹取） */
                const poiseValue = parseFloat(poiseInput.value)
                if (!isNaN(poiseValue)) ctx.setPoise?.(cur.state.identity.id, poiseValue)
                const staminaValue = parseFloat(curStamina.value)
                if (!isNaN(staminaValue)) ctx.setStamina?.(cur.state.identity.id, staminaValue)
                /* 攻击模组：换装后按面板选择显式设置（不可用时回退第一个可用模组） */
                const moduleValue = attackModuleSelect.value
                if (moduleValue.length > 0) ctx.setAttackModule?.(cur.state.identity.id, moduleValue)
                /* 额外锁定点：默认身体中心点由运行时提供；非法偏移输入解析为 0（运行时仍会剔除） */
                ctx.setLockPoints?.(cur.state.identity.id, cachedLockPoints.map((point): LockPointConfig => ({
                    jointId: point.jointId,
                    offset: [
                        parseFloat(point.offset[0]) || 0,
                        parseFloat(point.offset[1]) || 0,
                        parseFloat(point.offset[2]) || 0,
                    ],
                })))
                const updated = getSelected()
                if (updated) {
                    /* 装备下拉按应用后的实际体形重建并回显（切换体形后不再保留旧体形候选项） */
                    const appliedForm = bodyFormOf(updated.state.config.bodyFormId)
                    rebuildEquipSelects(appliedForm)
                    echoEquipSelections(updated, appliedForm)
                    maxHP.value = String(updated.state.combat.maxHealth)
                    curHP.value = String(updated.state.combat.health)
                    baseAtkPhys.value = formatNumber(updated.state.combat.baseAttack.physical)
                    baseAtkMagic.value = formatNumber(updated.state.combat.baseAttack.magic)
                    poiseMaxInput.value = formatNumber(updated.state.combat.basePoiseMax)
                    poiseInput.value = formatNumber(updated.state.combat.poise)
                    staminaMaxInput.value = formatNumber(updated.state.stamina.max)
                    curStamina.value = formatNumber(updated.state.stamina.current)
                    refreshStatFormulas()
                    /* 应用后按实际装备再同步一次模组选项（体形 / 白名单回退可能改变可用集） */
                    rebuildAttackModuleOptions()
                }
                /* 应用后清除「待应用」标记，动态字段恢复逐帧实时刷新 */
                dirtyDynamic.clear()
            }

            const onDelete = () => {
                const cur = getSelected()
                if (cur) ctx.remove(cur.state.identity.id)
            }
            applyBtn.onclick = onApply
            deleteBtn.onclick = onDelete
        },
        destroy: () => {
            el.remove()
        },
        update: refreshLiveValues,
    }
}
