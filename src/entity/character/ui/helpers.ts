import type {WeaponConfig, WeaponType} from '../../../character/weapon/catalog.ts'
import {findWeaponLike, weaponAttacksOf, weaponDisplayName, weaponsOfForm} from '../../../character/weapon/catalog.ts'
import type {RangedWeaponConfig} from '../../../character/weapon/ranged_weapon.ts'
import type {ChargeTuning} from '../../../character/weapon/charge_tuning.ts'
import {chainOf, type WeaponAttacks} from '../../../character/weapon/attack_chain.ts'
import type {AttackConfig} from '../../../character/archetypes.ts'
import type {ArmorPieceConfig, LimbPieceConfig} from '../../../character/armor/types.ts'
import {armorPieceDisplayName, type StatTerm} from '../../../character/armor/catalog.ts'
import {equipBodyPartLabelKey} from '../../../character/equipment/types.ts'
import type {OriginSubStrategy} from '../../../character/ai_strategy/types.ts'
import {isBoxPresetId, type BoxPresetId} from '../../../types/boxPreset.ts'
import {CHARACTER_JOINT_IDS} from '../body_form/humanoid/skeleton_animation/clips/base_clips.ts'
import {buildCharacterSkeletonDefinition} from '../body_form/humanoid/skeleton/skeleton.ts'
import {BODY_FORMS, type BodyForm} from '../body_form/index.ts'
import {translate, type StringLocaleKey} from '../../../i18n/index.ts'
import type {TendencyId} from '../../../character/faction.ts'

/** 锁定点下拉关节选项 */
export const JOINT_LOCK_POINT_OPTIONS: ReadonlyArray<{readonly id: string; readonly name: string}> = (() => {
    const names = new Map(buildCharacterSkeletonDefinition().joints.map(joint => [joint.id, joint.name]))
    return CHARACTER_JOINT_IDS.map(id => ({id, name: names.get(id) ?? id}))
})()

/** 锁定点偏移输入标签（X / Y / Z） */
export const OFFSET_AXIS_LABELS: readonly StringLocaleKey[] = ['panel.x', 'panel.y', 'panel.z']

/** 新增锁定点的默认关节 */
export const LOCK_POINT_DEFAULT_JOINT = 'spine'

/** 建造配置的箱型预设显示名键 */
export const BOX_PRESET_LABEL_KEYS: Record<BoxPresetId, StringLocaleKey> = {
    common: 'character.preset.common',
    destructible: 'character.preset.destructible',
    burning: 'character.preset.burning',
    magnet: 'character.preset.magnet',
    elastic: 'character.preset.elastic',
}

/** 行为原点策略 → 下拉项文案 */
export const ORIGIN_LABELS: Record<OriginSubStrategy, StringLocaleKey> = {
    resident: 'character.origin.resident',
    fighter: 'character.origin.fighter',
    hunter: 'character.origin.hunter',
    roamer: 'character.origin.roamer',
}

export const TENDENCY_OPTIONS: ReadonlyArray<{readonly value: TendencyId; readonly labelKey: StringLocaleKey}> = [
    {value: 'hostileAll', labelKey: 'character.tendency.hostile_all'},
    {value: 'hostileExceptSelf', labelKey: 'character.tendency.hostile_except_self'},
    {value: 'hostileTo', labelKey: 'character.tendency.hostile_to'},
    {value: 'hostileExcept', labelKey: 'character.tendency.hostile_except'},
    {value: 'pacifist', labelKey: 'character.tendency.pacifist'},
]

export const COMBAT_OPTIONS: ReadonlyArray<{readonly value: string; readonly labelKey: StringLocaleKey}> = [
    {value: 'tactical', labelKey: 'character.combat.tactical'},
    {value: 'aggressive', labelKey: 'character.combat.aggressive'},
    {value: 'cowardly', labelKey: 'character.combat.cowardly'},
]

/** 面板装备区行映射：一行两列（左护甲 / 右肢体） */
export const EQUIP_ROWS: ReadonlyArray<{readonly armor: string; readonly limb: string}> = [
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
]

/** 锁定点编辑缓存行 */
export interface LockPointEditRow {
    jointId: string
    offset: [string, string, string]
}

/** 建造箱型编辑缓存行 */
export interface BoxTypeEditRow {
    preset: string
    probability: string
    minWidth: string
    maxWidth: string
    minHeight: string
    maxHeight: string
    minDepth: string
    maxDepth: string
    mass: string
    friction: string
}

/** 攻击数值覆写表单字段 */
export interface AttackFieldsModel {
    atkRange: string
    atkDmg: string
    atkCD: string
    atkChargeMult: string
    atkChargeTime: string
    bulletSpeed: string
    bulletKB: string
    bulletLife: string
}

export const createDefaultAttackFields = (): AttackFieldsModel => ({
    atkRange: '10',
    atkDmg: '3',
    atkCD: '0.5',
    atkChargeMult: '200',
    atkChargeTime: '1',
    bulletSpeed: '20',
    bulletKB: '3',
    bulletLife: '3',
})

/** 下拉项：武器 id + 类型 + 预设 */
export interface WeaponOption {
    readonly id: string
    readonly type: WeaponType
    readonly preset: WeaponConfig
}

/** 数字转输入框文本（避免浮点尾巴） */
export const formatNumber = (value: number): string => String(Number(value.toFixed(4)))

/** 逐项数值来源文本 */
export const renderStatTerm = (term: StatTerm): string => `${term.name} ${formatNumber(term.value)}`

/** 预设标识 → 本地化显示名 */
export const presetDisplayName = (preset: string): string =>
    isBoxPresetId(preset) ? translate(BOX_PRESET_LABEL_KEYS[preset]) : preset

/** 远程武器特殊模式文案 */
export const rangedModeTags = (weapon: RangedWeaponConfig): readonly string[] => {
    const tags: string[] = []
    if (weapon.spreadCount !== undefined) tags.push(translate({key: 'character.tag.spread', args: [String(weapon.spreadCount)]}))
    if (weapon.explosionRadius !== undefined) tags.push(translate({key: 'character.tag.explosion', args: [String(weapon.explosionRadius)]}))
    if (weapon.homingStrength !== undefined) tags.push(translate({key: 'character.tag.homing', args: [String(weapon.homingStrength)]}))
    if (weapon.throwAngle !== undefined) tags.push(translate({key: 'character.tag.throw_arc', args: [(weapon.throwAngle * 180 / Math.PI).toFixed(0)]}))
    return tags
}

/** 武器预设 → 下拉项文案 */
export const describeWeapon = (w: WeaponConfig): string => {
    const name = weaponDisplayName(w)
    if (w.type === 'melee') return `${name} (dmg:${w.damage})`
    const tags = rangedModeTags(w)
    return `${name} (dmg:${w.damage} rng:${w.range})${tags.length > 0 ? ` [${tags.join(' ')}]` : ''}`
}

/** 装备（护甲 / 肢体）预设 → 下拉项文案 */
export const describeArmorPiece = (piece: ArmorPieceConfig | LimbPieceConfig): string => {
    const tags: string[] = []
    if (piece.defense.physical > 0) tags.push(translate({key: 'character.tag.def_phys', args: [String(piece.defense.physical)]}))
    if (piece.defense.magic > 0) tags.push(translate({key: 'character.tag.def_magic', args: [String(piece.defense.magic)]}))
    if (piece.attack.physical > 0) tags.push(translate({key: 'character.tag.atk_phys', args: [String(piece.attack.physical)]}))
    if (piece.attack.magic > 0) tags.push(translate({key: 'character.tag.atk_magic', args: [String(piece.attack.magic)]}))
    if (piece.moveSpeedMultiplier !== 1) tags.push(translate({key: 'character.tag.move_speed', args: [formatNumber(piece.moveSpeedMultiplier)]}))
    const name = armorPieceDisplayName(piece)
    return tags.length > 0 ? translate({key: 'character.armor_desc', args: [name, tags.join(' ')]}) : name
}

export const weaponPresetsForSlot = (form: BodyForm, bodyPart: string): readonly WeaponConfig[] => {
    const all: readonly WeaponConfig[] = [...weaponsOfForm(form.id), ...(form.breathModules ?? [])]
    return all.filter(weapon => weapon.equipBodyParts.includes(bodyPart))
}

export const buildWeaponOptionGroups = (
    form: BodyForm,
    bodyPart?: string,
): ReadonlyArray<{readonly labelKey: StringLocaleKey; readonly options: readonly WeaponOption[]}> => {
    const presets = bodyPart !== undefined ? weaponPresetsForSlot(form, bodyPart) : weaponsOfForm(form.id)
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
    return [
        {labelKey: 'character.weapon_group_melee' as StringLocaleKey, options: melee},
        {labelKey: 'character.weapon_group_shield' as StringLocaleKey, options: shield},
        {labelKey: 'character.weapon_group_ranged' as StringLocaleKey, options: ranged},
    ].filter(g => g.options.length > 0)
}

export const primarySlotOf = (form: BodyForm): string | undefined =>
    form.equipSlots.find(slot => slot.kind === 'weapon')?.bodyPart

export const equipmentLabelKey = (kind: 'armor' | 'limb', bodyPart: string): StringLocaleKey | undefined => {
    for (const form of Object.values(BODY_FORMS)) {
        const slot = form.equipSlots.find(candidate => candidate.kind === kind && candidate.bodyPart === bodyPart)
        if (slot?.nameKey !== undefined) return slot.nameKey
    }
    return equipBodyPartLabelKey(bodyPart)
}

export const entryCooldownOfAttacks = (attacks: WeaponAttacks): number => {
    const entryId = chainOf(attacks, 'light').entries[0]?.segmentId
    return entryId === undefined ? 0 : (attacks.segments[entryId]?.cooldown ?? 0)
}

export const entryCooldownOf = (weapon: WeaponConfig): number =>
    entryCooldownOfAttacks(weaponAttacksOf(weapon))

export const chargeTuningOfWeapon = (weapon: WeaponConfig): ChargeTuning | undefined =>
    weapon.type === 'melee' ? weapon.heavyCharge : weapon.charge

export const fillAttackFieldsFromWeapon = (weaponId: string, fields: AttackFieldsModel): void => {
    const weapon = findWeaponLike(weaponId)
    if (weapon === undefined) return
    fields.atkDmg = formatNumber(weapon.damage)
    fields.atkCD = formatNumber(entryCooldownOf(weapon))
    const charge = chargeTuningOfWeapon(weapon)
    fields.atkChargeMult = formatNumber(charge?.maxChargeMultiplier ?? 100)
    fields.atkChargeTime = formatNumber(charge?.maxChargeTime ?? 1)
    if (weapon.type === 'ranged') {
        fields.atkRange = formatNumber(weapon.range)
        fields.bulletSpeed = formatNumber(weapon.projectileSpeed)
        fields.bulletKB = formatNumber(weapon.knockbackForce)
        fields.bulletLife = formatNumber(weapon.projectileLifetime)
    }
}

export const fillAttackFieldsFromRuntime = (weapon: WeaponConfig, attacks: WeaponAttacks, fields: AttackFieldsModel): void => {
    fields.atkDmg = formatNumber(weapon.damage)
    fields.atkCD = formatNumber(entryCooldownOfAttacks(attacks))
    const charge = chargeTuningOfWeapon(weapon)
    if (charge !== undefined) {
        fields.atkChargeMult = formatNumber(charge.maxChargeMultiplier)
        fields.atkChargeTime = formatNumber(charge.maxChargeTime)
    }
    if (weapon.type === 'ranged') {
        fields.atkRange = formatNumber(weapon.range)
        fields.bulletSpeed = formatNumber(weapon.projectileSpeed)
        fields.bulletKB = formatNumber(weapon.knockbackForce)
        fields.bulletLife = formatNumber(weapon.projectileLifetime)
    }
}

export const attackConfigFromFields = (
    weapon: WeaponConfig | undefined,
    fields: AttackFieldsModel,
    fallbackId: string,
): AttackConfig => {
    const damage = parseFloat(fields.atkDmg)
    const cooldown = parseFloat(fields.atkCD)
    const chargeMult = parseFloat(fields.atkChargeMult)
    const chargeTime = parseFloat(fields.atkChargeTime)
    const chargeable = weapon !== undefined && chargeTuningOfWeapon(weapon) !== undefined
    return {
        weaponId: weapon?.id ?? fallbackId,
        ...(isNaN(damage) ? {} : {damage}),
        ...(isNaN(cooldown) ? {} : {cooldown}),
        ...(chargeable && !(isNaN(chargeMult) && isNaN(chargeTime)) ? {
            charge: {
                ...(isNaN(chargeMult) ? {} : {maxChargeMultiplier: chargeMult}),
                ...(isNaN(chargeTime) ? {} : {maxChargeTime: chargeTime}),
            },
        } : {}),
        ...(weapon !== undefined && weapon.type === 'ranged'
            ? {
                ranged: {
                    range: parseFloat(fields.atkRange),
                    bulletSpeed: parseFloat(fields.bulletSpeed),
                    bulletKnockback: parseFloat(fields.bulletKB),
                    bulletLifetime: parseFloat(fields.bulletLife),
                },
            }
            : {}),
    }
}
