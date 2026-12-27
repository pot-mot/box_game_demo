import {findArmorPreset, findLimbPreset} from '../../../character/armor/catalog.ts'
import {DAMAGE_TYPES, DAMAGE_TYPE_LABELS} from '../../../character/combat/damage_type.ts'
import {equipBodyPartLabelKey, equipSlotKey} from '../../../character/equipment/types.ts'
import {STAMINA_DRAIN_STATES, STAMINA_ENTRY_ACTIONS} from '../../../character/stamina/types.ts'
import {findWeaponLike} from '../../../character/weapon/catalog.ts'
import {BODY_FORMS} from '../../../entity/character/body_form/index.ts'
import {translate, type StringLocaleKey} from '../../../i18n/index.ts'
import {slotAccepts} from '../../../inventory/inventory.ts'
import {ITEM_CATEGORY_LABELS, type ItemDef} from '../../../inventory/items.ts'

/** 直接读取装备目录的基础数值，避免把角色当前加成计入物品。 */
export const itemDetailRows = (def: ItemDef) => {
    const rows: {label: string; value: string | number}[] = []
    const add = (key: StringLocaleKey, value: string | number, prefix = '') => {
        rows.push({label: prefix + translate(key), value})
    }
    const multiplier = (key: StringLocaleKey, value?: number) => {
        if (value !== undefined && value !== 1) add(key, `×${value}`)
    }
    add('play.inventory.category', translate(ITEM_CATEGORY_LABELS[def.category]))
    if (def.restoreHealth !== undefined) add('play.inventory.restore_health', def.restoreHealth)
    if (def.equipKind) {
        const forms = new Set<string>()
        const parts = new Set<string>()
        for (const form of Object.values(BODY_FORMS)) {
            for (const slot of form.equipSlots) {
                if (!slotAccepts(def, equipSlotKey(slot.kind, slot.bodyPart), form.id)) continue
                forms.add(translate(form.nameKey))
                const partKey = slot.nameKey ?? equipBodyPartLabelKey(slot.bodyPart)
                if (partKey) parts.add(translate(partKey))
            }
        }
        if (forms.size) add('play.inventory.form', [...forms].join(' / '))
        if (parts.size) add('play.inventory.slot', [...parts].join(' / '))
    }
    const weapon = findWeaponLike(def.weaponId ?? def.breathModuleId ?? '')
    const piece = findArmorPreset(def.armorId) ?? findLimbPreset(def.limbId)
    const equipment = piece ?? weapon
    if (equipment) add('play.inventory.weight', equipment.weight)
    if (weapon) {
        add('play.inventory.type', translate(DAMAGE_TYPE_LABELS[weapon.damageType]))
        add('character.damage', weapon.damage)
        add('play.inventory.force', weapon.knockbackForce)
        if (weapon.type === 'ranged') {
            add('character.range', weapon.range)
            add('play.inventory.projectile', weapon.projectileSpeed)
        }
    }
    if (piece) {
        for (const type of DAMAGE_TYPES) {
            const prefix = translate(DAMAGE_TYPE_LABELS[type]) + ' · '
            if (piece.defense[type]) add('play.inventory.defense', piece.defense[type], prefix)
            if (piece.attack[type]) add('play.inventory.attack', piece.attack[type], prefix)
        }
        if (piece.poise) add('play.inventory.poise', piece.poise)
        if (piece.moveSpeedMultiplier !== 1) {
            const delta = Math.round((piece.moveSpeedMultiplier - 1) * 1000) / 10
            add('play.inventory.speed', `${delta > 0 ? '+' : ''}${delta}%`)
        }
        if (piece.extraJumps) add('play.inventory.extra_jumps', piece.extraJumps)
        multiplier('play.inventory.jump_height', piece.jumpMultiplier)
        multiplier('play.inventory.fall_damage', piece.fallDamageMultiplier)
    }
    const stamina = (piece ?? weapon)?.stamina
    if (stamina) {
        for (const action of STAMINA_ENTRY_ACTIONS) multiplier(`character.stamina_entry_${action}`, stamina.entry?.[action])
        for (const state of STAMINA_DRAIN_STATES) multiplier(`character.stamina_drain_${state}`, stamina.drain?.[state])
        multiplier('character.stamina_regen_rate', stamina.regen)
    }
    add('play.inventory.cells', def.shape.join('').split('#').length - 1)
    if (def.maxStack > 1) add('play.inventory.limit', def.maxStack)
    return rows
}
