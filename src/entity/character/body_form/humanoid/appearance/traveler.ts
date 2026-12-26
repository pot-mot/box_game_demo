import {
    Bone, BufferGeometry, DoubleSide, Float32BufferAttribute, type Group,
    Matrix4, Mesh, MeshStandardMaterial, Skeleton, SkinnedMesh, Uint16BufferAttribute,
} from 'three'
import type {BoxPartPalette, TrackedBoxPart} from '../../../../../render/box_parts.ts'
import {MODEL_ROUGHNESS} from '../../../../../render/constants.ts'
import {PRESET_PART_SIZES as sizes} from '../skeleton/skeleton.ts'
import {
    TRAVELER_COLOR_PRECISION, TRAVELER_HEAD_HEIGHT, TRAVELER_HEAD_SCALE, TRAVELER_HEIGHT_PRECISION, TRAVELER_LEG_RADIUS,
    TRAVELER_JOINT_BLEND, TRAVELER_LIMB_RADIUS, TRAVELER_NORMAL_PRECISION,
    TRAVELER_TORSO_HALF_WIDTH, TRAVELER_VERTEX_STRIDE, TRAVELER_WIDTH_PRECISION,
} from './constants.ts'
import data from './traveler.json' with {type: 'json'}

type Section = keyof typeof data
export type TravelerJoint = Exclude<Section, 'hair'>

interface Segment {
    readonly widthScale: number
    readonly length: number
    readonly offset: number
    readonly chain?: readonly [TravelerJoint, TravelerJoint]
}

const arm = (side: 'right' | 'left', upper: boolean): Segment => ({
    widthScale: sizes.armW / (2 * TRAVELER_LIMB_RADIUS),
    length: upper ? sizes.upperArmH : sizes.forearmH,
    offset: upper ? -sizes.upperArmH : 0,
    chain: [`${side}ArmShoulder`, `${side}ArmElbow`],
})

const leg = (side: 'right' | 'left', upper: boolean): Segment => ({
    widthScale: sizes.legW / (2 * TRAVELER_LEG_RADIUS),
    length: upper ? sizes.thighH : sizes.shinH,
    offset: upper ? -sizes.thighH : 0,
    chain: [`${side}LegHip`, `${side}LegKnee`],
})

const head = {
    widthScale: sizes.headH * TRAVELER_HEAD_SCALE / TRAVELER_HEAD_HEIGHT,
    length: sizes.headH * TRAVELER_HEAD_SCALE,
    offset: sizes.headH,
}
const hand = {widthScale: sizes.armW / (2 * TRAVELER_LIMB_RADIUS), length: sizes.forearmH, offset: 0}
const segments: Record<Section, Segment> = {
    hair: head, headNeck: head,
    spine: {widthScale: sizes.bodyW / (2 * TRAVELER_TORSO_HALF_WIDTH), length: sizes.bodyH, offset: 0},
    leftHandPivot: hand, rightHandPivot: hand,
    leftArmShoulder: arm('left', true), rightArmShoulder: arm('right', true),
    leftArmElbow: arm('left', false), rightArmElbow: arm('right', false),
    leftLegHip: leg('left', true), rightLegHip: leg('right', true),
    leftLegKnee: leg('left', false), rightLegKnee: leg('right', false),
}

/** 顶点相对挂载关节。肘、膝两侧共用同一权重函数，避免屈曲时裂开。 */
const buildGeometry = (id: Section): BufferGeometry => {
    const {points, surfaces} = data[id]
    const {widthScale, length, offset, chain} = segments[id]
    const positions: number[] = []
    const normals: number[] = []
    const colors: number[] = []
    const indices: number[] = []
    const weights: number[] = []
    for (let i = 0; i < points.length; i += TRAVELER_VERTEX_STRIDE) {
        const height = points[i + 1] / TRAVELER_HEIGHT_PRECISION
        positions.push(points[i] * widthScale / TRAVELER_WIDTH_PRECISION,
            height * length + offset, points[i + 2] * widthScale / TRAVELER_WIDTH_PRECISION)
        for (let j = 0; j < 3; j++) {
            normals.push(points[i + 3 + j] / TRAVELER_NORMAL_PRECISION)
            colors.push(points[i + 6 + j] / TRAVELER_COLOR_PRECISION)
        }
        if (chain) {
            const upper = Math.max(0, Math.min(1, (1 + height / TRAVELER_JOINT_BLEND) / 2))
            indices.push(0, 1, 0, 0)
            weights.push(upper, 1 - upper, 0, 0)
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
export const createTraveler = (groups: ReadonlyMap<string, Group>, palette: BoxPartPalette) => {
    users++
    const chains = new Map<TravelerJoint, Skeleton>()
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
        const parent = chain && groups.get(chain[0])
        const child = chain && groups.get(chain[1])
        if (chain && parent && child) {
            let skeleton = chains.get(chain[0])
            const distance = segments[chain[0]].length
            if (!skeleton) {
                const proximal = new Bone()
                const distal = new Bone()
                parent.add(proximal)
                child.add(distal)
                skeleton = new Skeleton([proximal, distal], [new Matrix4(), new Matrix4().makeTranslation(0, distance, 0)])
                chains.set(chain[0], skeleton)
            }
            const skin = new SkinnedMesh(geometry, materials)
            // 绑定空间固定在上臂或大腿，避免把场景坐标和角色缩放烘入骨骼。
            skin.bind(skeleton, new Matrix4().makeTranslation(0, id === chain[0] ? 0 : -distance, 0))
            if (!geometry.boundingSphere) throw new Error('旅行者网格缺少包围球')
            skin.boundingSphere = geometry.boundingSphere.clone()
            skin.boundingSphere.radius += distance * TRAVELER_JOINT_BLEND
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

export const recolorTraveler = (parts: ReadonlyMap<string, TrackedBoxPart>, palette: BoxPartPalette): void => {
    for (const part of parts.values()) {
        for (const material of part.materials) applyPalette(material, palette)
    }
}
