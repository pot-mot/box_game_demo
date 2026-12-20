import {Euler, Matrix4, type Object3D, Quaternion, Vector3} from 'three'
import type RAPIER from '@dimforge/rapier3d-compat'
import {createColliderForBody, setBodyMass} from '../../../physics/rapier_utils.ts'
import {worldizeHurtBlock, zeroWorldHurtBlock, type WorldHurtBlock} from '../../../character/hurt_blocks.ts'
import {bodyFormOf} from '../body_form/index.ts'
import type {CharacterEntity} from '../../../character/types.ts'
import type {EquipmentState} from '../../../character/equipment/types.ts'
import type {CreatureModel} from '../appearance/types.ts'
import {collectEquipmentExtensions} from './equipment_runtime.ts'
import {makeColliderDescForSpec, makeEquipmentColliderDesc, originToCenterY} from './collider_desc.ts'
import type {CharacterRegistry} from './character_registry.ts'

/** 按骨架更新碰撞和受击几何，复用世界内的矩阵与向量。 */
export const createColliderSync = (
    registry: Pick<CharacterRegistry,
        'world' | 'appearanceModels' | 'equipmentColliderSpecs'>,
) => {
    const {world, appearanceModels, equipmentColliderSpecs} = registry

    const copyWorldInto = (out: WorldHurtBlock, src: WorldHurtBlock): void => {
        out.kind = src.kind
        out.center.x = src.center.x; out.center.y = src.center.y; out.center.z = src.center.z
        for (let a = 0; a < 3; a++) {
            out.axes[a].x = src.axes[a].x
            out.axes[a].y = src.axes[a].y
            out.axes[a].z = src.axes[a].z
        }
        out.half.x = src.half.x; out.half.y = src.half.y; out.half.z = src.half.z
        out.radius = src.radius; out.halfHeight = src.halfHeight
    }

    /**
     * 逐帧世界化受击子块（动画 + 根姿态之后调用）：
     * 优先按关节上的视觉部件矩阵 + 几何尺寸（自动含骨骼段长度与粗细）；
     * 无部件时退回关节矩阵 + 预设形状常量。
     */
    const refreshHurtBlocks = (entity: CharacterEntity, model: CreatureModel): void => {
        const profile = entity.state.hurtProfile
        const out = entity.state.hurtBlocks
        if (profile === undefined || out === undefined) return
        model.group.updateMatrixWorld(true)
        for (let i = 0; i < profile.length && i < out.length; i++) {
            const def = profile[i]
            /* 受击块只由骨架数据声明；外形部件不参与尺寸计算 */
            const group = model.jointGroups.get(def.jointId)
            if (group === undefined) continue
            group.updateWorldMatrix(true, false)
            copyWorldInto(out[i], worldizeHurtBlock(def, group.matrixWorld.elements))
        }
    }

    /* 半胶囊碰撞体随碰撞节点（lowerBodyCollider / upperBodyCollider）相对模型根的变换同步。
     * 关键：使用「节点相对模型根」的变换（排除模型根的朝向 / 姿势合成），
     * 使静止时与竖直拼接完全等价、且随动画（如脊柱扭转）联动，不与翻滚/倒地根姿态耦合。 */
    const _colliderPos = new Vector3()
    const _colliderQuat = new Quaternion()
    const _relMatrix = new Matrix4()
    const _rootInv = new Matrix4()
    const _localColliderMatrix = new Matrix4()
    const _localColliderPos = new Vector3()
    const _localColliderQuat = new Quaternion()
    const _localColliderEuler = new Euler()
    const _localColliderScale = new Vector3(1, 1, 1)

    const bodyToFacing = new Matrix4()
    const inverseBody = new Quaternion()
    const centerOffset = new Vector3()
    const bodyPosition = new Vector3()
    const bodyRotation = new Quaternion()
    const syncColliderFromNode = (
        collider: RAPIER.Collider | undefined,
        group: Object3D | undefined,
        rootGroup: Object3D,
        scale: number,
        centerY: number,
        localOffset?: {readonly x: number; readonly y: number; readonly z: number},
        localRotation?: {readonly x: number; readonly y: number; readonly z: number},
    ): void => {
        if (collider === undefined || group === undefined) return
        group.updateWorldMatrix(true, false)
        rootGroup.updateWorldMatrix(true, false)
        /* 刚体锁定旋转；模型根的真实世界朝向必须烘入碰撞体相对变换。 */
        _rootInv.copy(rootGroup.matrixWorld).invert()
        _relMatrix.multiplyMatrices(_rootInv, group.matrixWorld)
        _relMatrix.premultiply(bodyToFacing)
        if (localOffset !== undefined || localRotation !== undefined) {
            _localColliderEuler.set(localRotation?.x ?? 0, localRotation?.y ?? 0, localRotation?.z ?? 0, 'XYZ')
            _localColliderQuat.setFromEuler(_localColliderEuler)
            _localColliderMatrix.compose(
                _localColliderPos.set(localOffset?.x ?? 0, localOffset?.y ?? 0, localOffset?.z ?? 0),
                _localColliderQuat,
                _localColliderScale,
            )
            _relMatrix.multiply(_localColliderMatrix)
        }
        _colliderPos.setFromMatrixPosition(_relMatrix)
        _colliderQuat.setFromRotationMatrix(_relMatrix)
        /* 模型根（脚底）→ 刚体中心：Y 平移 -centerY；模型根均匀缩放 scale 需还原到节点局部 */
        _colliderPos.multiplyScalar(scale).addScaledVector(centerOffset, centerY)
        collider.setTranslationWrtParent(_colliderPos)
        collider.setRotationWrtParent(_colliderQuat)
        // 相对变换在下一个物理步才传播。立即同步世界姿态，供本步查询和调试使用。
        collider.setTranslation(_colliderPos.applyQuaternion(bodyRotation).add(bodyPosition))
        collider.setRotation(_colliderQuat.premultiply(bodyRotation))
    }

    /** 用体形碰撞节点相对模型根的变换驱动全部碰撞体；缺省节点时保留静态拼接。 */
    const syncCollidersFromNodes = (entity: CharacterEntity, model: CreatureModel): void => {
        // mesh 仅含游戏偏航，排除展示根的翻滚和倒地旋转。刚体初始旋转只抵消一次。
        const rotation = entity.body.rotation()
        const position = entity.body.translation()
        bodyPosition.set(position.x, position.y, position.z)
        bodyRotation.set(rotation.x, rotation.y, rotation.z, rotation.w)
        inverseBody.copy(bodyRotation).invert()
        centerOffset.set(0, -1, 0).applyQuaternion(inverseBody)
        bodyToFacing.makeRotationFromQuaternion(inverseBody.multiply(entity.mesh.quaternion))
        const layout = bodyFormOf(entity.state.config.bodyFormId).skeleton.colliderLayout
        const scale = entity.state.config.scale
        const centerY = originToCenterY(entity.state.config)
        for (let i = 0; i < layout.length && i < entity.colliders.length; i++) {
            const node = model.jointGroups.get(layout[i].nodeId)
            if (node === undefined) continue
            syncColliderFromNode(entity.colliders[i], node, model.group, scale, centerY)
        }
        const equipment = equipmentColliderSpecs.get(entity.state.identity.id) ?? []
        const colliders = entity.equipmentColliders ?? []
        for (let i = 0; i < equipment.length && i < colliders.length; i++) {
            const spec = equipment[i]
            const node = model.jointGroups.get(spec.nodeId)
            if (node === undefined) continue
            syncColliderFromNode(colliders[i], node, model.group, scale, centerY, spec.offset, spec.rotation)
        }
    }

    /** 重建装备扩展碰撞体（换装 / 切体形 / scale 变更时调用） */
    /** 仅重建体形基础碰撞体，装备扩展在模型装配完成后单独同步。 */
    const rebuildBodyColliders = (entity: CharacterEntity): void => {
        for (const collider of entity.colliders) world.removeCollider(collider, true)
        const {scale, bodyFormId} = entity.state.config
        const layout = bodyFormOf(bodyFormId).skeleton.colliderLayout
        entity.colliders = layout.map(spec => createColliderForBody(world, makeColliderDescForSpec(spec, scale), entity.body))
        entity.mainCollider = entity.colliders[0]
        setBodyMass(entity.body, 1)
        entity.body.wakeUp()
    }

    const rebuildEquipmentColliders = (entity: CharacterEntity, plan: ReturnType<typeof bodyFormOf>, equipment: EquipmentState): void => {
        for (const collider of entity.equipmentColliders ?? []) world.removeCollider(collider, true)
        const specs = collectEquipmentExtensions(plan, equipment).colliders
        const created = specs.map(spec => createColliderForBody(world, makeEquipmentColliderDesc(spec, entity.state.config.scale), entity.body))
        entity.equipmentColliders = created
        equipmentColliderSpecs.set(entity.state.identity.id, specs)
    }

    /** 重建「体形基础 + 装备扩展」受击块清单 */
    const rebuildEquipmentHurtProfile = (entity: CharacterEntity, plan: ReturnType<typeof bodyFormOf>, equipment: EquipmentState): void => {
        const extension = collectEquipmentExtensions(plan, equipment).hurtBlocks
        const profile = [...plan.skeleton.hurtProfile, ...extension]
        entity.state.hurtProfile = profile
        entity.state.hurtBlocks = profile.map(block => zeroWorldHurtBlock(block.id))
    }

    /** 同步全部装备物理扩展（碰撞体 + 受击箱）并立即刷新受击块 */
    const rebuildEquipmentPhysics = (entity: CharacterEntity): void => {
        const plan = bodyFormOf(entity.state.config.bodyFormId)
        const equipment = entity.state.combat.equipment
        rebuildEquipmentHurtProfile(entity, plan, equipment)
        rebuildEquipmentColliders(entity, plan, equipment)
        const model = appearanceModels.get(entity.state.identity.id)
        if (model !== undefined) {
            refreshHurtBlocks(entity, model)
            syncCollidersFromNodes(entity, model)
        }
    }

    return {
        refreshHurtBlocks, syncCollidersFromNodes, rebuildBodyColliders, rebuildEquipmentPhysics,
    }
}
