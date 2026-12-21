import {
    BoxGeometry,
    BufferGeometry,
    Float32BufferAttribute,
    Group,
    Line,
    LineBasicMaterial,
    Mesh,
    MeshBasicMaterial,
    type Scene,
} from 'three'
import type {VerifiedPathCategory, VerifiedPathSpec} from '../../entity/building_generator/types/index.ts'

/** 与 theme.css `--dc-path-*` 严格一致的 3D 连通路径颜色编码 */
const CATEGORY_COLORS: Record<VerifiedPathCategory, number> = {
    main: 0x22d3ee,
    parkour: 0xfacc15,
    key_lock: 0xf97316,
    shortcut: 0xe879f9,
}

/** 路径中心抬升高度（米），避免折线与地面/斜面块产生深度冲突 */
const PATH_Y_OFFSET = 0.45
const MARKER_SIZE = 0.45

export interface VerifiedPathOverlay {
    readonly setPaths: (paths: readonly VerifiedPathSpec[]) => void
    readonly setVisible: (visible: boolean) => void
    readonly isVisible: () => boolean
    readonly getLineCount: () => number
    readonly dispose: () => void
}

/**
 * 真实 3D 体素连通路径调试叠加层：
 * 将经过双轨寻路实测通过的三维通行折线（主步行 / 屋顶跑酷 / 锁钥 / 捷径）以彩色穿透折线与节点标点渲染到场景中，
 * 供「箱庭游玩」第三人称全局浏览时直观核查通路连通性。
 */
export const createVerifiedPathOverlay = (scene: Scene): VerifiedPathOverlay => {
    const root = new Group()
    root.name = 'diorama_verified_paths'
    root.visible = false
    scene.add(root)

    const lineMaterials: Record<VerifiedPathCategory, LineBasicMaterial> = {
        main: new LineBasicMaterial({color: CATEGORY_COLORS.main, depthTest: false, transparent: true, opacity: 0.92}),
        parkour: new LineBasicMaterial({color: CATEGORY_COLORS.parkour, depthTest: false, transparent: true, opacity: 0.92}),
        key_lock: new LineBasicMaterial({color: CATEGORY_COLORS.key_lock, depthTest: false, transparent: true, opacity: 0.95}),
        shortcut: new LineBasicMaterial({color: CATEGORY_COLORS.shortcut, depthTest: false, transparent: true, opacity: 0.95}),
    }
    const markerGeo = new BoxGeometry(MARKER_SIZE, MARKER_SIZE, MARKER_SIZE)
    const markerMaterials: Record<VerifiedPathCategory, MeshBasicMaterial> = {
        main: new MeshBasicMaterial({color: CATEGORY_COLORS.main, depthTest: false, transparent: true, opacity: 0.85}),
        parkour: new MeshBasicMaterial({color: CATEGORY_COLORS.parkour, depthTest: false, transparent: true, opacity: 0.85}),
        key_lock: new MeshBasicMaterial({color: CATEGORY_COLORS.key_lock, depthTest: false, transparent: true, opacity: 0.9}),
        shortcut: new MeshBasicMaterial({color: CATEGORY_COLORS.shortcut, depthTest: false, transparent: true, opacity: 0.9}),
    }

    const ownedGeometries: BufferGeometry[] = []
    let lineCount = 0

    const clearEntries = (): void => {
        while (root.children.length > 0) root.remove(root.children[0])
        for (const geo of ownedGeometries) geo.dispose()
        ownedGeometries.length = 0
        lineCount = 0
    }

    const setPaths = (paths: readonly VerifiedPathSpec[]): void => {
        clearEntries()
        const seenMarkers = new Set<string>()
        for (const path of paths) {
            if (path.points.length < 2) continue
            const positions = new Float32Array(path.points.length * 3)
            for (let i = 0; i < path.points.length; i++) {
                const pt = path.points[i]
                positions[i * 3] = pt[0] + 0.5
                positions[i * 3 + 1] = pt[1] + PATH_Y_OFFSET
                positions[i * 3 + 2] = pt[2] + 0.5
            }
            const geo = new BufferGeometry()
            geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
            ownedGeometries.push(geo)

            const line = new Line(geo, lineMaterials[path.category])
            line.renderOrder = 100
            line.frustumCulled = false
            root.add(line)
            lineCount++

            /* 在折线起止枢纽绘制小型标点，便于全局视点识别节点 */
            for (const endPt of [path.points[0], path.points[path.points.length - 1]]) {
                const mk = `${endPt[0]},${endPt[1]},${endPt[2]}`
                if (seenMarkers.has(mk)) continue
                seenMarkers.add(mk)
                const marker = new Mesh(markerGeo, markerMaterials[path.category])
                marker.position.set(endPt[0] + 0.5, endPt[1] + PATH_Y_OFFSET, endPt[2] + 0.5)
                marker.renderOrder = 101
                marker.frustumCulled = false
                root.add(marker)
            }
        }
    }

    const setVisible = (visible: boolean): void => {
        root.visible = visible
    }

    const dispose = (): void => {
        clearEntries()
        scene.remove(root)
        markerGeo.dispose()
        for (const mat of Object.values(lineMaterials)) mat.dispose()
        for (const mat of Object.values(markerMaterials)) mat.dispose()
    }

    return {
        setPaths,
        setVisible,
        isVisible: () => root.visible,
        getLineCount: () => lineCount,
        dispose,
    }
}
