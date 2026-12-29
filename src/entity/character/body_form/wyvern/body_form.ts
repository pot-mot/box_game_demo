import {GAIT, SUPPORT_CHAINS} from './skeleton/support.ts'
import type {Group} from 'three'
import type {BodyAppearance, BodyForm} from '../../body_form/common/types.ts'
import {createCreatureAppearance, createCreatureModel} from '../common/creature_runtime/model.ts'
import {WYVERN_ANIMATION} from './skeleton_animation/system.ts'
import {WYVERN_LIMB_TINT, WYVERN_PARTS} from './appearance/parts.ts'
import {createWyvernEquipmentAppearance} from './appearance/equipment.ts'
import {buildWyvernSkeleton, WYVERN_COLLIDER_LAYOUT} from './skeleton/skeleton.ts'
import {WYVERN_HURT_BLOCKS} from './skeleton/hurt.ts'
import {WYVERN_BREATH_MODULES} from './equipment/breath.ts'
import {WYVERN_WEAPONS} from './equipment/weapons.ts'
import {WYVERN_EQUIPMENT_MODULES} from './equipment/modules.ts'
import {WYVERN_EQUIP_SLOTS} from './state/equip_slots.ts'
import {WYVERN_BASE} from './state/form_base.ts'
import {createWyvernState} from './state/runtime.ts'
import {WYVERN_ARMOR_PIECES, WYVERN_ARMOR_SETS} from './equipment/armor.ts'
import {WYVERN_LIMB_PIECES} from './equipment/limb.ts'

export const WYVERN_BODY_FORM_ID = 'wyvern'

/**
 * 双足飞龙（wyvern，双足 + 双翼，共 4 肢）体形计划。
 * 翼爪槽默认天然爪 `wyvern_claw`（五段轻爪 + 重爪）；吐息槽默认基础天然吐息，重击可使用已装备吐息。
 */
export const WYVERN_BODY_FORM: BodyForm = {
    id: WYVERN_BODY_FORM_ID,
    nameKey: 'body_form.wyvern',
    base: WYVERN_BASE,
    createState: createWyvernState,
    skeleton: {
        support: SUPPORT_CHAINS,
        gait: GAIT,
        build: buildWyvernSkeleton,
        colliderLayout: WYVERN_COLLIDER_LAYOUT,
        hurtProfile: WYVERN_HURT_BLOCKS,
    },
    assemble: (groups: ReadonlyMap<string, Group>): BodyAppearance =>
        createCreatureAppearance(groups, WYVERN_PARTS, WYVERN_COLLIDER_LAYOUT),
    createModel: (config) => createCreatureModel({
        skeleton: buildWyvernSkeleton(),
        parts: WYVERN_PARTS,
        mainMountId: 'mouthMount',
        colliderLayout: WYVERN_COLLIDER_LAYOUT,
        equipSlots: WYVERN_EQUIP_SLOTS,
        equipmentAppearance: createWyvernEquipmentAppearance,
        limbTint: WYVERN_LIMB_TINT,
        scale: config.scale,
    }),
    animation: WYVERN_ANIMATION,
    equipSlots: WYVERN_EQUIP_SLOTS,
    equipmentModules: WYVERN_EQUIPMENT_MODULES,
    armorPieces: WYVERN_ARMOR_PIECES,
    limbPieces: WYVERN_LIMB_PIECES,
    armorSets: WYVERN_ARMOR_SETS,
    weapons: WYVERN_WEAPONS,
    defaultWeaponLoadout: {wing_claw: 'wyvern_claw', breath: 'breath_natural'},
    editor: {weaponControl: true, handedness: false},
    uprightRoot: false,
    breathModules: WYVERN_BREATH_MODULES,
}
