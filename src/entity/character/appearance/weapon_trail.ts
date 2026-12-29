import {
    BufferGeometry, BufferAttribute, Mesh, MeshBasicMaterial,
    AdditiveBlending, DoubleSide, type Scene, Vector3, type Object3D,
} from 'three'

/** 轨迹采样点数（环形缓冲容量） */
const TRAIL_POINTS = 16
const SUBSTEPS = 3
const STRIP_POINTS = (TRAIL_POINTS - 1) * SUBSTEPS + 1

// Catmull-Rom 保留实测刀尖位置，额外顶点仅用于细分高速挥击的圆弧。
const curve = (v: number[], i: number, u: number): number => {
    const a = v[Math.max(0, i - 1)]
    const b = v[i]
    const c = v[i + 1]
    const d = v[Math.min(v.length - 1, i + 2)]
    return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)))
}

/** 轨迹半宽（m，随点龄线性收窄至 0） */
const TRAIL_HALF_WIDTH = 0.035

/** 单个采样点的存活时间（秒），超龄点从尾部剔除 */
const TRAIL_LIFETIME = 0.18

/** 轨迹颜色（暖金色，加法混合） */
const TRAIL_COLOR = 0xffd070

/** 激活时的最大不透明度 */
const TRAIL_MAX_OPACITY = 0.5

/** 触发显示所需最少采样点数 */
const TRAIL_MIN_POINTS = 2

export interface WeaponTrail {
    readonly shiftOrigin: (dx: number, dz: number) => void
    /** 每帧调用：传入正在挥击的刀尖，未传入的手按点龄消隐 */
    update: (dt: number, tip?: Object3D | null, offhandTip?: Object3D | null) => void
    /**
     * 设置不透明度全局缩放系数（1 = 正常）。供外部场景（如展示页聚焦变暗）同步压暗：
     * 材质 opacity 每帧由 update 覆写，直接改材质会被冲掉，必须经此系数下发。
     */
    setOpacityScale: (scale: number) => void
    /** 从场景移除并释放资源 */
    dispose: () => void
}

/**
 * 刀光拖尾：刀尖世界坐标的时序环形缓冲 → 沿刃展开的三角带 ribbon。
 * 宽度按点龄收窄（新粗旧细），加法混合半透明，未激活时随最旧点消隐。
 */
export const createWeaponTrail = (scene: Scene): WeaponTrail => {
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
        color: TRAIL_COLOR,
        transparent: true,
        opacity: 0,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
    })
    const mesh = new Mesh(geometry, material)
    mesh.frustumCulled = false
    mesh.visible = false
    scene.add(mesh)

    /* 不透明度全局缩放系数（默认 1，行为与生产一致；由 setOpacityScale 下发） */
    // 副手可能晚于主手出招，首次挥动才分配独立的几何缓冲。
    let offhand: WeaponTrail | undefined
    const tipWorld = new Vector3()
    const axis = new Vector3()
    const direction = new Vector3()
    const axes = Array.from({length: TRAIL_POINTS}, () => new Vector3())
    let drawing = false
    let opacityScale = 1
    const setOpacityScale = (scale: number): void => {
        opacityScale = scale
        offhand?.setOpacityScale(scale)
    }

    /* 环形缓冲：oldest → newest */
    const xs: number[] = []
    const ys: number[] = []
    const zs: number[] = []
    const ages: number[] = []

    const update = (dt: number, tip?: Object3D | null, offhandTip?: Object3D | null): void => {
        if (offhandTip) {
            if (!offhand) {
                offhand = createWeaponTrail(scene)
                offhand.setOpacityScale(opacityScale)
            }
        }
        offhand?.update(dt, offhandTip)
        const active = !!tip
        // 新的一刀不应连接上一刀尚未消隐的末点。
        if (active && !drawing) xs.length = ys.length = zs.length = ages.length = 0
        drawing = active
        for (let i = 0; i < ages.length; i++) ages[i] += dt

        if (active) {
            tip.getWorldPosition(tipWorld)
            // 武器网格沿局部 Y 轴建模，竖劈时也保持刃面宽度。
            const next = axes.pop()!
            next.setFromMatrixColumn(tip.matrixWorld, 1).normalize()
            axes.unshift(next)
            xs.push(tipWorld.x)
            ys.push(tipWorld.y)
            zs.push(tipWorld.z)
            ages.push(0)
            if (xs.length > TRAIL_POINTS) {
                xs.shift(); ys.shift(); zs.shift(); ages.shift()
            }
        }

        /* 剔除超龄尾部（含非激活态下的自然消隐） */
        while (xs.length > 0 && ages[0] > TRAIL_LIFETIME) {
            xs.shift(); ys.shift(); zs.shift(); ages.shift()
        }

        const n = xs.length
        mesh.visible = n >= TRAIL_MIN_POINTS
        if (!mesh.visible) {
            material.opacity = 0
            return
        }

        /* 不透明度：激活时全量，非激活时随最新点年龄衰减（整体淡出）；整体乘缩放系数 */
        material.opacity = opacityScale * (active
            ? TRAIL_MAX_OPACITY
            : TRAIL_MAX_OPACITY * Math.max(0, 1 - ages[n - 1] / TRAIL_LIFETIME))

        const count = (n - 1) * SUBSTEPS + 1
        geometry.setDrawRange(0, (count - 1) * 6)
        for (let i = 0; i < count; i++) {
            const j = Math.min(Math.floor(i / SUBSTEPS), n - 2)
            const u = i / SUBSTEPS - j
            const px = curve(xs, j, u)
            const py = curve(ys, j, u)
            const pz = curve(zs, j, u)
            const age = ages[j] + u * (ages[j + 1] - ages[j])
            const width = TRAIL_HALF_WIDTH * 2 * Math.max(0, 1 - age / TRAIL_LIFETIME)
            // 轴向缓冲最新在前，刀尖队列最新在后。外沿严格贴刀尖。
            axis.lerpVectors(axes[n - j - 1], axes[n - j - 2], u).setLength(width)
            // 直刺时刃轴几乎平行于轨迹，逐渐转为垂直于刺入方向的窄带。
            direction.set(xs[j + 1] - xs[j], ys[j + 1] - ys[j], zs[j + 1] - zs[j]).normalize()
            const alignment = Math.abs(axis.dot(direction))
            if (alignment > width * 0.88) {
                if (Math.abs(direction.y) > 0.95) direction.set(1, 0, 0)
                else direction.set(-direction.z, 0, direction.x)
                axis.lerp(direction.setLength(width * 0.6), (alignment / width - 0.88) / 0.12)
            }
            const base = i * 6
            positions[base] = px
            positions[base + 1] = py
            positions[base + 2] = pz
            positions[base + 3] = px - axis.x
            positions[base + 4] = py - axis.y
            positions[base + 5] = pz - axis.z
        }
        geometry.attributes.position.needsUpdate = true
    }

    const dispose = (): void => {
        offhand?.dispose()
        scene.remove(mesh)
        geometry.dispose()
        material.dispose()
    }

    const shiftOrigin = (dx: number, dz: number): void => {
        offhand?.shiftOrigin(dx, dz)
        for (let i = 0; i < xs.length; i++) {
            xs[i] += dx
            zs[i] += dz
        }
        if (xs.length > 0) geometry.translate(dx, 0, dz)
    }
    return {update, setOpacityScale, dispose, shiftOrigin}
}
