import {BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshBasicMaterial, Vector3, type Scene} from 'three'
import type {BreathKind} from '../../../character/weapon/ranged_weapon.ts'

import {FIRE_SLOPE} from '../../../character/weapon/breath_module.ts'

export interface ArcLink {
    readonly from: Vector3
    readonly to: Vector3
}

const forward = new Vector3(0, 0, 1)
const up = new Vector3(0, 1, 0)
const noise = (n: number) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
    return x - Math.floor(x)
}

// 共用一份动态网格，预览帧缓存直接记录顶点、颜色与绘制范围。
export const createBreathVisual = (scene: Scene) => {
    const geometry = new BufferGeometry()
    const positions = new BufferAttribute(new Float32Array(4096 * 3), 3)
    const colors = new BufferAttribute(new Float32Array(4096 * 4), 4)
    geometry.setAttribute('position', positions)
    geometry.setAttribute('color', colors)
    const material = new MeshBasicMaterial({vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false})
    material.forceSinglePass = true
    const mesh = new Mesh(geometry, material)
    mesh.name = 'wyvern-breath'
    mesh.visible = false
    mesh.frustumCulled = false
    mesh.renderOrder = 3
    mesh.userData.debugKind = 'vfx'
    scene.add(mesh)
    const side = new Vector3(), vertical = new Vector3(), axis = new Vector3()
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), end = new Vector3()
    const color = new Color()
    let count = 0
    const vertex = (point: Vector3, normal: Vector3, width: number, alpha: number) => {
        positions.setXYZ(count, point.x + normal.x * width, point.y + normal.y * width, point.z + normal.z * width)
        colors.setXYZW(count++, color.r, color.g, color.b, alpha)
    }
    const ribbon = (start: Vector3, stop: Vector3, basis: Vector3, r: number, s: number, opacity: number) => {
        vertex(start, basis, -r, opacity)
        vertex(start, basis, r, opacity)
        vertex(stop, basis, s, opacity)
        vertex(start, basis, -r, opacity)
        vertex(stop, basis, s, opacity)
        vertex(stop, basis, -s, opacity)
    }
    const stroke = (start: Vector3, stop: Vector3, r: number, s: number, tint: number, opacity: number) => {
        color.setHex(tint)
        ribbon(start, stop, side, r, s, opacity)
        ribbon(start, stop, vertical, r, s, opacity)
    }
    const forks = Array.from({length: 5}, () => new Vector3())
    const arc = (start: Vector3, stop: Vector3, seed: number, width: number, steps: number, main = false) => {
        const amplitude = Math.min(0.24, start.distanceTo(stop) * 0.07)
        a.copy(start)
        for (let i = 1; i <= steps; i++) {
            b.lerpVectors(start, stop, i / steps)
            if (i < steps) b.addScaledVector(side, (noise(seed + i) * 2 - 1) * amplitude)
                .addScaledVector(vertical, (noise(seed - i) * 2 - 1) * amplitude)
            if (main && i % 3 === 0 && i < steps) forks[i / 3 - 1].copy(b)
            stroke(a, b, width * 3, width * 3, 0x514bff, 0.24)
            stroke(a, b, width, width, 0x87dbff, 0.98)
            stroke(a, b, width * 0.44, width * 0.44, 0xffffff, 1)
            a.copy(b)
        }
    }
    const show = (kind: BreathKind, origin: Vector3, direction: Vector3, length: number, progress: number,
        links: readonly ArcLink[] = []) => {
        count = 0
        mesh.visible = length > 0
        side.crossVectors(direction, Math.abs(direction.y) < 0.98 ? up : forward).normalize()
        vertical.crossVectors(side, direction).normalize()
        end.copy(origin).addScaledVector(direction, length)
        const strength = 0.6 + 0.4 * Math.min(1, progress * 14, (1 - progress) * 12)
        if (kind === 'fireball') {
            // 多束锥形火舌：白热根部、橙红外焰、向锥边飞散的火星。
            stroke(origin, end, 0.075, length * FIRE_SLOPE * 0.78, 0xff5316, 0.26)
            for (let i = 0; i < 80; i++) {
                const t = (noise(i) + progress * (2.2 + noise(i + 8) * 1.5)) % 1
                const spin = i * 2.4 + progress * 5
                const slope = Math.sqrt(noise(i + 301)) * FIRE_SLOPE
                axis.copy(direction).addScaledVector(side, Math.sin(spin) * slope).addScaledVector(vertical, Math.cos(spin) * slope)
                const ember = i % 5 === 0
                const r = (ember ? 0.025 : 0.09 + t * 0.32) * strength
                const span = Math.min(1 - t, (ember ? 0.028 : 0.075 + noise(i + 170) * 0.095)) * length
                a.copy(origin).addScaledVector(axis, t * length)
                b.copy(a).addScaledVector(axis, span * 0.38)
                    .addScaledVector(side, Math.sin(spin * 3) * r * 0.48)
                c.copy(a).addScaledVector(axis, span).addScaledVector(vertical, span * t * 0.17)
                const tint = ember ? 0xfff599 : t > 0.5 ? 0xff4311 : 0xff8716
                const alpha = (1 - t * t) * 0.83
                stroke(a, b, 0, r, tint, alpha)
                stroke(b, c, r, 0, tint, alpha)
                if (!ember) {
                    const core = t < 0.32 ? 0xfff9a5 : 0xffbb25
                    stroke(a, b, 0, r * 0.56, core, 0.85 * (1 - t))
                    stroke(b, c, r * 0.56, 0, core, 0.85 * (1 - t))
                }
            }
            stroke(origin, c.lerpVectors(origin, end, 0.38), 0.1, 0.015, 0xfff9ce, 1)
        } else if (kind === 'lightning') {
            const seed = Math.floor(progress * 18) * 151
            arc(origin, end, seed, 0.049 * strength, 18, true)
            for (let i = 0; i < 5; i++) {
                const t = (i + 1) / 6
                const spread = Math.min(1.25, length * 0.21)
                axis.lerpVectors(origin, end, Math.min(1, t + 0.23))
                    .addScaledVector(side, (noise(seed + i) - 0.5) * spread * 2)
                    .addScaledVector(vertical, (i % 2 ? 1 : -1) * spread * 0.75)
                arc(forks[i], axis, seed + i * 23, 0.016, 5)
            }
            for (const link of links) arc(link.from, link.to, seed + 83 + count, 0.033, 9)
        } else {
            const r = (0.09 + 0.008 * Math.sin(progress * 73)) * strength
            stroke(origin, end, r * 3.4, r * 3, 0xff1247, 0.14)
            stroke(origin, end, r * 1.65, r * 1.35, 0xff135d, 0.68)
            stroke(origin, end, r, r * 0.82, 0xffb4da, 1)
            stroke(origin, end, r * 0.52, r * 0.48, 0xffffff, 1)
            for (let i = 0; i < 8; i++) {
                const t = (i / 8 + progress * 2.8) % 1
                a.lerpVectors(origin, end, t)
                b.lerpVectors(origin, end, Math.min(1, t + 0.035))
                stroke(a, b, r * 2.1, r, 0xff90b9, 0.47)
            }
        }
        geometry.setDrawRange(0, count)
        positions.needsUpdate = colors.needsUpdate = true
    }
    const hide = () => { mesh.visible = false }
    const dispose = () => {
        mesh.removeFromParent()
        geometry.dispose()
        material.dispose()
    }
    return {show, hide, dispose}
}
