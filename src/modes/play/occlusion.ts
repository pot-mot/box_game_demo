import {Mesh, Raycaster, Vector3, type Material, type Object3D, type Intersection} from 'three'
import {OCCLUSION} from './constants.ts'

interface Fade {
    readonly original: Material | Material[]
    readonly replacement: Material | Material[]
    readonly copies: Material[]
    amount: number
    blocked: boolean
}

export interface OcclusionSources {
    readonly boxes?: () => readonly {readonly mesh: Object3D}[]
    readonly items?: () => readonly {readonly mesh: Object3D}[]
    readonly interactables?: () => readonly {readonly group: Object3D}[]
}

/** 只检测已登记的独立物体，建筑分块、地形和角色永远不参与淡出。 */
export const createOcclusion = (sources: OcclusionSources) => {
    const fades = new Map<Mesh, Fade>()
    const ray = new Raycaster()
    const reverse = new Raycaster()
    const direction = new Vector3()
    const hits: Intersection[] = []
    const restore = (mesh: Mesh, fade: Fade): void => {
        if (mesh.material === fade.replacement) mesh.material = fade.original
        for (const material of fade.copies) material.dispose()
        fades.delete(mesh)
    }
    const visit = (node: Object3D): void => {
        if (!node.visible) return
        if (node instanceof Mesh) {
            const original: Material | Material[] = node.material
            const current = fades.get(node)
            if (current || (Array.isArray(original) ? original.some(m => !m.transparent) : !original.transparent)) {
                hits.length = 0
                node.raycast(ray, hits)
                /* 镜头落入封闭物体内部时，正向射线通常只遇到被剔除的背面。 */
                if (hits.length === 0) node.raycast(reverse, hits)
                if (hits.length > 0) {
                    if (current) current.blocked = true
                    else {
                        const copies: Material[] = []
                        const clone = (material: Material): Material => {
                            if (material.transparent) return material
                            const copy = material.clone()
                            copy.transparent = true
                            copy.depthWrite = false
                            copy.alphaTest *= OCCLUSION.opacity
                            copies.push(copy)
                            return copy
                        }
                        const replacement = Array.isArray(original) ? original.map(clone) : clone(original)
                        node.material = replacement
                        fades.set(node, {original, replacement, copies, amount: 0, blocked: true})
                    }
                }
            }
        }
        for (const child of node.children) visit(child)
    }
    const check = (root: Object3D): void => {
        root.updateWorldMatrix(true, true)
        visit(root)
    }
    const update = (camera: Vector3, target: Vector3 | undefined, dt: number): void => {
        if (target) {
            const length = direction.subVectors(camera, target).length()
            direction.normalize()
            reverse.far = length
            reverse.set(target, direction)
            ray.far = length
            ray.set(camera, direction.negate())
            if (sources.boxes) for (const box of sources.boxes()) check(box.mesh)
            if (sources.items) for (const item of sources.items()) check(item.mesh)
            if (sources.interactables) for (const item of sources.interactables()) check(item.group)
            hits.length = 0
        }
        for (const [mesh, fade] of fades) {
            fade.amount = Math.max(0, Math.min(1, fade.amount + dt * (fade.blocked ? OCCLUSION.enter : -OCCLUSION.leave)))
            if (fade.amount === 0 || mesh.material !== fade.replacement || mesh.parent === null) {
                restore(mesh, fade)
                continue
            }
            for (const copy of fade.copies) copy.opacity = 1 - fade.amount * (1 - OCCLUSION.opacity)
            fade.blocked = false
        }
    }
    const dispose = (): void => {
        for (const [mesh, fade] of fades) restore(mesh, fade)
    }
    return {update, dispose}
}
