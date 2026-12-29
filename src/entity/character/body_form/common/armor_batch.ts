import {registerRigidPart} from '../../render/instances.ts'
import {BufferAttribute, Mesh, MeshStandardMaterial, type Object3D} from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import type {MeshBuilder} from '../../../common/render/mesh_builder.ts'

/** 每次锻造只合并同一槽位同一挂点的静态甲片。主色与镶边色写入线性顶点色。 */
export const batchArmor = (builder: MeshBuilder, parts: Object3D[]): Object3D[] => {
    const batches = new Map<string, Mesh[]>()
    const result: Object3D[] = []
    for (const mesh of parts) {
        if (!(mesh instanceof Mesh) || !(mesh.material instanceof MeshStandardMaterial)
            || mesh.children.length || mesh.material.transparent || mesh.material.opacity !== 1
            || mesh.material.alphaTest !== 0 || mesh.material.vertexColors) {
            result.push(mesh)
            continue
        }
        const m = mesh.material
        const key = [m.map?.uuid, m.metalness, m.roughness, m.side, m.flatShading,
            m.emissive.getHex(), m.emissiveIntensity, !!mesh.geometry.index,
            mesh.castShadow, mesh.receiveShadow, mesh.layers.mask, mesh.renderOrder].join(':')
        const batch = batches.get(key)
        if (batch) batch.push(mesh)
        else batches.set(key, [mesh])
    }
    for (const batch of batches.values()) {
        const first = batch[0]
        if (batch.length > 1) {
            const geometry = mergeGeometries(batch.map(mesh => {
                mesh.updateMatrix()
                const g = mesh.geometry.clone().applyMatrix4(mesh.matrix)
                const color = new BufferAttribute(new Float32Array(g.getAttribute('position').count * 3), 3)
                const {r, g: green, b} = (mesh.material as MeshStandardMaterial).color
                for (let i = 0; i < color.count; i++) color.setXYZ(i, r, green, b)
                g.setAttribute('color', color)
                return g
            }))
            if (!geometry) throw new Error('护甲几何无法合并')
            const material = (first.material as MeshStandardMaterial).clone()
            material.color.set(0xffffff)
            material.vertexColors = true
            builder.trackMaterial(material)
            builder.trackGeometry(geometry)
            first.geometry = geometry
            first.material = material
            first.position.setScalar(0)
            first.rotation.set(0, 0, 0)
            first.scale.setScalar(1)
            for (let i = 1; i < batch.length; i++) batch[i].removeFromParent()
        }
        first.updateMatrix()
        first.matrixAutoUpdate = false
        registerRigidPart(first)
        result.push(first)
    }
    return result
}
