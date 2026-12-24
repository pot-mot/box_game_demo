import {BoxGeometry, BufferGeometry, Euler, Float32BufferAttribute, Group, Matrix3, Matrix4, Mesh, MeshStandardMaterial, Object3D, Quaternion, Vector3, type Material} from 'three'
import {getSurfaceMaterial, type SurfaceMaterialId} from '../../../render/materials/index.ts'
import {scaleBoxUVs} from '../../../render/texture.ts'
import {TILE_SIZE} from '../../../render/constants.ts'
import type {BuildingPropKind} from '../props/kinds.ts'
import type {BuildingProp} from '../types/index.ts'

/** 共享自发光焰心材质单例（火盆 / 火把 / 灯笼视线引导，随进程复用不单独释放） */
const EMISSIVE_EMBER_MATERIAL = new MeshStandardMaterial({
    color: 0xffa64d,
    emissive: 0xff6e1a,
    emissiveIntensity: 1.9,
    roughness: 0.35,
    metalness: 0,
})

/** 道具的一个长方体部件（局部坐标，原点为道具中心；墙面件背贴局部 -Z = -0.5 面） */
interface PropPart {
    readonly w: number
    readonly h: number
    readonly d: number
    readonly x: number
    readonly y: number
    readonly z: number
    readonly rx?: number
    readonly ry?: number
    readonly rz?: number
    /** 可选材质覆写（缺省使用道具主材质） */
    readonly material?: SurfaceMaterialId
    /** 是否使用自发光焰心材质 */
    readonly emissive?: boolean
}

const PROP_PARTS: Record<BuildingPropKind, readonly PropPart[]> = {
    door: [
        {w: 0.78, h: 1.55, d: 0.1, x: 0, y: 0, z: 0},
        {w: 0.06, h: 1.7, d: 0.16, x: -0.42, y: 0, z: 0},
        {w: 0.06, h: 1.7, d: 0.16, x: 0.42, y: 0, z: 0},
        {w: 0.9, h: 0.1, d: 0.16, x: 0, y: 0.85, z: 0},
        {w: 0.06, h: 0.06, d: 0.14, x: 0.3, y: 0, z: 0.06},
    ],
    window: [
        {w: 0.08, h: 0.9, d: 0.16, x: -0.41, y: 0, z: 0},
        {w: 0.08, h: 0.9, d: 0.16, x: 0.41, y: 0, z: 0},
        {w: 0.9, h: 0.08, d: 0.16, x: 0, y: -0.41, z: 0},
        {w: 0.9, h: 0.08, d: 0.16, x: 0, y: 0.41, z: 0},
        {w: 0.06, h: 0.74, d: 0.1, x: 0, y: 0, z: 0},
        {w: 0.74, h: 0.06, d: 0.1, x: 0, y: 0, z: 0},
    ],
    fence: [
        {w: 0.1, h: 1.0, d: 0.1, x: -0.45, y: 0, z: 0},
        {w: 0.1, h: 1.0, d: 0.1, x: 0.45, y: 0, z: 0},
        {w: 0.9, h: 0.08, d: 0.06, x: 0, y: -0.25, z: 0},
        {w: 0.9, h: 0.08, d: 0.06, x: 0, y: 0.25, z: 0},
    ],
    lantern: [
        {w: 0.08, h: 1.0, d: 0.08, x: 0, y: 0, z: 0},
        {w: 0.28, h: 0.28, d: 0.28, x: 0, y: 0.56, z: 0, emissive: true},
        {w: 0.34, h: 0.05, d: 0.34, x: 0, y: 0.72, z: 0},
    ],
    gothic_window: [
        /* 背贴墙面（z = -0.4）：两侧石框 + 底窗台 */
        {w: 0.12, h: 1.5, d: 0.2, x: -0.44, y: -0.05, z: -0.4},
        {w: 0.12, h: 1.5, d: 0.2, x: 0.44, y: -0.05, z: -0.4},
        {w: 1.04, h: 0.12, d: 0.24, x: 0, y: -0.78, z: -0.38},
        /* 尖拱斜檐 */
        {w: 0.62, h: 0.12, d: 0.2, x: -0.2, y: 0.85, z: -0.4, rz: 0.68},
        {w: 0.62, h: 0.12, d: 0.2, x: 0.2, y: 0.85, z: -0.4, rz: -0.68},
        /* 锻铁竖棂与中横栏 */
        {w: 0.05, h: 1.55, d: 0.08, x: 0, y: 0.05, z: -0.42, material: 'wrought_iron'},
        {w: 0.04, h: 1.35, d: 0.08, x: -0.2, y: -0.05, z: -0.42, material: 'wrought_iron'},
        {w: 0.04, h: 1.35, d: 0.08, x: 0.2, y: -0.05, z: -0.42, material: 'wrought_iron'},
        {w: 0.82, h: 0.05, d: 0.08, x: 0, y: 0.15, z: -0.42, material: 'wrought_iron'},
    ],
    spire_finial: [
        {w: 0.64, h: 0.3, d: 0.64, x: 0, y: -0.35, z: 0},
        {w: 0.42, h: 0.75, d: 0.42, x: 0, y: 0.15, z: 0},
        {w: 0.22, h: 0.9, d: 0.22, x: 0, y: 0.92, z: 0},
        {w: 0.08, h: 0.65, d: 0.08, x: 0, y: 1.62, z: 0, material: 'wrought_iron'},
        {w: 0.38, h: 0.06, d: 0.06, x: 0, y: 1.65, z: 0, material: 'wrought_iron'},
    ],
    balustrade: [
        {w: 1.0, h: 0.12, d: 0.22, x: 0, y: -0.44, z: 0},
        {w: 1.0, h: 0.1, d: 0.24, x: 0, y: 0.42, z: 0},
        {w: 0.18, h: 0.8, d: 0.18, x: -0.4, y: -0.02, z: 0},
        {w: 0.12, h: 0.75, d: 0.12, x: -0.1, y: -0.03, z: 0},
        {w: 0.12, h: 0.65, d: 0.12, x: 0.18, y: -0.08, z: 0},
        {w: 0.18, h: 0.8, d: 0.18, x: 0.42, y: -0.02, z: 0},
    ],
    brazier: [
        /* 三脚铁架 + 铁盆 + 自发光炽热炭焰 */
        {w: 0.1, h: 0.85, d: 0.1, x: -0.26, y: -0.08, z: -0.22, rx: 0.14, rz: -0.14, material: 'wrought_iron'},
        {w: 0.1, h: 0.85, d: 0.1, x: 0.26, y: -0.08, z: -0.22, rx: 0.14, rz: 0.14, material: 'wrought_iron'},
        {w: 0.1, h: 0.85, d: 0.1, x: 0, y: -0.08, z: 0.28, rx: -0.18, material: 'wrought_iron'},
        {w: 0.72, h: 0.26, d: 0.72, x: 0, y: 0.35, z: 0, material: 'wrought_iron'},
        {w: 0.56, h: 0.18, d: 0.56, x: 0, y: 0.5, z: 0, emissive: true},
        {w: 0.32, h: 0.26, d: 0.32, x: 0, y: 0.68, z: 0, ry: 0.78, emissive: true},
    ],
    wall_torch: [
        {w: 0.14, h: 0.36, d: 0.08, x: 0, y: 0, z: -0.45, material: 'wrought_iron'},
        {w: 0.08, h: 0.08, d: 0.32, x: 0, y: -0.04, z: -0.28, material: 'wrought_iron'},
        {w: 0.1, h: 0.62, d: 0.1, x: 0, y: 0.16, z: -0.12, rx: 0.28, material: 'aged_wood'},
        {w: 0.2, h: 0.24, d: 0.2, x: 0, y: 0.52, z: -0.02, emissive: true},
    ],
    tattered_banner: [
        /* 贴墙横杆与垂挂战旗（背贴局部 -Z 面，避免悬在体素中央） */
        {w: 1.05, h: 0.08, d: 0.1, x: 0, y: 0.44, z: -0.44, material: 'wrought_iron'},
        {w: 0.82, h: 1.35, d: 0.05, x: 0, y: -0.24, z: -0.42, material: 'banner_cloth'},
        {w: 0.26, h: 0.45, d: 0.05, x: -0.26, y: -1.08, z: -0.42, material: 'banner_cloth'},
        {w: 0.24, h: 0.65, d: 0.05, x: 0.02, y: -1.18, z: -0.42, material: 'banner_cloth'},
        {w: 0.22, h: 0.32, d: 0.05, x: 0.28, y: -1.02, z: -0.42, material: 'banner_cloth'},
    ],
    iron_cage: [
        /* 顶部铁链从 y=+0.5 紧贴上方天花板向下垂挂 */
        {w: 0.08, h: 0.55, d: 0.08, x: 0, y: 0.22, z: 0, material: 'wrought_iron'},
        {w: 0.78, h: 0.08, d: 0.78, x: 0, y: -0.04, z: 0, material: 'wrought_iron'},
        {w: 0.78, h: 0.08, d: 0.78, x: 0, y: -0.96, z: 0, material: 'wrought_iron'},
        {w: 0.06, h: 0.9, d: 0.06, x: -0.34, y: -0.5, z: -0.34, material: 'wrought_iron'},
        {w: 0.06, h: 0.9, d: 0.06, x: 0.34, y: -0.5, z: -0.34, material: 'wrought_iron'},
        {w: 0.06, h: 0.9, d: 0.06, x: -0.34, y: -0.5, z: 0.34, material: 'wrought_iron'},
        {w: 0.06, h: 0.9, d: 0.06, x: 0.34, y: -0.5, z: 0.34, material: 'wrought_iron'},
        {w: 0.05, h: 0.9, d: 0.05, x: 0, y: -0.5, z: 0.34, material: 'wrought_iron'},
        {w: 0.05, h: 0.9, d: 0.05, x: 0, y: -0.5, z: -0.34, material: 'wrought_iron'},
    ],
    scaffold: [
        {w: 0.12, h: 1.8, d: 0.12, x: -0.42, y: 0.4, z: -0.42},
        {w: 0.12, h: 1.8, d: 0.12, x: 0.42, y: 0.4, z: -0.42},
        {w: 0.12, h: 1.8, d: 0.12, x: -0.42, y: 0.4, z: 0.42},
        {w: 0.12, h: 1.8, d: 0.12, x: 0.42, y: 0.4, z: 0.42},
        {w: 1.0, h: 0.1, d: 1.0, x: 0, y: 1.25, z: 0},
        {w: 0.08, h: 1.5, d: 0.08, x: 0, y: 0.4, z: 0.42, rz: 0.58},
    ],
    barrel_stack: [
        {w: 0.48, h: 0.62, d: 0.48, x: -0.22, y: -0.19, z: -0.15},
        {w: 0.52, h: 0.06, d: 0.52, x: -0.22, y: -0.02, z: -0.15, material: 'wrought_iron'},
        {w: 0.46, h: 0.56, d: 0.46, x: 0.24, y: -0.22, z: 0.16, ry: 0.35},
        {w: 0.5, h: 0.06, d: 0.5, x: 0.24, y: -0.1, z: 0.16, ry: 0.35, material: 'wrought_iron'},
        {w: 0.42, h: 0.42, d: 0.42, x: -0.04, y: 0.3, z: -0.02, ry: 0.2},
    ],
}

/** 创建道具网格（局部坐标，围绕原点；按 yawQuarter 绕 Y 旋转） */
export const createPropMesh = (
    kind: BuildingPropKind,
    material: SurfaceMaterialId,
    yawQuarter: number,
): Group => {
    const group = new Group()
    group.rotation.y = yawQuarter * Math.PI / 2
    const sharedMaterial = getSurfaceMaterial(material)
    for (const part of PROP_PARTS[kind]) {
        const geometry = new BoxGeometry(part.w, part.h, part.d)
        scaleBoxUVs(geometry, part.w, part.h, part.d, TILE_SIZE)
        const partMaterial = part.emissive === true
            ? EMISSIVE_EMBER_MATERIAL
            : part.material === undefined ? sharedMaterial : getSurfaceMaterial(part.material)
        const mesh = new Mesh(geometry, partMaterial)
        mesh.castShadow = part.emissive !== true
        mesh.receiveShadow = true
        mesh.position.set(part.x, part.y, part.z)
        if (part.rx !== undefined) mesh.rotation.x = part.rx
        if (part.ry !== undefined) mesh.rotation.y = part.ry
        if (part.rz !== undefined) mesh.rotation.z = part.rz
        group.add(mesh)
    }
    return group
}

/** 释放道具网格的几何体（材质为共享单例，不释放） */
export const disposePropMesh = (group: Group): void => {
    group.traverse(object => {
        if (object instanceof Mesh) object.geometry.dispose()
    })
}

export interface MergedPropsResult {
    /** 按材质合并后的静态装饰网格（大幅削减 Draw Call；关闭 castShadow 保留 receiveShadow） */
    readonly meshes: Mesh[]
    /** 需挂载点光源的轻量锚点（与合并几何解耦） */
    readonly glowAnchors: Array<{anchor: Object3D; kind: 'brazier' | 'torch'}>
}

interface PropBucket {
    readonly positions: number[]
    readonly normals: number[]
    readonly uvs: number[]
    readonly indices: number[]
}

const _propPos = new Vector3()
const _propQuat = new Quaternion()
const _propEuler = new Euler()
const _propScale = new Vector3(1, 1, 1)
const _partPos = new Vector3()
const _partQuat = new Quaternion()
const _partEuler = new Euler()
const _propMatrix = new Matrix4()
const _partMatrix = new Matrix4()
const _combinedMatrix = new Matrix4()
const _normalMatrix = new Matrix3()
const _vertex = new Vector3()

/** 按材质合并静态建筑道具为少量 BufferGeometry，并单独输出火盆/火把/灯笼光源锚点 */
export const buildMergedPropMeshes = (props: readonly BuildingProp[]): MergedPropsResult => {
    const buckets = new Map<Material, PropBucket>()
    const glowAnchors: Array<{anchor: Object3D; kind: 'brazier' | 'torch'}> = []

    const getBucket = (material: Material): PropBucket => {
        let bucket = buckets.get(material)
        if (bucket === undefined) {
            bucket = {positions: [], normals: [], uvs: [], indices: []}
            buckets.set(material, bucket)
        }
        return bucket
    }

    for (let p = 0; p < props.length; p++) {
        const prop = props[p]
        _propPos.set(prop.position[0], prop.position[1], prop.position[2])
        _propEuler.set(0, prop.yawQuarter * Math.PI / 2, 0)
        _propQuat.setFromEuler(_propEuler)
        _propMatrix.compose(_propPos, _propQuat, _propScale)

        if (prop.kind === 'brazier' || prop.kind === 'wall_torch' || prop.kind === 'lantern') {
            const anchor = new Object3D()
            anchor.position.copy(_propPos)
            glowAnchors.push({anchor, kind: prop.kind === 'brazier' ? 'brazier' : 'torch'})
        }

        const sharedMaterial = getSurfaceMaterial(prop.material)
        const parts = PROP_PARTS[prop.kind]
        for (let i = 0; i < parts.length; i++) {
            const part = parts[i]
            const geometry = new BoxGeometry(part.w, part.h, part.d)
            scaleBoxUVs(geometry, part.w, part.h, part.d, TILE_SIZE)
            _partPos.set(part.x, part.y, part.z)
            _partEuler.set(part.rx ?? 0, part.ry ?? 0, part.rz ?? 0)
            _partQuat.setFromEuler(_partEuler)
            _partMatrix.compose(_partPos, _partQuat, _propScale)
            _combinedMatrix.multiplyMatrices(_propMatrix, _partMatrix)
            _normalMatrix.getNormalMatrix(_combinedMatrix)

            const partMaterial = part.emissive === true
                ? EMISSIVE_EMBER_MATERIAL
                : part.material === undefined ? sharedMaterial : getSurfaceMaterial(part.material)
            const bucket = getBucket(partMaterial)
            const baseVertex = bucket.positions.length / 3

            const posAttr = geometry.getAttribute('position')
            const normAttr = geometry.getAttribute('normal')
            const uvAttr = geometry.getAttribute('uv')
            for (let v = 0; v < posAttr.count; v++) {
                _vertex.set(posAttr.getX(v), posAttr.getY(v), posAttr.getZ(v)).applyMatrix4(_combinedMatrix)
                bucket.positions.push(_vertex.x, _vertex.y, _vertex.z)
                _vertex.set(normAttr.getX(v), normAttr.getY(v), normAttr.getZ(v)).applyMatrix3(_normalMatrix).normalize()
                bucket.normals.push(_vertex.x, _vertex.y, _vertex.z)
                bucket.uvs.push(uvAttr.getX(v), uvAttr.getY(v))
            }
            const index = geometry.getIndex()
            if (index !== null) {
                for (let idx = 0; idx < index.count; idx++) bucket.indices.push(baseVertex + index.getX(idx))
            } else {
                for (let idx = 0; idx < posAttr.count; idx++) bucket.indices.push(baseVertex + idx)
            }
            geometry.dispose()
        }
    }

    const meshes: Mesh[] = []
    for (const [material, bucket] of buckets) {
        if (bucket.indices.length === 0) continue
        const geometry = new BufferGeometry()
        geometry.setAttribute('position', new Float32BufferAttribute(bucket.positions, 3))
        geometry.setAttribute('normal', new Float32BufferAttribute(bucket.normals, 3))
        geometry.setAttribute('uv', new Float32BufferAttribute(bucket.uvs, 2))
        geometry.setIndex(bucket.indices)
        const mesh = new Mesh(geometry, material)
        mesh.castShadow = false
        mesh.receiveShadow = true
        meshes.push(mesh)
    }
    return {meshes, glowAnchors}
}
