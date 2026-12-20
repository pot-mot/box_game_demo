import {Euler, Quaternion} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {bodyFormOf, type ColliderSpec} from '../body_form/index.ts'
import type {CharacterConfig} from '../../../character/types.ts'
import {categoryCollisionGroups} from '../../../physics/collision_category.ts'
import {CHARACTER_COLLISION_GROUP, CHARACTER_COLLISION_MASK} from '../constants.ts'
import type {RuntimeEquipmentColliderSpec} from './equipment_runtime.ts'

/* 碰撞体描述：由体形碰撞布局与装备扩展声明生成 Rapier ColliderDesc（无闭包状态的纯函数） */

/** 角色实体原点（脚底）到物理刚体中心（碰撞体中心）的 Y 向偏移（由体形计划提供） */
export const originToCenterY = (config: CharacterConfig): number =>
    bodyFormOf(config.bodyFormId).base.centerOffsetY * config.scale

/** 默认取平均会引入墙面摩擦，持续顶墙时水平冲量就会抵消部分重力。 */
const configureCharacterCollider = (base: RAPIER.ColliderDesc): RAPIER.ColliderDesc =>
    base.setFriction(0)
        .setFrictionCombineRule(RAPIER.CoefficientCombineRule.Min)
        /* 密度 0：质量完全由附加质量决定，与碰撞体尺寸（scale）解耦 */
        .setDensity(0)
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS)

/** 按体形碰撞 spec 生成 Rapier 碰撞体描述（尺寸随 scale 缩放；密度 0、类别 character） */
export const makeColliderDescForSpec = (spec: ColliderSpec, scale: number): RAPIER.ColliderDesc => {
    const base = spec.kind === 'capsule'
        ? RAPIER.ColliderDesc.capsule(spec.halfHeight * scale, spec.radius * scale)
        : RAPIER.ColliderDesc.cuboid(spec.half.x * scale, spec.half.y * scale, spec.half.z * scale)
    return configureCharacterCollider(base)
        .setTranslation(0, spec.offsetY * scale, 0)
        .setCollisionGroups(categoryCollisionGroups(CHARACTER_COLLISION_GROUP, CHARACTER_COLLISION_MASK, 'character'))
}

/** 装备扩展碰撞体描述（显式碰撞类别，fail-closed 默认 character） */
export const makeEquipmentColliderDesc = (spec: RuntimeEquipmentColliderSpec, scale: number): RAPIER.ColliderDesc => {
    const base = spec.shape.kind === 'capsule'
        ? RAPIER.ColliderDesc.capsule(spec.shape.halfHeight * scale, spec.shape.radius * scale)
        : RAPIER.ColliderDesc.cuboid(spec.shape.half.x * scale, spec.shape.half.y * scale, spec.shape.half.z * scale)
    const euler = new Euler(spec.rotation.x, spec.rotation.y, spec.rotation.z, 'XYZ')
    const quat = new Quaternion().setFromEuler(euler)
    return configureCharacterCollider(base)
        .setTranslation(spec.offset.x * scale, spec.offset.y * scale, spec.offset.z * scale)
        .setRotation({x: quat.x, y: quat.y, z: quat.z, w: quat.w})
        .setCollisionGroups(categoryCollisionGroups(CHARACTER_COLLISION_GROUP, CHARACTER_COLLISION_MASK, spec.category))
}
