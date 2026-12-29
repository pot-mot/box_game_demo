import {DynamicDrawUsage, Group, InstancedMesh, Mesh, MeshStandardMaterial, type BufferGeometry, type Color, type Object3D, type Scene} from 'three'

type Part = Mesh<BufferGeometry, MeshStandardMaterial>
interface Batch {
    members: Part[]
    draw?: InstancedMesh
    template: Part
    active: boolean
}
interface Source {
    key: string
    material: MeshStandardMaterial
    color: Color
    emissive: Color
}

const sources = new WeakMap<Mesh, Source>()

/**
 * 仅登记装配结束后拓扑、几何体与静态材质属性（`alphaTest` / `emissiveIntensity` / `roughness` / `metalness` /
 * `side` / `flatShading` / `vertexColors` / `layers` / `renderOrder` 等）均固定的外观。
 * 严禁对已登记的刚体网格原地替换 `geometry` 或修改上述材质属性（运行时仅允许修改 `visible` / `transparent` /
 * `opacity` / `color` / `emissive`）；否则须重建网格并重新登记。
 * 位置由当前骨骼驱动，不纳入匹配键。
 */
export const registerRigidPart = (mesh: Mesh): void => {
    const m = mesh.material
    if (!(m instanceof MeshStandardMaterial) || m.transparent || m.opacity !== 1 || m.alphaTest) return
    const g = mesh.geometry
    // 粗分桶后还会逐项检查缓冲数据，避免尺寸相近的甲片被误合并。
    const key = [g.attributes.position.count, g.index?.count, m.map?.uuid, m.roughness, m.metalness,
        m.side, m.flatShading, m.vertexColors, m.color.getHex(), m.emissive.getHex(), mesh.castShadow,
        mesh.receiveShadow, mesh.layers.mask, mesh.renderOrder].join('/')
    sources.set(mesh, {key, material: m, color: m.color.clone(), emissive: m.emissive.clone()})
}

const sameGeometry = (a: BufferGeometry, b: BufferGeometry): boolean => {
    if (a === b) return true
    const names = Object.keys(a.attributes)
    if (names.length !== Object.keys(b.attributes).length) return false
    for (const name of [...names, 'index']) {
        const x = name === 'index' ? a.index : a.attributes[name]
        const y = name === 'index' ? b.index : b.attributes[name]
        if (x === y) continue
        if (!x || !y || x.itemSize !== y.itemSize || x.normalized !== y.normalized
            || x.array.constructor !== y.array.constructor || x.array.length !== y.array.length) return false
        for (let i = 0; i < x.array.length; i++) if (x.array[i] !== y.array[i]) return false
    }
    return true
}

/** Three 在场景矩阵更新后、阴影和主通道之前调用。绘制结束即恢复源节点供拾取与编辑。 */
export const installCharacterInstances = (scene: Scene, actors: readonly {appearanceGroup: Group}[]): (() => void) => {
    const assignments = new WeakMap<Part, Batch>()
    const buckets = new Map<string, Batch[]>()
    const layer = new Group()
    layer.matrixWorldAutoUpdate = false
    const before = scene.onBeforeRender
    const after = scene.onAfterRender
    const hidden: Part[] = []
    const collect = (node: Object3D): void => {
        if (!(node instanceof Mesh)) return
        const s = sources.get(node)
        if (!s || node.children.length || node.material !== s.material) return
        const m = s.material
        if (m.transparent || m.opacity !== 1 || !m.visible || !m.color.equals(s.color)
            || !m.emissive.equals(s.emissive)) return
        const part = node as Part
        let batch = assignments.get(part)
        if (!batch?.active) {
            let list = buckets.get(s.key)
            if (!list) {
                list = []
                buckets.set(s.key, list)
            }
            batch = list.find(b => sameGeometry(b.template.geometry, part.geometry))
            if (!batch) {
                batch = {members: [], template: part, active: true}
                list.push(batch)
            }
            assignments.set(part, batch)
        }
        batch.members.push(part)
    }
    const restore = (): void => {
        for (const mesh of hidden) mesh.visible = true
        hidden.length = 0
        layer.removeFromParent()
    }
    const begin: Scene['onBeforeRender'] = function (this: Scene, ...args) {
        before.apply(this, args)
        restore()
        for (const actor of actors) {
            const root = actor.appearanceGroup
            if (root.parent === scene && root.visible) root.traverseVisible(collect)
        }
        for (const [key, list] of buckets) {
            for (let i = list.length - 1; i >= 0; i--) {
                const b = list[i], parts = b.members
                if (!parts.length) {
                    b.draw?.removeFromParent()
                    b.draw?.dispose()
                    b.active = false
                    list.splice(i, 1)
                    continue
                }
                const first = parts[0]
                b.template = first
                if (parts.length >= 2) {
                    if (!b.draw || b.draw.instanceMatrix.count < parts.length) {
                        b.draw?.removeFromParent()
                        b.draw?.dispose()
                        const draw = b.draw = new InstancedMesh(first.geometry, first.material, 2 ** Math.ceil(Math.log2(parts.length)))
                        draw.instanceMatrix.setUsage(DynamicDrawUsage)
                        draw.castShadow = first.castShadow
                        draw.receiveShadow = first.receiveShadow
                        draw.layers.mask = first.layers.mask
                        draw.renderOrder = first.renderOrder
                        layer.add(draw)
                    }
                    const draw = b.draw
                    draw.visible = true
                    draw.geometry = first.geometry
                    draw.material = first.material
                    draw.count = parts.length
                    for (let j = 0; j < parts.length; j++) {
                        const mesh = parts[j]
                        draw.setMatrixAt(j, mesh.matrixWorld)
                        mesh.visible = false
                        hidden.push(mesh)
                    }
                    draw.instanceMatrix.needsUpdate = true
                    draw.computeBoundingSphere()
                } else if (b.draw) {
                    b.draw.visible = false
                    b.draw.geometry = first.geometry
                    b.draw.material = first.material
                }
                parts.length = 0
            }
            if (!list.length) buckets.delete(key)
        }
        if (hidden.length) scene.add(layer)
    }
    const end: Scene['onAfterRender'] = function (this: Scene, ...args) {
        restore()
        after.apply(this, args)
    }
    scene.onBeforeRender = begin
    scene.onAfterRender = end
    return () => {
        restore()
        if (scene.onBeforeRender === begin) scene.onBeforeRender = before
        if (scene.onAfterRender === end) scene.onAfterRender = after
        for (const list of buckets.values()) for (const b of list) {
            b.active = false
            b.draw?.dispose()
        }
        buckets.clear()
    }
}
