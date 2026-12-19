import {Quaternion, Vector3} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import type {World} from '@dimforge/rapier3d-compat'
import {createColliderForBody} from '../../../physics/rapier_utils.ts'
import {categoryCollisionGroups} from '../../../physics/collision_category.ts'
import type {CharacterEntity} from '../../../character/types.ts'
import type {ShieldBlockConfig} from '../../../character/weapon/constants.ts'
import {originToCenterY} from './collider_desc.ts'

/** 盾遮挡体复用对象（逐角色顺序使用，避免帧内分配） */
const _shieldQuat = new Quaternion()
const _upAxis = new Vector3(0, 1, 0)

/** 盾遮挡体系统：每持盾角色一个无父刚体 parentless sensor 碰撞体，仅供子弹形状扫描 */
export interface ShieldColliders {
    /** 盾碰撞体 handle → 持盾角色 id（供子弹形状扫描按阵营过滤归属） */
    readonly ownerByHandle: ReadonlyMap<number, number>
    readonly sync: (entity: CharacterEntity) => void
    readonly destroy: (id: number) => void
}

export const createShieldColliders = (world: World, getYaw: (id: number) => number): ShieldColliders => {
    /** 盾遮挡体：碰撞体 + 其当前 `ShieldBlockConfig`（配置引用变化时重建） */
    const shieldColliders = new Map<number, {collider: RAPIER.Collider; block: ShieldBlockConfig}>()
    /**
     * 盾碰撞体 handle → 持盾角色 id。
     * Rapier 的 handle 在碰撞体销毁后可能被复用，每次重建 / 销毁都同步维护。
     */
    const shieldOwnerByHandle = new Map<number, number>()

    /** 销毁角色盾遮挡体碰撞体（重建 / 卸盾 / 移除角色时调用） */
    const destroy = (id: number): void => {
        const state = shieldColliders.get(id)
        if (state === undefined) return
        shieldOwnerByHandle.delete(state.collider.handle)
        world.removeCollider(state.collider, false)
        shieldColliders.delete(id)
    }

    /**
     * 每帧同步盾遮挡体：持盾时懒创建 parentless sensor（membership 仅 `'shield'` 类别位、mask 0，不参与物理，
     * 仅供子弹形状扫描），按 body 位置 + 朝向 + `cover` 写 world 位姿；仅举盾且未破防时启用。
     *
     * 注意：本函数在 `world.step` 之后运行，移动碰撞体不刷新 Rapier 查询管线，故同帧子弹 `castShape`
     * 命中的盾位姿比角色晚一帧（≤ 1 帧位移）。当前由「命中半径内补扫」补偿，未观察到穿透；若后续
     * 高速弹在盾缘漏判，再评估在全部盾同步后补一次 `queryPipeline.update()`。
     */
    const sync = (entity: CharacterEntity): void => {
        const block = entity.state.combat.block
        if (block === undefined) {
            destroy(entity.state.identity.id)
            return
        }
        let state = shieldColliders.get(entity.state.identity.id)
        if (state === undefined || state.block !== block) {
            destroy(entity.state.identity.id)
            const {cover} = block
            const desc = RAPIER.ColliderDesc.cuboid(cover.width / 2, cover.height / 2, cover.depth / 2)
                .setSensor(true)
                .setCollisionGroups(categoryCollisionGroups(0, 0, 'shield'))
            state = {collider: createColliderForBody(world, desc, undefined), block}
            shieldColliders.set(entity.state.identity.id, state)
            shieldOwnerByHandle.set(state.collider.handle, entity.state.identity.id)
        }
        const active = entity.state.combat.blocking && entity.state.combat.guard > 0 && !entity.state.combat.isDead
        state.collider.setEnabled(active)
        if (!active) return
        const scale = entity.state.config.scale
        const p = entity.body.translation()
        const yaw = getYaw(entity.state.identity.id)
        /* `cover` 相对角色原点（脚底）：body 中心比原点高 originToCenterY，故减去还原到原点坐标 */
        const originY = p.y - originToCenterY(entity.state.config)
        const offsetZ = block.cover.offsetZ * scale
        const offsetY = block.cover.offsetY * scale
        state.collider.setTranslation({
            x: p.x + Math.sin(yaw) * offsetZ,
            y: originY + offsetY,
            z: p.z + Math.cos(yaw) * offsetZ,
        })
        _shieldQuat.setFromAxisAngle(_upAxis, yaw)
        state.collider.setRotation(_shieldQuat)
    }

    return {ownerByHandle: shieldOwnerByHandle, sync, destroy}
}
