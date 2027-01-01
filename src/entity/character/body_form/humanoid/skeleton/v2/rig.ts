import type {SkeletonDefinition} from '../../../../../../skeleton/anim/serialization.ts'
import {buildBoneEdges, type BoneEdgeSpec} from '../../../common/creature_runtime/skeleton_bones.ts'
import {LANDMARKS as L} from './constants.ts'

type Side = 'right' | 'left'
type PartId = 'pelvis' | 'torso' | 'head' | `${Side}${'UpperArm' | 'Forearm' | 'Hand' | 'Thigh' | 'Shin' | 'Foot'}`
type Joint = SkeletonDefinition['joints'][number]
type Point = Joint['position']
type Role = 'root' | 'joint' | 'mount' | 'contact' | 'tip'

export interface HumanoidRigOptions {
    readonly height?: number
    /** 两侧可分别调节臂长。双腿共用同一组标志点。 */
    readonly armScale?: Readonly<Partial<Record<Side, number>>>
}

export interface HumanoidRig {
    readonly version: 2
    readonly formId: 'humanoid'
    readonly height: number
    readonly skeleton: SkeletonDefinition
    readonly parts: readonly {readonly id: PartId, readonly parentId?: PartId, readonly rootJointId: string}[]
    readonly bindings: readonly {readonly jointId: string, readonly role: Role, readonly partId?: PartId}[]
}

/** 使用身高归一化坐标布置解剖标志点，输出父关节局部坐标。 */
export const buildHumanoidRig = (options: HumanoidRigOptions = {}): HumanoidRig => {
    const height = options.height ?? 1
    const scales = {right: options.armScale?.right ?? 1, left: options.armScale?.left ?? 1}
    if (![height, scales.right, scales.left].every(value => Number.isFinite(value) && value > 0)) {
        throw new RangeError('身高和臂长倍率必须是有限正数')
    }
    const joints: Joint[] = []
    const edges: BoneEdgeSpec[] = []
    const parts: HumanoidRig['parts'][number][] = []
    const bindings: HumanoidRig['bindings'][number][] = []
    const points = new Map<string, Point>()
    const owners = new Map<string, PartId>()
    const add = (
        id: string, name: string, parentId: string | undefined, point: Point,
        partId: PartId | undefined, role: Role = 'joint', bone?: string, boneId = id + 'Bone',
    ) => {
        const base = parentId === undefined ? [0, 0, 0] as const : points.get(parentId)
        if (base === undefined || points.has(id)) throw new Error(`关节重复或父级无效：${id}`)
        const [x, y, z] = point
        const position: Point = [(x - base[0]) * height, (y - base[1]) * height, (z - base[2]) * height]
        if (!position.every(Number.isFinite)) throw new RangeError(`关节位置超出范围：${id}`)
        points.set(id, point)
        joints.push({id, name, parentId, position, rotation: [0, 0, 0, 1]})
        bindings.push({jointId: id, role, partId})
        if (partId !== undefined) {
            const parentPart = parentId === undefined ? undefined : owners.get(parentId)
            if (parentPart !== partId) parts.push({id: partId, parentId: parentPart, rootJointId: id})
            owners.set(id, partId)
        }
        if (bone !== undefined && parentId !== undefined) edges.push([boneId, bone, parentId, id])
    }

    add('root', '物理根', undefined, [0, 0, 0], undefined, 'root')
    add('pelvis', '骨盆', 'root', [0, L.hip, 0], 'pelvis')
    add('spine', '腰椎', 'pelvis', [0, L.lumbar, 0], 'torso', 'joint', '腰部')
    add('chest', '胸椎', 'spine', [0, L.chest, 0], 'torso', 'joint', '躯干', 'torso')
    add('headNeck', '颈根', 'chest', [0, L.neck, 0], 'torso', 'joint', '胸部')
    add('head', '头部', 'headNeck', [0, L.head, 0], 'head', 'joint', '颈部', 'neck')
    add('headTop', '头顶', 'head', [0, 1, 0], 'head', 'tip', '头部', 'skull')
    add('backWeaponMount', '背部挂点', 'chest', [0, L.chest, -L.backOffset], 'torso', 'mount')

    for (const side of ['right', 'left'] as const) {
        const sign = side === 'right' ? -1 : 1
        const label = side === 'right' ? '右' : '左'
        const upperArm = L.upperArm * scales[side]
        const forearm = L.forearm * scales[side]
        const elbowX = L.shoulderHalfWidth + upperArm * Math.sin(L.armAngle)
        const elbowY = L.shoulder - upperArm * Math.cos(L.armAngle)
        const distal = (length: number, offset = 0): Point => [
            sign * (elbowX + length * Math.cos(L.elbowFlexion) * Math.sin(L.armAngle)),
            elbowY - length * Math.cos(L.elbowFlexion) * Math.cos(L.armAngle),
            length * Math.sin(L.elbowFlexion) + offset,
        ]
        const hipX = sign * L.hipHalfWidth
        const joint = (
            suffix: string, name: string, parent: string, point: Point, part: PartId,
            bone?: string, role: Role = 'joint', boneId?: string,
        ) =>
            add(side + suffix, label + name, parent, point, part, role, bone === undefined ? undefined : label + bone, boneId)

        joint('Clavicle', '锁骨根', 'chest', [sign * L.clavicleHalfWidth, L.clavicle, 0], 'torso')
        joint('ArmShoulder', '肩', side + 'Clavicle', [sign * L.shoulderHalfWidth, L.shoulder, 0], `${side}UpperArm`, '锁骨')
        joint('ArmElbow', '肘', side + 'ArmShoulder', [sign * elbowX, elbowY, 0], `${side}Forearm`, '上臂', 'joint', `${side}UpperArm`)
        joint('WristPivot', '腕', side + 'ArmElbow', distal(forearm), `${side}Hand`, '前臂', 'joint', `${side}Forearm`)
        joint('HandPivot', '掌心', side + 'WristPivot', distal(forearm + L.palm), `${side}Hand`, '手掌', 'joint', `${side}Hand`)
        joint('WeaponMount', '握点', side + 'HandPivot', distal(forearm + L.palm, L.gripForward), `${side}Hand`, undefined, 'mount')
        joint('WaistMount', '腰挂点', 'pelvis', [sign * L.beltHalfWidth, L.beltHeight, 0], 'pelvis', undefined, 'mount')
        joint('LegHip', '髋', 'pelvis', [hipX, L.hip, 0], `${side}Thigh`)
        joint('LegKnee', '膝', side + 'LegHip', [hipX, L.knee, L.kneeForward], `${side}Shin`, '大腿', 'joint', `${side}Thigh`)
        joint('Foot', '踝', side + 'LegKnee', [hipX, L.ankle, 0], `${side}Foot`, '小腿', 'joint', `${side}Shin`)
        joint('Toe', '前脚掌', side + 'Foot', [hipX, L.ballHeight, L.ballForward], `${side}Foot`, '足弓')
        joint('ToeTip', '脚尖', side + 'Toe', [hipX, 0, L.toeForward], `${side}Foot`, '脚趾', 'contact')
        joint('Heel', '脚跟', side + 'Foot', [hipX, 0, -L.heelBack], `${side}Foot`, undefined, 'contact')
    }
    const bones = buildBoneEdges(joints, edges)
    if (bones.some(bone => !Number.isFinite(bone.length) || bone.length <= 0)) {
        throw new RangeError('身高或臂长导致骨段长度无效')
    }
    return {version: 2, formId: 'humanoid', height, skeleton: {joints, bones}, parts, bindings}
}
