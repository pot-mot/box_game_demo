import {Mesh, Raycaster, Vector3, type Material, type Object3D, type Intersection} from 'three'
import type {CameraDistanceResolver} from '../../physics/camera_collision.ts'
import {OCCLUSION} from './constants.ts'

interface Fade {
    readonly original: Material | Material[]
    readonly replacement: Material | Material[]
    readonly copies: Material[]
    amount: number
    blocked: boolean
}

/** 球扫只做粗筛。仅在遮挡期间检查视线经过的可见网格，不修改共享材质。 */
export const createOcclusion = (scene: Object3D, probe: CameraDistanceResolver) => {
    const fades = new Map<Mesh, Fade>()
    const ray = new Raycaster()
    const reverse = new Raycaster()
    const direction = new Vector3()
    const hits: Intersection[] = []
    const excluded = new Set<Object3D>()
    const restore = (mesh: Mesh, fade: Fade): void => {
        if (mesh.material === fade.replacement) mesh.material = fade.original
        for (const material of fade.copies) material.dispose()
        fades.delete(mesh)
    }
    const visit = (node: Object3D): void => {
        if (!node.visible || excluded.has(node)) return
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
    const update = (camera: Vector3, target: Vector3 | undefined, dt: number,
        actors: readonly {readonly mesh: Object3D; readonly appearanceGroup: Object3D}[]): void => {
        if (target) {
            const length = direction.subVectors(camera, target).length()
            direction.normalize()
            if (probe(target.x, target.y, target.z, direction.x, direction.y, direction.z, length) < length) {
                for (const actor of actors) {
                    excluded.add(actor.mesh)
                    excluded.add(actor.appearanceGroup)
                }
                reverse.far = length
                reverse.set(target, direction)
                ray.far = length
                ray.set(camera, direction.negate())
                visit(scene)
                excluded.clear()
                hits.length = 0
            }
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
