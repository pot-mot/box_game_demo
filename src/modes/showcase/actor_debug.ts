import {
    BufferAttribute,
    BufferGeometry,
    Group,
    LineBasicMaterial,
    LineSegments,
    Mesh,
    MeshBasicMaterial,
    OctahedronGeometry,
    Quaternion,
    SphereGeometry,
    Vector3,
    type Scene,
} from 'three'
import {GROUND_NORMAL_COLOR, GROUND_NORMAL_LENGTH} from './constants.ts'
import {createModelVisibility} from './model_visibility.ts'
import type {CreatureModel} from '../../entity/character/appearance/types.ts'
import type {HurtBlockProfile, WorldHurtBlock} from '../../character/hurt_blocks.ts'
import {worldizeHurtBlock} from '../../character/hurt_blocks.ts'
import type {CharacterDebugView as CharacterDebugViewKind} from '../../character/debug_views.ts'
import {createCharacterDebugView, type CharacterDebugView} from '../../entity/character/render/debug_view.ts'
import {
    BONE_DIAMOND_COLOR,
    BONE_DIAMOND_MIN_LENGTH,
    BONE_DIAMOND_THICKNESS,
    JOINT_GIZMO_COLOR,
    JOINT_GIZMO_RADIUS,
} from '../../entity/skeleton/constants.ts'

/** 展示角色可切换的调试项：角色模型 / 武器模型 / 特效（默认开） + 碰撞/受击/攻击箱 + 骨骼节点/段 + 地面向量（默认关） */
export const SHOWCASE_DEBUG_BOX_KINDS = ['collision', 'hurt', 'attack'] as const satisfies readonly CharacterDebugViewKind[]
export const SHOWCASE_DEBUG_KINDS = [
    'character_model',
    'weapon_model',
    'vfx',
    'collision',
    'hurt',
    'attack',
    'skeleton_joints',
    'skeleton_bones',
    'ground_normals',
] as const
export type ShowcaseDebugKind = typeof SHOWCASE_DEBUG_KINDS[number]

export const defaultShowcaseDebugState = (): Record<ShowcaseDebugKind, boolean> => ({
    character_model: true,
    weapon_model: true,
    vfx: true,
    collision: false,
    hurt: false,
    attack: false,
    skeleton_joints: false,
    skeleton_bones: false,
    ground_normals: false,
})

export interface GroundNormalSample {
    readonly position: Vector3
    readonly normal: Vector3
}

/** 每个有效支撑点绘制一段法线，顶点与绘制范围可直接随物理帧录制。 */
export const createGroundNormals = (scene: Scene, maxGroundLines: number) => {
    const groundGeo = new BufferGeometry()
    const groundPos = new BufferAttribute(new Float32Array(maxGroundLines * 6), 3)
    groundGeo.setAttribute('position', groundPos)
    groundGeo.setDrawRange(0, 0)
    const groundMat = new LineBasicMaterial({color: GROUND_NORMAL_COLOR, depthTest: false})
    const groundLines = new LineSegments(groundGeo, groundMat)
    groundLines.userData.debugKind = 'ground_normals'
    groundLines.frustumCulled = false
    groundLines.renderOrder = 2
    scene.add(groundLines)

    const sync = (samples: readonly GroundNormalSample[]): void => {
        const count = Math.min(samples.length, maxGroundLines)
        for (let i = 0; i < count; i++) {
            const {position: contact, normal} = samples[i]
            const base = i * 2
            groundPos.setXYZ(base, contact.x, contact.y, contact.z)
            groundPos.setXYZ(
                base + 1,
                contact.x + normal.x * GROUND_NORMAL_LENGTH,
                contact.y + normal.y * GROUND_NORMAL_LENGTH,
                contact.z + normal.z * GROUND_NORMAL_LENGTH,
            )
        }
        groundGeo.setDrawRange(0, count * 2)
        groundPos.needsUpdate = true
    }

    const dispose = (): void => {
        scene.remove(groundLines)
        groundGeo.dispose()
        groundMat.dispose()
    }
    return {lines: groundLines, sync, dispose}
}

const UP = new Vector3(0, 1, 0)

const isBoxKind = (kind: ShowcaseDebugKind): kind is typeof SHOWCASE_DEBUG_BOX_KINDS[number] =>
    kind === 'collision' || kind === 'hurt' || kind === 'attack'

/** 展示角色的调试可视化（默认全隐；每种可独立开关） */
export interface ActorDebug {
    readonly refreshModelVisibility: () => void
    readonly setVisible: (kind: ShowcaseDebugKind, on: boolean) => void
    /** 攻击箱命中窗口是否生效：生效 = 100% 不透明；未生效 = 50% 不透明 */
    readonly setAttackActive: (active: boolean) => void
    /** 是否显示副手武器攻击箱（双手共持时副手挂背，不参与判定） */
    readonly setOffhandAttackEnabled: (enabled: boolean) => void
    /** 更新地面吸附调试向量（接触点与法线） */
    readonly syncGroundNormals: (samples: readonly GroundNormalSample[]) => void
    /** 逐帧同步（在角色动画 / 根姿态写完之后调用） */
    readonly tick: () => void
    readonly dispose: () => void
}

/**
 * 展示角色调试驱动器：
 * - 物理碰撞箱 / 受击箱 / 攻击箱复用 `CharacterDebugView`；
 * - 骨骼节点与骨骼段复用骨骼动画编辑器的球体 / 菱形 X-ray 样式（`entity/skeleton/constants.ts`）；
 * - 地面向量显示足部吸附接触点处的地面法线。
 */
export const createActorDebug = (
    scene: Scene,
    model: CreatureModel,
    hurtProfile: HurtBlockProfile | undefined,
    supportCount = 0,
): ActorDebug => {
    const view: CharacterDebugView = createCharacterDebugView(scene, model)
    const hurtBlocks: Array<WorldHurtBlock | undefined> = []

    const jointList = [...model.jointGroups.values()]
    const jointSet = new Set(jointList)
    const bonePairs: Array<[typeof jointList[number], typeof jointList[number]]> = []
    for (const joint of jointList) {
        const parent = joint.parent
        if (parent !== null && jointSet.has(parent as typeof joint)) {
            bonePairs.push([parent as typeof joint, joint])
        }
    }

    const jointsGroup = new Group()
    jointsGroup.visible = false
    jointsGroup.renderOrder = 1
    const jointGeo = new SphereGeometry(JOINT_GIZMO_RADIUS, 16, 12)
    const jointMat = new MeshBasicMaterial({color: JOINT_GIZMO_COLOR, depthTest: false, depthWrite: false})
    const jointMeshes = jointList.map(() => {
        const mesh = new Mesh(jointGeo, jointMat)
        mesh.renderOrder = 1
        jointsGroup.add(mesh)
        return mesh
    })
    scene.add(jointsGroup)

    const bonesGroup = new Group()
    bonesGroup.visible = false
    bonesGroup.renderOrder = 1
    const boneGeo = new OctahedronGeometry(0.5, 0)
    const boneMat = new MeshBasicMaterial({color: BONE_DIAMOND_COLOR, depthTest: false, depthWrite: false})
    const boneMeshes = bonePairs.map(() => {
        const mesh = new Mesh(boneGeo, boneMat)
        mesh.renderOrder = 1
        bonesGroup.add(mesh)
        return mesh
    })
    scene.add(bonesGroup)

    const ground = createGroundNormals(scene, supportCount)
    ground.lines.visible = false

    let showJoints = false
    let showBones = false
    const tmpA = new Vector3()
    const tmpB = new Vector3()
    const tmpDir = new Vector3()
    const tmpQuat = new Quaternion()

    const visibility = createModelVisibility(model)
    const setVisible = (kind: ShowcaseDebugKind, on: boolean): void => {
        if (kind === 'character_model' || kind === 'weapon_model') {
            visibility.set(kind, on)
        } else if (isBoxKind(kind)) {
            view.setVisible(kind, on)
        } else if (kind === 'skeleton_joints') {
            showJoints = on
            jointsGroup.visible = on
        } else if (kind === 'skeleton_bones') {
            showBones = on
            bonesGroup.visible = on
        } else if (kind === 'ground_normals') {
            ground.lines.visible = on
        }
    }

    const syncGroundNormals = (samples: readonly GroundNormalSample[]): void => {
        if (ground.lines.visible) ground.sync(samples)
    }

    const tick = (): void => {
        if (view.isVisible('hurt') && hurtProfile !== undefined) {
            model.group.updateWorldMatrix(true, true)
            hurtBlocks.length = hurtProfile.length
            for (let i = 0; i < hurtProfile.length; i++) {
                const def = hurtProfile[i]
                const joint = model.jointGroups.get(def.jointId)
                if (joint === undefined) {
                    hurtBlocks[i] = undefined
                    continue
                }
                joint.updateWorldMatrix(true, false)
                hurtBlocks[i] = worldizeHurtBlock(def, joint.matrixWorld.elements)
            }
            view.syncHurt(hurtBlocks)
        }
        if (view.isVisible('attack')) {
            view.syncAttack({ranged: false, offhandEnabled: true, projectileRadius: 0})
        }
        if (showJoints || showBones) {
            model.group.updateWorldMatrix(true, true)
            if (showJoints) {
                for (let i = 0; i < jointList.length; i++) {
                    jointList[i].getWorldPosition(tmpA)
                    jointMeshes[i].position.copy(tmpA)
                }
            }
            if (showBones) {
                for (let i = 0; i < bonePairs.length; i++) {
                    bonePairs[i][0].getWorldPosition(tmpA)
                    bonePairs[i][1].getWorldPosition(tmpB)
                    tmpDir.subVectors(tmpB, tmpA)
                    const length = tmpDir.length()
                    const mesh = boneMeshes[i]
                    if (length < BONE_DIAMOND_MIN_LENGTH) {
                        mesh.visible = false
                        continue
                    }
                    mesh.visible = true
                    mesh.position.addVectors(tmpA, tmpB).multiplyScalar(0.5)
                    tmpDir.divideScalar(length)
                    tmpQuat.setFromUnitVectors(UP, tmpDir)
                    mesh.quaternion.copy(tmpQuat)
                    mesh.scale.set(BONE_DIAMOND_THICKNESS, length, BONE_DIAMOND_THICKNESS)
                }
            }
        }
    }

    return {
        refreshModelVisibility: visibility.refresh,
        setVisible,
        setAttackActive: view.setAttackActive,
        setOffhandAttackEnabled: view.setOffhandAttackEnabled,
        syncGroundNormals,
        tick,
        dispose: () => {
            scene.remove(jointsGroup)
            scene.remove(bonesGroup)
            ground.dispose()
            jointGeo.dispose()
            jointMat.dispose()
            boneGeo.dispose()
            boneMat.dispose()
            view.dispose()
        },
    }
}
