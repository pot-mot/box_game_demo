import {LANDMARKS} from '../skeleton/v2/constants.ts'
import type {Group, Mesh} from 'three'
import {CapsuleGeometry, Mesh as ThreeMesh, MeshBasicMaterial} from 'three'
import type {Skeleton} from '../../../../../skeleton/skeleton.ts'
import type {BoxPartPalette, TrackedBoxPart} from '../../../../../render/box_parts.ts'
import {createHumanoidBase, type HumanoidBaseJoint} from './humanoid_base.ts'
import type {BonePartBinding, SkeletonAppearance} from '../../../../skeleton/appearance.ts'
import {PRESET_PART_SIZES} from '../skeleton/skeleton.ts'
import {MODEL_BASE_HEIGHT, MODEL_BASE_WIDTH} from '../../../../../render/constants.ts'
import {COLLIDER_MESH_OPACITY} from '../../../render/constants.ts'

/** 人形外观装配结果：通用外观 + 关节 id → 部件（供模型字段暴露，如躯干/头/手） */
export interface CharacterAppearance extends SkeletonAppearance {
    /** 关节 id → 该关节上挂载的部件（每个关节至多一个） */
    readonly jointParts: ReadonlyMap<string, TrackedBoxPart>
    /** 上/下半身物理碰撞块的半胶囊可视化 mesh（edit 模式显示，随碰撞节点变换） */
    readonly colliderMeshes: readonly Mesh[]
}

/**
 * 把人形外观部件装配到关节 Group 层级上（预设骨架约定 id）：
 * 肘、膝周围由相邻两段共同驱动，其余网格随关节刚性挂载。
 * 无对应关节 id 的部件跳过（骨架被编辑后部件可能缺失）。
 *
 * 这是**生产模型与骨骼编辑器共用的唯一外观构建器**：两侧都据此装配出含手部的人形，
 * 保证游玩/展示/编辑三处外观一致。
 */
export const assembleCharacterAppearance = (
    groups: ReadonlyMap<string, Group>,
    palette: BoxPartPalette,
): CharacterAppearance => {
    const s = PRESET_PART_SIZES
    const humanoidBase = createHumanoidBase(groups, palette)
    const boneParts = new Map<string, BonePartBinding>()
    const jointParts = new Map<string, TrackedBoxPart>()
    const partMeshes: Mesh[] = []

    const mount = (jointId: HumanoidBaseJoint, boneId?: string, baseHeight = 0): void => {
        const group = groups.get(jointId)
        if (!group) return
        const part = humanoidBase.mount(jointId)
        part.mesh.userData.jointId = jointId
        if (boneId !== undefined) {
            part.mesh.userData.boneId = boneId
            boneParts.set(boneId, {boneId, part, baseHeight})
        }
        group.add(part.mesh)
        partMeshes.push(part.mesh)
        if (jointId === 'head') {
            const hair = humanoidBase.mount('hair')
            const fringe = hair.mesh
            fringe.userData.jointId = jointId
            part.mesh.add(fringe)
            jointParts.set(jointId, {...part, fringe, materials: [...part.materials, ...hair.materials]})
        } else {
            jointParts.set(jointId, part)
        }
    }

    mount('chest')
    mount('head')
    mount('headNeck')
    for (const side of ['right', 'left'] as const) {
        mount(`${side}ArmShoulder`, `${side}UpperArm`, s.upperArmH)
        mount(`${side}ArmElbow`, `${side}Forearm`, LANDMARKS.forearm * MODEL_BASE_HEIGHT)
        mount(`${side}HandPivot`)
        mount(`${side}LegHip`, `${side}Thigh`, s.thighH)
        mount(`${side}LegKnee`, `${side}Shin`, s.shinH)
    }

    /* 上/下半身物理碰撞块的半胶囊可视化（挂到碰撞节点组；仅调试层，play 模式由 world 隐藏） */
    const colliderMeshes: Mesh[] = []
    {
        const radius = MODEL_BASE_WIDTH / 2
        const halfHalfHeight = (MODEL_BASE_HEIGHT / 2 - radius) / 2
        for (const jointId of ['lowerBodyCollider', 'upperBodyCollider']) {
            const group = groups.get(jointId)
            if (group === undefined) continue
            const mesh = new ThreeMesh(
                new CapsuleGeometry(radius, halfHalfHeight * 2, 6, 12),
                new MeshBasicMaterial({color: 0x888888, transparent: true, opacity: COLLIDER_MESH_OPACITY, depthWrite: false}),
            )
            mesh.userData.colliderDebug = true
            group.add(mesh)
            colliderMeshes.push(mesh)
        }
    }

    const cleanup = (): void => {
        humanoidBase.cleanup()
        for (const mesh of colliderMeshes) {
            mesh.removeFromParent()
            mesh.geometry.dispose()
            if (mesh.material instanceof MeshBasicMaterial) mesh.material.dispose()
        }
        colliderMeshes.length = 0
    }

    return {boneParts, jointParts, partMeshes, colliderMeshes, cleanup}
}

/** 按骨骼段两端关节实际距离缩放部件（面板/IK/拖拽修改后调用）；零长段保留基准形态。
 *  直接用世界距离而非 `bone.length`，避免拖拽关节后 length 缓存未同步导致的部件与骨架不一致。 */
export const resizeBoneParts = (skeleton: Skeleton, appearance: CharacterAppearance): void => {
    for (const [boneId, binding] of appearance.boneParts) {
        const bone = skeleton.findBone(boneId)
        if (bone === undefined) continue
        const headPos = skeleton.getWorldPosition(bone.head.id)
        const tailPos = skeleton.getWorldPosition(bone.tail.id)
        if (headPos === undefined || tailPos === undefined) continue
        const length = headPos.distanceTo(tailPos)
        if (length <= 0) continue
        const scale = length / binding.baseHeight
        binding.part.mesh.scale.y = scale
    }
}
