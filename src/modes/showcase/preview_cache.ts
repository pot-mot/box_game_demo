import {BufferAttribute, type Color, type Material, type Mesh, type Object3D, Quaternion, type Scene, Vector3} from 'three'

import {SHOWCASE_DEBUG_KINDS, defaultShowcaseDebugState, type ShowcaseDebugKind} from './actor_debug.ts'
import type {PreviewDebug} from './preview_timeline.ts'

type Surface = Material & {color?: Color; emissive?: Color; emissiveIntensity?: number}
const defaults = defaultShowcaseDebugState()
const allBoxes = {...defaults, attack: true, hurt: true, collision: true}

type Pose = {parent: Object3D; values: Float32Array; material?: Mesh['material']}

const sameColor = (c: Color | undefined, v: Float32Array, offset: number) => !c ||
    Math.fround(c.r) === v[offset] && Math.fround(c.g) === v[offset + 1] && Math.fround(c.b) === v[offset + 2]
const position = new Vector3()
const rotation = new Quaternion()

/** 只录制渲染数据。保留骨架与蒙皮绑定，重放不推进物理，也不复制 Three 场景。 */
export const createFrameCache = (scene: Scene) => {
    let tick = -1
    let bytes = 0
    const poses = new Map<Object3D, {frames: Pose[]; kind?: ShowcaseDebugKind}>()
    const surfaces = new Map<Surface, Float32Array[]>()
    const ranges = new Map<Mesh['geometry'], number[]>()
    const attributes = new Map<BufferAttribute, {version: number; changed: boolean; interpolate: boolean; frames: BufferAttribute['array'][]}>()
    const detached = new Set<Object3D>()
    const captureMaterial = (m: Surface) => {
        let frames = surfaces.get(m)
        if (!frames) surfaces.set(m, frames = [])
        if (frames[tick]) return
        const prev = frames[tick - 1]
        const c = m.color, e = m.emissive
        if (prev && prev[0] === Math.fround(m.opacity) && sameColor(c, prev, 1)
            && sameColor(e, prev, 4) && prev[7] === (m.emissiveIntensity ?? 0)) {
            frames[tick] = prev
            return
        }
        const values = frames[tick] = new Float32Array(8)
        values[0] = m.opacity
        c?.toArray(values, 1)
        e?.toArray(values, 4)
        values[7] = m.emissiveIntensity ?? 0
        bytes += values.byteLength
    }
    const captureNode = (node: Object3D) => {
        if (node === scene) return
        let entry = poses.get(node)
        if (!entry) {
            entry = {frames: [], kind: SHOWCASE_DEBUG_KINDS.find(kind => kind === node.userData.debugKind)}
            poses.set(node, entry)
        }
        const {frames} = entry
        const mesh = node as Mesh
        const prev = frames[tick - 1]
        const v = prev?.values
        const p = node.position, q = node.quaternion, s = node.scale
        if (v && prev.parent === node.parent && prev.material === mesh.material && node.matrixAutoUpdate
            && v[0] === Math.fround(p.x) && v[1] === Math.fround(p.y) && v[2] === Math.fround(p.z) && v[3] === Math.fround(q.x) && v[4] === Math.fround(q.y)
            && v[5] === Math.fround(q.z) && v[6] === Math.fround(q.w) && v[7] === Math.fround(s.x) && v[8] === Math.fround(s.y) && v[9] === Math.fround(s.z)) {
            frames[tick] = prev
        } else {
            const values = new Float32Array(node.matrixAutoUpdate ? 10 : 16)
            if (node.matrixAutoUpdate) {
                p.toArray(values)
                q.toArray(values, 3)
                s.toArray(values, 7)
            } else node.matrix.toArray(values)
            frames[tick] = {parent: node.parent!, values, material: mesh.material}
            bytes += values.byteLength
        }
        if (Array.isArray(mesh.material)) mesh.material.forEach(captureMaterial)
        else if (mesh.material) captureMaterial(mesh.material)
        const g = mesh.geometry
        if (!g) return
        let range = ranges.get(g)
        if (!range) ranges.set(g, range = [])
        if (range.length > tick * 2) return
        range[tick * 2] = g.drawRange.start
        range[tick * 2 + 1] = g.drawRange.count
        for (const key in g.attributes) {
            const a = g.attributes[key]
            if (!(a instanceof BufferAttribute)) continue
            let state = attributes.get(a)
            // 支撑点可能在相邻物理步增减或换肢，半帧沿用前一物理步的有效样本。
            if (!state) attributes.set(a, state = {
                version: -1, changed: false, interpolate: entry.kind !== 'ground_normals', frames: [],
            })
            if (state.version !== a.version) {
                if (state.version >= 0) state.changed = true
                const data = a.array.slice()
                bytes += data.byteLength
                state.frames[tick] = data
                state.version = a.version
            } else state.frames[tick] = state.frames.at(-1)!
        }
    }
    const record = () => {
        tick++
        scene.traverseVisible(captureNode)
    }
    const seal = () => {
        for (const node of poses.keys()) if (!node.parent) detached.add(node)
        // 静态属性始终留在原网格上，回放不写入共享几何。
        for (const [a, state] of attributes) {
            if (state.changed || state.version !== a.version) continue
            bytes -= a.array.byteLength
            attributes.delete(a)
        }
    }
    const apply = (index: number, half: boolean, debug: PreviewDebug) => {
        const display = typeof debug === 'boolean' ? (debug ? allBoxes : defaults) : debug
        for (const [node, {frames, kind}] of poses) {
            const frame = frames[index]
            node.visible = !!frame && (kind === undefined || display[kind])
            if (!node.visible) continue
            if (node.parent !== frame.parent) frame.parent.add(node)
            if (frame.material) (node as Mesh).material = frame.material
            const v = frame.values
            const next = half ? frames[index + 1] : undefined
            if (v.length === 16) {
                node.matrix.fromArray(v)
                node.matrixWorldNeedsUpdate = true
            } else {
                node.position.fromArray(v)
                node.quaternion.fromArray(v, 3)
                node.scale.fromArray(v, 7)
                if (next && next !== frame && next.parent === frame.parent) {
                    node.position.lerp(position.fromArray(next.values), 0.5)
                    node.quaternion.slerp(rotation.fromArray(next.values, 3), 0.5)
                    node.scale.lerp(position.fromArray(next.values, 7), 0.5)
                }
            }
        }
        for (const [m, frames] of surfaces) {
            const v = frames[index]
            if (!v) continue
            m.opacity = v[0]
            m.color?.fromArray(v, 1)
            m.emissive?.fromArray(v, 4)
            if (m.emissiveIntensity !== undefined) m.emissiveIntensity = v[7]
        }
        for (const [g, range] of ranges) {
            if (range[index * 2] !== undefined) g.setDrawRange(range[index * 2], range[index * 2 + 1])
        }
        for (const [a, state] of attributes) {
            const v = state.frames[index]
            if (!v) continue
            const next = half && state.interpolate && a.array instanceof Float32Array ? state.frames[index + 1] : undefined
            if (next && next !== v && next.length === v.length) {
                for (let i = 0; i < v.length; i++) a.array[i] = (v[i] + next[i]) * 0.5
            } else a.array.set(v)
            a.needsUpdate = true
        }
    }
    const clear = () => {
        for (const node of detached) node.removeFromParent()
        detached.clear()
        poses.clear()
        surfaces.clear()
        ranges.clear()
        attributes.clear()
    }
    return {record, seal, apply, clear, get bytes() { return bytes }}
}
