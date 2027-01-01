import {
    BufferGeometry, BufferAttribute, Mesh, MeshBasicMaterial,
    AdditiveBlending, DoubleSide, type Scene, Vector3, type Object3D,
} from 'three'
import type {AttackEffectKind} from '../../../character/weapon/attack_effect.ts'

/** 轨迹采样点数（环形缓冲容量） */
const TRAIL_POINTS = 16
const SUBSTEPS = 3
const STRIP_POINTS = (TRAIL_POINTS - 1) * SUBSTEPS + 1

/** 默认刀光参数（未传样式时保持既有暖金表现） */
const DEFAULT_HALF_WIDTH = 0.035
const DEFAULT_LIFETIME = 0.18
const DEFAULT_COLOR = 0xffd070
const DEFAULT_MAX_OPACITY = 0.5

/** 触发显示所需最少采样点数 */
const TRAIL_MIN_POINTS = 2

// Catmull-Rom 保留实测刀尖位置，额外顶点仅用于细分高速挥击的圆弧。
const curve = (v: number[], i: number, u: number): number => {
    const a = v[Math.max(0, i - 1)]
    const b = v[i]
    const c = v[i + 1]
    const d = v[Math.min(v.length - 1, i + 2)]
    return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)))
}

/** 单条轨迹的视觉样式（由武器/招式实例配置推导） */
export interface TrailStyle {
    readonly thrust?: number
    readonly kind?: AttackEffectKind
    readonly color?: number
    readonly width?: number
    readonly lifetime?: number
    readonly opacity?: number
}

/** 多槽位轨迹采样输入 */
export interface TrailSlotSample {
    /** 槽位或末梢关节唯一键（如 `main`、`offhand`、`joint:wingLClaw`） */
    readonly key: string
    /** 当前挂点对象（引用变化时自动清空旧缓冲，防止跨武器连线） */
    readonly tip: Object3D | null | undefined
    /** 本帧是否处于产生轨迹的激活窗口 */
    readonly active: boolean
    /** 视觉样式 */
    readonly style?: TrailStyle
}

export interface WeaponTrail {
    readonly shiftOrigin: (dx: number, dz: number) => void
    /** 兼容旧双持接口：内部转发到多槽位管理 */
    update: (dt: number, tip?: Object3D | null, offhandTip?: Object3D | null, style?: TrailStyle) => void
    /** 多槽位更新：支持任意数量的武器/肢体/双爪同时或交替产生轨迹 */
    updateSlots: (dt: number, slots: readonly TrailSlotSample[]) => void
    /** 立即清空并隐藏全部轨迹（切换角色/动作/隐藏时调用，杜绝原地残影） */
    clear: () => void
    /**
     * 设置不透明度全局缩放系数（1 = 正常）。供外部场景（如展示页聚焦变暗）同步压暗：
     * 材质 opacity 每帧由 update 覆写，直接改材质会被冲掉，必须经此系数下发。
     */
    setOpacityScale: (scale: number) => void
    /** 从场景移除并释放资源 */
    dispose: () => void
}

interface SingleTrail {
    readonly update: (dt: number, tip: Object3D | null | undefined, active: boolean, style?: TrailStyle) => boolean
    readonly clear: () => void
    readonly shiftOrigin: (dx: number, dz: number) => void
    readonly setOpacityScale: (scale: number) => void
    readonly dispose: () => void
}

const createSingleTrail = (scene: Scene, initialOpacityScale: number): SingleTrail => {
    const positions = new Float32Array(STRIP_POINTS * 2 * 3)
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(positions, 3))

    const indices: number[] = []
    for (let i = 0; i < STRIP_POINTS - 1; i++) {
        const a = i * 2
        indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
    geometry.setIndex(indices)

    const material = new MeshBasicMaterial({
        color: DEFAULT_COLOR,
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
    })
    const mesh = new Mesh(geometry, material)
    mesh.frustumCulled = false
    mesh.visible = false
    mesh.userData.debugKind = 'vfx'
    scene.add(mesh)

    const tipWorld = new Vector3()
    const axis = new Vector3()
    const direction = new Vector3()
    const axes = Array.from({length: TRAIL_POINTS}, () => new Vector3())

    let opacityScale = initialOpacityScale
    let thrust = 0
    let thrustScale = 1
    let currentColor = DEFAULT_COLOR
    let currentWidth = DEFAULT_HALF_WIDTH * 2
    let currentLifetime = DEFAULT_LIFETIME
    let currentMaxOpacity = DEFAULT_MAX_OPACITY
    let currentKind: AttackEffectKind = 'blade'
    let lastTip: Object3D | undefined
    let drawing = false

    /* 环形缓冲：oldest → newest */
    const xs: number[] = []
    const ys: number[] = []
    const zs: number[] = []
    const ages: number[] = []

    const resetBuffer = (): void => {
        xs.length = 0
        ys.length = 0
        zs.length = 0
        ages.length = 0
        drawing = false
        mesh.visible = false
        material.opacity = 0
    }

    const applyStyle = (style?: TrailStyle): void => {
        if (!style) {
            thrust = 0
            return
        }
        thrust = style.thrust ?? 0
        if (style.kind !== undefined) currentKind = style.kind
        if (style.color !== undefined && style.color !== currentColor) {
            currentColor = style.color
            material.color.setHex(currentColor)
        }
        if (style.width !== undefined) currentWidth = style.width
        if (style.lifetime !== undefined) currentLifetime = Math.max(0.04, style.lifetime)
        if (style.opacity !== undefined) currentMaxOpacity = style.opacity
    }

    const update = (dt: number, tip: Object3D | null | undefined, active: boolean, style?: TrailStyle): boolean => {
        if (style || active) applyStyle(style)
        const shouldDraw = active && !!tip && currentKind !== 'none'
        // 挂点对象变更（换武器 / 切体形 / 重新挂载）立即清缓冲，避免把旧武器末点连到新武器或留在原地。
        if (tip && lastTip !== undefined && tip !== lastTip) resetBuffer()
        if (tip) lastTip = tip
        // 新的一击不应连接上一击尚未消隐的末点。
        if (shouldDraw && !drawing) resetBuffer()
        drawing = shouldDraw

        for (let i = 0; i < ages.length; i++) ages[i] += dt

        if (shouldDraw && tip) {
            tip.getWorldPosition(tipWorld)
            if (thrust > 0) thrustScale = tip.getWorldScale(direction).y
            const next = axes.pop()!
            next.setFromMatrixColumn(tip.matrixWorld, 1)
            if (next.lengthSq() > 1e-8) next.normalize()
            else next.set(0, 1, 0)
            axes.unshift(next)
            xs.push(tipWorld.x)
            ys.push(tipWorld.y)
            zs.push(tipWorld.z)
            ages.push(0)
            if (xs.length > TRAIL_POINTS) {
                xs.shift(); ys.shift(); zs.shift(); ages.shift()
            }
        }

        while (xs.length > 0 && ages[0] > currentLifetime) {
            xs.shift(); ys.shift(); zs.shift(); ages.shift()
        }

        const n = xs.length
        mesh.visible = n >= TRAIL_MIN_POINTS
        if (!mesh.visible) {
            material.opacity = 0
            return shouldDraw || n > 0
        }

        material.opacity = opacityScale * (shouldDraw
            ? currentMaxOpacity
            : currentMaxOpacity * Math.max(0, 1 - ages[n - 1] / currentLifetime))

        if (thrust > 0) {
            // 前刺时剑尖沿刃轴运动，普通扫掠带在侧面会退化为一条线。
            // 复用同一缓冲，沿当前剑身绘制两端收尖的亮刃，停止采样后保留最后一帧淡出。
            const forward = axes[0]
            const length = thrust * thrustScale
            direction.set(0, 1, 0)
            if (Math.abs(forward.y) > 0.95) direction.set(1, 0, 0)
            direction.addScaledVector(forward, -direction.dot(forward)).normalize()
            for (let i = 0; i <= 8; i++) {
                const t = i / 8
                axis.copy(forward).multiplyScalar(-length * t)
                const radius = 0.056 * thrustScale * Math.sin(Math.PI * t) ** 0.6
                for (let side = 0; side < 2; side++) {
                    const k = 6 * i + side * 3
                    const offset = side ? radius : -radius
                    positions[k] = xs[n - 1] + axis.x + offset * direction.x
                    positions[k + 1] = ys[n - 1] + axis.y + offset * direction.y
                    positions[k + 2] = zs[n - 1] + axis.z + offset * direction.z
                }
            }
            geometry.setDrawRange(0, 48)
            geometry.attributes.position.needsUpdate = true
            return true
        }
        const isCast = currentKind === 'cast'
        const isBlunt = currentKind === 'blunt'
        const isShock = currentKind === 'shock'
        const count = (n - 1) * SUBSTEPS + 1
        geometry.setDrawRange(0, (count - 1) * 6)
        for (let i = 0; i < count; i++) {
            const j = Math.min(Math.floor(i / SUBSTEPS), n - 2)
            const u = i / SUBSTEPS - j
            const px = curve(xs, j, u)
            const py = curve(ys, j, u)
            const pz = curve(zs, j, u)
            const age = ages[j] + u * (ages[j + 1] - ages[j])
            const lifeRatio = Math.max(0, 1 - age / currentLifetime)
            // 钝器/气浪带更宽且收尾平缓，利器锋利收尖，施法维持细微光点丝带。
            const taper = isBlunt || isShock ? Math.sqrt(lifeRatio) : lifeRatio
            const width = currentWidth * (isCast ? 0.65 * taper : taper)

            axis.lerpVectors(axes[n - j - 1], axes[n - j - 2], u)
            if (axis.lengthSq() > 1e-8) axis.setLength(width)
            else axis.set(0, width, 0)

            direction.set(xs[j + 1] - xs[j], ys[j + 1] - ys[j], zs[j + 1] - zs[j])
            if (direction.lengthSq() > 1e-10) {
                direction.normalize()
                const alignment = width > 1e-6 ? Math.abs(axis.dot(direction)) / width : 0
                // 直刺 / 气浪 / 施法方向与轴近平行时转为垂直于运动方向的展开带。
                if (alignment > 0.88 || isBlunt || isShock) {
                    if (Math.abs(direction.y) > 0.95) direction.set(1, 0, 0)
                    else direction.set(-direction.z, 0, direction.x).normalize()
                    const side = direction.setLength(isBlunt || isShock ? width : width * 0.6)
                    axis.lerp(side, isBlunt || isShock ? 0.65 : (alignment - 0.88) / 0.12)
                }
            }
            const base = i * 6
            if (isBlunt || isShock || isCast) {
                // 钝器/冲击/施法居中展开，形成对称风压弧带或光丝。
                const half = 0.5
                positions[base] = px + axis.x * half
                positions[base + 1] = py + axis.y * half
                positions[base + 2] = pz + axis.z * half
                positions[base + 3] = px - axis.x * half
                positions[base + 4] = py - axis.y * half
                positions[base + 5] = pz - axis.z * half
            } else {
                // 利器刀光外沿严格贴刀尖。
                positions[base] = px
                positions[base + 1] = py
                positions[base + 2] = pz
                positions[base + 3] = px - axis.x
                positions[base + 4] = py - axis.y
                positions[base + 5] = pz - axis.z
            }
        }
        geometry.attributes.position.needsUpdate = true
        return true
    }

    const dispose = (): void => {
        scene.remove(mesh)
        geometry.dispose()
        material.dispose()
    }

    const shiftOrigin = (dx: number, dz: number): void => {
        for (let i = 0; i < xs.length; i++) {
            xs[i] += dx
            zs[i] += dz
        }
        if (xs.length > 0) geometry.translate(dx, 0, dz)
    }

    const setOpacityScale = (scale: number): void => { opacityScale = scale }

    return {update, clear: resetBuffer, shiftOrigin, setOpacityScale, dispose}
}

/**
 * 多槽位刀光/轨迹拖尾系统：
 * - 支持任意数量的主手、副手、双爪、翼刃、尾扫独立轨迹；
 * - 换武器或 `clear()` 时立即重置，防止跨武器连线或原地残影；
 * - 支持利器刀光（`blade`）、钝器风压（`blunt`）、气浪（`shock`）、施法光丝（`cast`）。
 */
export const createWeaponTrail = (scene: Scene): WeaponTrail => {
    const trails = new Map<string, SingleTrail>()
    let opacityScale = 1
    // 预建主手槽位，避免首帧挥刀分配并保持 scene.children 顺序稳定。
    trails.set('main', createSingleTrail(scene, opacityScale))
    const touched = new Set<string>()
    const legacySlots: TrailSlotSample[] = [
        {key: 'main', tip: null, active: false},
        {key: 'offhand', tip: null, active: false},
    ]

    const getOrCreate = (key: string): SingleTrail => {
        let trail = trails.get(key)
        if (!trail) {
            trail = createSingleTrail(scene, opacityScale)
            trails.set(key, trail)
        }
        return trail
    }

    const updateSlots = (dt: number, slots: readonly TrailSlotSample[]): void => {
        touched.clear()
        for (const sample of slots) {
            touched.add(sample.key)
            if (sample.active && sample.tip && sample.style?.kind !== 'none') {
                getOrCreate(sample.key).update(dt, sample.tip, true, sample.style)
            } else {
                trails.get(sample.key)?.update(dt, sample.tip, false, sample.style)
            }
        }
        for (const [key, trail] of trails) {
            if (!touched.has(key)) trail.update(dt, null, false)
        }
    }

    const update = (dt: number, tip?: Object3D | null, offhandTip?: Object3D | null, style?: TrailStyle): void => {
        legacySlots[0] = {key: 'main', tip, active: !!tip, style}
        legacySlots[1] = {key: 'offhand', tip: offhandTip, active: !!offhandTip, style}
        updateSlots(dt, legacySlots)
    }

    const clear = (): void => {
        for (const trail of trails.values()) trail.clear()
    }

    const setOpacityScale = (scale: number): void => {
        opacityScale = scale
        for (const trail of trails.values()) trail.setOpacityScale(scale)
    }

    const shiftOrigin = (dx: number, dz: number): void => {
        for (const trail of trails.values()) trail.shiftOrigin(dx, dz)
    }

    const dispose = (): void => {
        for (const trail of trails.values()) trail.dispose()
        trails.clear()
    }

    return {update, updateSlots, clear, setOpacityScale, shiftOrigin, dispose}
}
