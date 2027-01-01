import {
    Bone, BoxGeometry, BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial,
    Skeleton, SkinnedMesh, Uint16BufferAttribute,
} from 'three'
import {V2_SWORD_PARTS} from '../constants.ts'
import data from '../../../entity/character/body_form/humanoid/appearance/preview_v2.json'

export type PreviewPose = keyof typeof data.poses

export const createPreviewBody = () => {
    const root = new Group()
    const joints = data.bones.map(({name}) => {
        const node = new Bone()
        node.name = name
        return node
    })
    const byName = new Map(joints.map(node => [node.name, node]))
    const joint = (name: string) => {
        const node = byName.get(name)
        if (!node) throw new Error(`缺少关节 ${name}`)
        return node
    }
    data.bones.forEach(({parent}, i) => (parent ? joint(parent) : root).add(joints[i]))
    const surface = new MeshStandardMaterial({vertexColors: true, flatShading: true})
    const parts: Mesh<BufferGeometry, MeshStandardMaterial>[] = []
    const skins = new Map(Object.entries(data.skins))
    const flexible: SkinnedMesh<BufferGeometry, MeshStandardMaterial>[] = []
    for (const [name, batch] of Object.entries(data.batches)) {
        const geometry = new BufferGeometry()
        geometry.setAttribute('position', new Float32BufferAttribute(batch.position, 3))
        geometry.setAttribute('color', new Float32BufferAttribute(batch.color, 3))
        geometry.computeVertexNormals()
        const skin = skins.get(name)
        let mesh: Mesh<BufferGeometry, MeshStandardMaterial>
        if (skin) {
            geometry.setAttribute('skinIndex', new Uint16BufferAttribute(skin.indices, 4))
            geometry.setAttribute('skinWeight', new Float32BufferAttribute(skin.weights, 4))
            const part = new SkinnedMesh(geometry, surface)
            flexible.push(part)
            mesh = part
        } else {
            mesh = new Mesh(geometry, surface)
        }
        parts.push(mesh)
        joint(name).add(mesh)
    }
    const sword = new Group()
    joint('rightWeaponMount').add(sword)
    for (const {size, center, color} of V2_SWORD_PARTS) {
        const mesh = new Mesh(new BoxGeometry(...size), new MeshStandardMaterial({color}))
        mesh.position.z = center
        parts.push(mesh)
        sword.add(mesh)
    }
    for (const part of parts) part.castShadow = true
    const setPose = (pose: PreviewPose, elbow?: number) => {
        const frame = data.poses[pose]
        joints.forEach((node, i) => {
            node.position.fromArray(frame[i])
            node.quaternion.fromArray(frame[i], 3).normalize()
        })
        if (elbow !== undefined) joint('rightArmElbow').rotation.x = -elbow * Math.PI / 180
        sword.visible = pose === 'sword'
    }
    setPose('rest')
    root.updateMatrixWorld(true)
    const skeleton = new Skeleton(joints)
    for (const part of flexible) part.bind(skeleton, part.matrixWorld)
    const apply = (pose: PreviewPose, elbow?: number) => {
        setPose(pose, elbow)
        root.updateMatrixWorld(true)
        // 姿态切换后按新顶点重算剔除范围，避免沿用静止姿态的包围球。
        for (const part of flexible) part.computeBoundingSphere()
    }
    const dispose = () => {
        root.removeFromParent()
        for (const mesh of parts) {
            mesh.geometry.dispose()
            if (mesh.material !== surface) mesh.material.dispose()
        }
        surface.dispose()
        skeleton.dispose()
    }
    return {root, apply, dispose}
}
