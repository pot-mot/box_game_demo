import {
    AdditiveBlending, DoubleSide, Mesh, MeshBasicMaterial,
    OctahedronGeometry, Quaternion, RingGeometry, TetrahedronGeometry, Vector3, type Object3D, type Scene,
} from 'three'
import type {ResolvedAttackEffect} from '../../../character/weapon/attack_effect.ts'

/** 共享低多面体几何体（模块级单例，零重复分配） */
const CORE_GEO = new OctahedronGeometry(0.11, 0)
const RING_GEO = new RingGeometry(0.75, 1, 8)
const SHARD_GEO = new TetrahedronGeometry(0.045, 0)
/** 将 RingGeometry 默认法线 (+Z) 旋转至水平朝上 (+Y) */
const FLAT_RING_QUAT = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2)

const SHARD_COUNT = 6
const MAX_BURSTS = 4

interface BurstSlot {
    readonly ring: Mesh
    readonly ringMat: MeshBasicMaterial
    readonly shards: readonly {mesh: Mesh; mat: MeshBasicMaterial; vx: number; vy: number; vz: number}[]
    age: number
    life: number
    maxScale: number
    active: boolean
}

export interface AttackVfx {
    /** 每帧更新施法/吐息蓄力球与纹章环（未激活时自动隐藏） */
    readonly updateCharge: (dt: number, anchor: Object3D | null | undefined, active: boolean, progress: number, effect: ResolvedAttackEffect) => void
    /** 触发一次短促冲击环/爆发脉冲（可选附带低多面体碎屑与自定义环面姿态，默认水平贴地） */
    readonly emitContact: (pos: Vector3, effect: ResolvedAttackEffect, scale: number) => void
    readonly emitBurst: (pos: Vector3, effect: ResolvedAttackEffect, withShards?: boolean, scale?: number, ringQuat?: Quaternion) => void
    /** 每帧推进全部活跃爆发效果 */
    readonly updateBursts: (dt: number) => void
    /** 立即清空全部视觉对象 */
    readonly clear: () => void
    /** 浮动原点平移 */
    readonly shiftOrigin: (dx: number, dz: number) => void
    /** 全局透明度缩放（如展示模式聚焦压暗） */
    readonly setOpacityScale: (scale: number) => void
    /** 释放全部材质并从场景移除 */
    readonly dispose: () => void
}

/** 轻量风格化攻击特效：施法/吐息蓄力核心 + 冲击环 + 砸地碎屑 */
export const createAttackVfx = (scene: Scene): AttackVfx => {
    let opacityScale = 1
    const worldPos = new Vector3()

    const coreMat = new MeshBasicMaterial({
        color: 0x7ce8ff,
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
    })
    const core = new Mesh(CORE_GEO, coreMat)
    core.visible = false
    core.userData.debugKind = 'vfx'
    scene.add(core)

    const haloMat = new MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
    })
    const halo = new Mesh(RING_GEO, haloMat)
    halo.visible = false
    halo.userData.debugKind = 'vfx'
    scene.add(halo)

    let chargeSpin = 0
    let wasFullCharge = false
    let fullPulseTime = 0

    const bursts: BurstSlot[] = []
    for (let i = 0; i < MAX_BURSTS; i++) {
        const ringMat = new MeshBasicMaterial({
            color: 0xdce8f5,
            transparent: true,
            opacity: 0,
            blending: AdditiveBlending,
            depthWrite: false,
            side: DoubleSide,
        })
        const ring = new Mesh(RING_GEO, ringMat)
        ring.rotation.x = -Math.PI / 2
        ring.visible = false
        ring.userData.debugKind = 'vfx'
        scene.add(ring)

        const shards = Array.from({length: SHARD_COUNT}, () => {
            const mat = new MeshBasicMaterial({
                color: 0x9bb4cc,
                transparent: true,
                opacity: 0,
                depthWrite: false,
            })
            const mesh = new Mesh(SHARD_GEO, mat)
            mesh.visible = false
            mesh.userData.debugKind = 'vfx'
            scene.add(mesh)
            return {mesh, mat, vx: 0, vy: 0, vz: 0}
        })

        bursts.push({ring, ringMat, shards, age: 0, life: 0.28, maxScale: 1, active: false})
    }

    const updateCharge = (
        dt: number,
        anchor: Object3D | null | undefined,
        active: boolean,
        progress: number,
        effect: ResolvedAttackEffect,
    ): void => {
        if (!active || !anchor || effect.kind === 'none') {
            core.visible = false
            halo.visible = false
            coreMat.opacity = 0
            haloMat.opacity = 0
            wasFullCharge = false
            fullPulseTime = 0
            return
        }
        const p = Math.max(0.15, Math.min(1, progress))
        const isFull = progress >= 0.999
        anchor.getWorldPosition(worldPos)

        // 刚达成满蓄力瞬间触发一次清晰的扩散光环，明确提示已蓄满。
        if (isFull && !wasFullCharge) {
            emitBurst(worldPos, effect, false, effect.kind === 'blunt' ? 1.15 : 0.95)
            fullPulseTime = 0
        }
        wasFullCharge = isFull
        if (isFull) fullPulseTime += dt

        const pulse = isFull ? 0.5 + 0.5 * Math.sin(fullPulseTime * Math.PI * 2 * 1.3) : 0
        chargeSpin += dt * (1.8 + p * 2.2 + (isFull ? 1.5 : 0))

        // 收敛的腰部水平蓄力效果：仅水平旋转，小尺寸克制高亮。
        core.visible = true
        core.position.copy(worldPos)
        core.rotation.set(0, chargeSpin, 0)
        const baseScale = effect.kind === 'breath' ? 0.4 : effect.kind === 'cast' ? 0.28 : 0.2
        const growScale = effect.kind === 'breath' ? 0.55 : effect.kind === 'cast' ? 0.36 : 0.24
        const s = baseScale + p * growScale + pulse * 0.1
        core.scale.setScalar(s)
        coreMat.color.setHex(isFull ? effect.accentColor : effect.color)
        coreMat.opacity = opacityScale * (isFull ? 0.38 + pulse * 0.22 : 0.18 + p * 0.22)

        halo.visible = true
        halo.position.copy(worldPos)
        halo.rotation.set(-Math.PI / 2, 0, chargeSpin * 0.8)
        halo.scale.setScalar(s * (isFull ? 0.55 + pulse * 0.08 : 0.48))
        haloMat.color.setHex(effect.color)
        haloMat.opacity = opacityScale * (isFull ? 0.32 + pulse * 0.2 : 0.16 + p * 0.18)
    }

    const emitBurst = (pos: Vector3, effect: ResolvedAttackEffect, withShards = false, scale = 1, ringQuat?: Quaternion, contact = false): void => {
        if (effect.kind === 'none') return
        const slot = bursts.find(b => !b.active) ?? bursts[0]
        slot.active = true
        slot.age = 0
        slot.life = contact ? 0.14 : effect.kind === 'shock' ? 0.18 : 0.3
        slot.maxScale = (effect.kind === 'blunt' ? 0.85 : effect.kind === 'breath' ? 0.7 : 0.5) * scale

        slot.ring.visible = !contact
        slot.ring.position.set(pos.x, pos.y + (withShards ? 0.04 : 0), pos.z)
        if (ringQuat) {
            // 武器网格（如盾牌）盾面在本地 X-Z 平面（法线 +Y），乘 FLAT_RING_QUAT 使 RingGeometry 与盾面共面。
            slot.ring.quaternion.copy(ringQuat).multiply(FLAT_RING_QUAT)
        } else {
            slot.ring.quaternion.copy(FLAT_RING_QUAT)
        }
        slot.ring.scale.setScalar(0.08)
        slot.ringMat.color.setHex(effect.color)
        slot.ringMat.opacity = opacityScale * effect.opacity

        for (let i = 0; i < SHARD_COUNT; i++) {
            const shard = slot.shards[i]
            if (!withShards) {
                shard.mesh.visible = false
                continue
            }
            const angle = (i / SHARD_COUNT) * Math.PI * 2 + (Math.random() - 0.5) * 0.4
            const speed = (1.1 + Math.random() * 1.0) * scale
            shard.mesh.visible = true
            shard.mesh.position.set(pos.x, pos.y + 0.06, pos.z)
            shard.mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0)
            shard.mesh.scale.setScalar(0.8 + Math.random() * 0.6)
            shard.vx = Math.cos(angle) * speed
            shard.vy = (1.6 + Math.random() * 1.2) * scale
            shard.vz = Math.sin(angle) * speed
            shard.mat.color.setHex(effect.accentColor)
            shard.mat.opacity = opacityScale * 0.75
        }
    }

    const updateBursts = (dt: number): void => {
        for (const slot of bursts) {
            if (!slot.active) continue
            slot.age += dt
            const t = slot.age / slot.life
            if (t >= 1) {
                slot.active = false
                slot.ring.visible = false
                for (const shard of slot.shards) shard.mesh.visible = false
                continue
            }
            const ease = 1 - (1 - t) * (1 - t)
            slot.ring.scale.setScalar(0.08 + ease * slot.maxScale)
            slot.ringMat.opacity = opacityScale * (1 - t) * 0.6
            for (const shard of slot.shards) {
                if (!shard.mesh.visible) continue
                shard.vy -= 7.5 * dt
                shard.mesh.position.x += shard.vx * dt
                shard.mesh.position.y += shard.vy * dt
                shard.mesh.position.z += shard.vz * dt
                shard.mesh.rotation.x += 5 * dt
                shard.mesh.rotation.y += 4 * dt
                shard.mat.opacity = opacityScale * (1 - t) * 0.75
            }
        }
    }

    const clear = (): void => {
        core.visible = false
        halo.visible = false
        coreMat.opacity = 0
        haloMat.opacity = 0
        wasFullCharge = false
        fullPulseTime = 0
        for (const slot of bursts) {
            slot.active = false
            slot.ring.visible = false
            for (const shard of slot.shards) shard.mesh.visible = false
        }
    }

    const shiftOrigin = (dx: number, dz: number): void => {
        if (core.visible) { core.position.x += dx; core.position.z += dz }
        if (halo.visible) { halo.position.x += dx; halo.position.z += dz }
        for (const slot of bursts) {
            if (!slot.active) continue
            slot.ring.position.x += dx
            slot.ring.position.z += dz
            for (const shard of slot.shards) {
                if (!shard.mesh.visible) continue
                shard.mesh.position.x += dx
                shard.mesh.position.z += dz
            }
        }
    }

    const setOpacityScale = (scale: number): void => {
        opacityScale = scale
    }

    const dispose = (): void => {
        scene.remove(core)
        scene.remove(halo)
        coreMat.dispose()
        haloMat.dispose()
        for (const slot of bursts) {
            scene.remove(slot.ring)
            slot.ringMat.dispose()
            for (const shard of slot.shards) {
                scene.remove(shard.mesh)
                shard.mat.dispose()
            }
        }
    }

    // 命中只在接触点散出短促碎屑，水平光环留给满蓄和盾击。
    const emitContact = (pos: Vector3, effect: ResolvedAttackEffect, scale: number): void =>
        emitBurst(pos, effect, true, scale, undefined, true)
    return {updateCharge, emitContact, emitBurst, updateBursts, clear, shiftOrigin, setOpacityScale, dispose}
}
