import {BODY_MOTION} from './state/constants.ts'
import {GAIT, SUPPORT_CHAINS} from './skeleton/support.ts'
import type {Group} from 'three'
import type {BoxPartPalette} from '../../../../render/box_parts.ts'
import {buildCharacterSkeletonDefinition, HUMANOID_COLLIDER_LAYOUT, HUMANOID_JOINT_NAME_KEYS} from './skeleton/skeleton.ts'
import {HUMANOID_HURT_BLOCKS} from './skeleton/hurt.ts'
import {assembleCharacterAppearance} from './appearance/assemble.ts'
import {createCharacterModel} from './appearance/model.ts'
import {HUMANOID_ANIMATION} from './skeleton_animation/system.ts'
import type {BodyAppearance, BodyForm} from '../common/types.ts'
import type {CharacterConfig} from '../../../../character/types.ts'
import type {CharacterModel} from './appearance/types.ts'
import {HUMANOID_WEAPONS} from './equipment/weapons.ts'
import {HUMANOID_EQUIPMENT_MODULES} from './equipment/modules.ts'
import {HUMANOID_ARMOR_PIECES} from './equipment/armor.ts'
import {HUMANOID_LIMB_PIECES} from './equipment/limb.ts'
import {HUMANOID_EQUIP_SLOTS} from './state/equip_slots.ts'
import {HUMANOID_BASE} from './state/form_base.ts'
import {createHumanoidState} from './state/runtime.ts'

/** 人形体形 id */
export const HUMANOID_BODY_FORM_ID = 'humanoid'

/**
 * 人形体形计划：状态 / 骨架 / 外观 / 动画 / 装备各自独立来源。
 * 无武器时的 default 分配 = 空手 `unarmed`。
 */
export const HUMANOID_BODY_FORM: BodyForm = {
    id: HUMANOID_BODY_FORM_ID,
    nameKey: 'body_form.humanoid',
    base: HUMANOID_BASE,
    createState: createHumanoidState,
    skeleton: {
        support: SUPPORT_CHAINS,
        gait: GAIT,
        visualInertia: [
            {joint: 'spine', drive: BODY_MOTION.lean * 0.5, landing: BODY_MOTION.compress * 0.5},
            {joint: 'chest', drive: BODY_MOTION.lean * 0.5, landing: BODY_MOTION.compress * 0.5},
            {joint: 'headNeck', drive: -BODY_MOTION.lean * BODY_MOTION.counter * 0.5, landing: -BODY_MOTION.compress * BODY_MOTION.counter * 0.5},
            {joint: 'head', drive: -BODY_MOTION.lean * BODY_MOTION.counter * 0.5, landing: -BODY_MOTION.compress * BODY_MOTION.counter * 0.5},
        ],
        build: buildCharacterSkeletonDefinition,
        jointNameKeys: HUMANOID_JOINT_NAME_KEYS,
        colliderLayout: HUMANOID_COLLIDER_LAYOUT,
        hurtProfile: HUMANOID_HURT_BLOCKS,
    },
    assemble: (groups: ReadonlyMap<string, Group>, palette: BoxPartPalette): BodyAppearance =>
        assembleCharacterAppearance(groups, palette),
    createModel: (config, faction) => createCharacterModel(config, faction, HUMANOID_BODY_FORM),
    animation: HUMANOID_ANIMATION,
    equipSlots: HUMANOID_EQUIP_SLOTS,
    equipmentModules: HUMANOID_EQUIPMENT_MODULES,
    armorPieces: HUMANOID_ARMOR_PIECES,
    limbPieces: HUMANOID_LIMB_PIECES,
    weapons: HUMANOID_WEAPONS,
    defaultWeaponLoadout: {main_hand: 'unarmed', off_hand: 'unarmed'},
    editor: {weaponControl: true, handedness: true},
}

/** 人形模型便捷工厂：调用方已确定是人形体形时使用 */
export const createHumanoidModel = (config: CharacterConfig, faction: number): CharacterModel =>
    createCharacterModel(config, faction, HUMANOID_BODY_FORM)
