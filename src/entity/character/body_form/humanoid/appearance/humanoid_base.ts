import {
    Bone, BufferGeometry, DoubleSide, Float32BufferAttribute, type Group,
    Matrix4, Mesh, MeshStandardMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute,
} from 'three'
import type {BoxPartPalette, TrackedBoxPart} from '../../../../../render/box_parts.ts'
import {LANDMARKS as L} from '../skeleton/v2/constants.ts'
import {MODEL_BASE_HEIGHT, MODEL_ROUGHNESS} from '../../../../../render/constants.ts'
import {PRESET_PART_SIZES as sizes} from '../skeleton/skeleton.ts'
import {
    HUMANOID_BASE_COLOR_PRECISION, HUMANOID_BASE_HEAD_HEIGHT, HUMANOID_BASE_HEAD_SCALE, HUMANOID_BASE_HEIGHT_PRECISION, HUMANOID_BASE_LEG_RADIUS,
    HUMANOID_BASE_JOINT_BLEND, HUMANOID_BASE_LIMB_RADIUS, HUMANOID_BASE_NORMAL_PRECISION,
    HUMANOID_BASE_TORSO_HALF_WIDTH, HUMANOID_BASE_VERTEX_STRIDE, HUMANOID_BASE_WIDTH_PRECISION,
} from './constants.ts'
import data from './humanoid_base.json' with {type: 'json'}

type Section = keyof typeof data
export type HumanoidBaseJoint = Exclude<Section, 'hair'>

interface Segment {
    readonly widthScale: number
    readonly length: number
    readonly offset: number
    /** 从近端沿骨链排列。绑定时只读取静止姿态的局部平移。 */
    readonly chain?: readonly string[]
    readonly foot?: boolean
}

const arm = (side: 'right' | 'left', upper: boolean): Segment => ({
    widthScale: sizes.armW / (2 * HUMANOID_BASE_LIMB_RADIUS),
    length: upper ? sizes.upperArmH : sizes.forearmH,
    offset: upper ? -sizes.upperArmH : 0,
    chain: [`${side}ArmShoulder`, `${side}ArmElbow`],
})

const leg = (side: 'right' | 'left', upper: boolean): Segment => ({
    widthScale: sizes.legW / (2 * HUMANOID_BASE_LEG_RADIUS),
    length: upper ? sizes.thighH : L.knee * MODEL_BASE_HEIGHT,
    offset: upper ? -sizes.thighH : 0,
    foot: true,
    chain: [`${side}LegHip`, `${side}LegKnee`, `${side}Foot`, `${side}Toe`],
})

const head = {
    widthScale: sizes.headH * HUMANOID_BASE_HEAD_SCALE / HUMANOID_BASE_HEAD_HEIGHT,
    length: sizes.headH * HUMANOID_BASE_HEAD_SCALE,
    offset: sizes.crownOffset,
}
const hand = {widthScale: sizes.armW / (2 * HUMANOID_BASE_LIMB_RADIUS), length: sizes.forearmH, offset: 0}
const segments: Record<Section, Segment> = {
    hair: head, head, headNeck: {...head, offset: sizes.headH},
    chest: {widthScale: sizes.bodyW / (2 * HUMANOID_BASE_TORSO_HALF_WIDTH), length: sizes.bodyH,
        offset: (L.hip - L.chest) * MODEL_BASE_HEIGHT, chain: ['pelvis', 'spine', 'chest']},
    leftHandPivot: hand, rightHandPivot: hand,
    leftArmShoulder: arm('left', true), rightArmShoulder: arm('right', true),
    leftArmElbow: arm('left', false), rightArmElbow: arm('right', false),
    leftLegHip: leg('left', true), rightLegHip: leg('right', true),
    leftLegKnee: leg('left', false), rightLegKnee: leg('right', false),
}

/** 顶点相对挂载关节。肘、膝两侧共用同一权重函数，避免屈曲时裂开。 */
const buildGeometry = (id: Section): BufferGeometry => {
    const {points, surfaces} = data[id]
    const {widthScale, length, offset, chain, foot} = segments[id]
    const positions: number[] = []
    const normals: number[] = []
    const colors: number[] = []
    const indices: number[] = []
    const weights: number[] = []
    for (let i = 0; i < points.length; i += HUMANOID_BASE_VERTEX_STRIDE) {
        const height = points[i + 1] / HUMANOID_BASE_HEIGHT_PRECISION
        positions.push(points[i] * widthScale / HUMANOID_BASE_WIDTH_PRECISION,
            height * length + offset, points[i + 2] * widthScale / HUMANOID_BASE_WIDTH_PRECISION)
        for (let j = 0; j < 3; j++) {
            normals.push(points[i + 3 + j] / HUMANOID_BASE_NORMAL_PRECISION)
            colors.push(points[i + 6 + j] / HUMANOID_BASE_COLOR_PRECISION)
        }
        if (id === 'chest') {
            const y = L.hip + height * (L.neck - L.hip)
            const pelvis = Math.max(0, Math.min(1, (L.lumbar - y) / (L.lumbar - L.hip)))
            const chest = Math.max(0, Math.min(1, (y - L.lumbar) / (L.chest - L.lumbar)))
            indices.push(0, 1, 2, 0)
            weights.push(pelvis, 1 - pelvis - chest, chest, 0)
        } else if (chain) {
            const upper = Math.max(0, Math.min(1, (1 + height / HUMANOID_BASE_JOINT_BLEND) / 2))
            // 脚底到靴面随脚骨，踝部向小腿渐变，膝部仍共用同一组权重。
            const boot = foot ? Math.max(0, Math.min(1, (-height - 0.63) / 0.18)) : 0
            const forward = points[i + 2] * widthScale / HUMANOID_BASE_WIDTH_PRECISION / MODEL_BASE_HEIGHT
            const toe = boot * Math.max(0, Math.min(1, (forward - L.ballForward) / (L.toeForward - L.ballForward)))
            indices.push(0, 1, foot ? 2 : 0, foot ? 3 : 0)
            weights.push(upper, 1 - upper - boot, boot - toe, toe)
        }
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
    if (chain) {
        geometry.setAttribute('skinIndex', new Uint16BufferAttribute(indices, 4))
        geometry.setAttribute('skinWeight', new Float32BufferAttribute(weights, 4))
    }
    const triangles: number[] = []
    for (const [index, faces] of Object.values(surfaces).entries()) {
        geometry.addGroup(triangles.length, faces.length, index)
        triangles.push(...faces)
    }
    geometry.setIndex(triangles)
    geometry.computeBoundingSphere()
    return geometry
}

const geometries = new Map<Section, BufferGeometry>()
let users = 0

/** 每个模型共用四组双关节蒙皮，骨骼只读取关节层级的变换。 */
export const createHumanoidBase = (groups: ReadonlyMap<string, Group>, palette: BoxPartPalette) => {
    users++
    const chains = new Map<string, Skeleton>()
    const parts = new Map<Section, TrackedBoxPart>()
    const mount = (id: Section): TrackedBoxPart => {
        const {chain} = segments[id]
        const geometry = geometries.get(id) ?? buildGeometry(id)
        geometries.set(id, geometry)
        const materials = Object.keys(data[id].surfaces).map(channel => {
            const material = new MeshStandardMaterial({
                vertexColors: true, roughness: MODEL_ROUGHNESS, side: DoubleSide,
            })
            material.name = channel
            applyPalette(material, palette)
            return material
        })
        let mesh: Mesh
        if (chain) {
            let skeleton = chains.get(chain[0])
            if (!skeleton) {
                const bind = new Matrix4()
                const inverses: Matrix4[] = []
                const bones = chain.map((jointId, index) => {
                    const joint = groups.get(jointId)
                    if (!joint) throw new Error('人形缺少蒙皮关节 ' + jointId)
                    if (index > 0) bind.multiply(new Matrix4().makeTranslation(joint.position))
                    inverses.push(bind.clone().invert())
                    const bone = new Bone()
                    joint.add(bone)
                    return bone
                })
                skeleton = new Skeleton(bones, inverses)
                chains.set(chain[0], skeleton)
            }
            const skin = new SkinnedMesh(geometry, materials)
            // 用相对链首的静止变换，排除场景平移和角色缩放。
            skin.bind(skeleton, skeleton.boneInverses[chain.indexOf(id)].clone().invert())
            if (!geometry.boundingSphere) throw new Error('人型基础模型网格缺少包围球')
            skin.boundingSphere = geometry.boundingSphere.clone()
            skin.boundingSphere.radius += segments[id].length * HUMANOID_BASE_JOINT_BLEND
            mesh = skin
        } else {
            mesh = new Mesh(geometry, materials)
        }
        mesh.castShadow = mesh.receiveShadow = true
        const part = {mesh, geometry, materials}
        parts.set(id, part)
        return part
    }
    let disposed = false
    const cleanup = (): void => {
        if (disposed) return
        disposed = true
        for (const skeleton of chains.values()) {
            for (const bone of skeleton.bones) bone.removeFromParent()
            skeleton.dispose()
        }
        for (const part of parts.values()) {
            part.mesh.removeFromParent()
            for (const material of part.materials) material.dispose()
        }
        chains.clear()
        parts.clear()
        if (--users === 0) {
            for (const geometry of geometries.values()) geometry.dispose()
            geometries.clear()
        }
    }
    return {mount, cleanup}
}

const applyPalette = (material: MeshStandardMaterial, palette: BoxPartPalette): void => {
    const key = material.name
    if (key === 'bodyColor' || key === 'legColor' || key === 'hairColor' || key === 'skinColor') {
        material.color.setHex(palette[key])
    }
}

export const recolorHumanoidBase = (parts: ReadonlyMap<string, TrackedBoxPart>, palette: BoxPartPalette): void => {
    for (const part of parts.values()) {
        for (const material of part.materials) applyPalette(material, palette)
    }
}
