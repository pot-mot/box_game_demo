import {ref} from 'vue'
import type {BuildingGeneratorContext} from '../../../entity/building_generator/types/index.ts'
import {themeColor} from '../../../ui/theme.ts'
import {mountVue, type VueMountHandle} from '../../../ui/mount.ts'
import MapPanelView from './MapPanel.vue'

const MAP_W = 480
const MAP_H = 360

export interface MapMarker {
    key: string
    kind: 'teleport' | 'save_point'
    name: string
    x: number
    z: number
    known: boolean
}

export interface MapPanel {
    setVisible: (v: boolean) => void
    isVisible: () => boolean
    toggle: () => void
    beginTeleportSelect: (onPick: (key: string) => void) => void
    update: (playerX: number, playerZ: number, playerYaw: number) => void
    dispose: () => void
}

/** 地图面板：俯视绘制建筑范围、玩家与传送/存档点；支持传送选点 */
export const createMapPanel = (
    building: BuildingGeneratorContext,
    getMarkers: () => MapMarker[],
): MapPanel => {
    const visible = ref(false)
    const pickMode = ref(false)
    const cursor = ref('default')

    let handle: VueMountHandle | undefined
    let canvasEl: HTMLCanvasElement | undefined
    let ctx: CanvasRenderingContext2D | undefined
    let onPick: ((key: string) => void) | undefined
    let playerX = 0
    let playerZ = 0
    let playerYaw = 0
    let hoverKey: string | undefined

    const computeBounds = (): {minX: number; minZ: number; maxX: number; maxZ: number} => {
        let minX = Infinity
        let minZ = Infinity
        let maxX = -Infinity
        let maxZ = -Infinity
        const worlds = building.getAll()
        for (const world of worlds) {
            const p = world.group.position
            const sx = world.config.sizeX
            const sz = world.config.sizeZ
            minX = Math.min(minX, p.x)
            minZ = Math.min(minZ, p.z)
            maxX = Math.max(maxX, p.x + sx)
            maxZ = Math.max(maxZ, p.z + sz)
        }
        if (!Number.isFinite(minX)) {
            const r = 30
            return {minX: playerX - r, minZ: playerZ - r, maxX: playerX + r, maxZ: playerZ + r}
        }
        /* 至少覆盖玩家附近区域 */
        minX = Math.min(minX, playerX - 5)
        minZ = Math.min(minZ, playerZ - 5)
        maxX = Math.max(maxX, playerX + 5)
        maxZ = Math.max(maxZ, playerZ + 5)
        return {minX, minZ, maxX, maxZ}
    }

    let currentBounds = {minX: 0, minZ: 0, maxX: 1, maxZ: 1}
    const project = (x: number, z: number): [number, number] => {
        const b = currentBounds
        const spanX = Math.max(b.maxX - b.minX, 1)
        const spanZ = Math.max(b.maxZ - b.minZ, 1)
        const scale = Math.min((MAP_W - 24) / spanX, (MAP_H - 24) / spanZ)
        const ox = (MAP_W - spanX * scale) / 2
        const oy = (MAP_H - spanZ * scale) / 2
        return [ox + (x - b.minX) * scale, oy + (z - b.minZ) * scale]
    }

    const draw = (): void => {
        if (ctx === undefined) return
        currentBounds = computeBounds()
        ctx.clearRect(0, 0, MAP_W, MAP_H)
        /* 建筑范围 */
        for (const world of building.getAll()) {
            const p = world.group.position
            const [x0, y0] = project(p.x, p.z)
            const [x1, y1] = project(p.x + world.config.sizeX, p.z + world.config.sizeZ)
            ctx.globalAlpha = 0.18
            ctx.fillStyle = themeColor('--dc-text-dim', '#a89e8e')
            ctx.fillRect(x0, y0, x1 - x0, y1 - y0)
            ctx.globalAlpha = 0.5
            ctx.strokeStyle = themeColor('--dc-text-dim', '#a89e8e')
            ctx.strokeRect(x0, y0, x1 - x0, y1 - y0)
            ctx.globalAlpha = 1
        }
        /* 标记 */
        for (const m of getMarkers()) {
            const [mx, my] = project(m.x, m.z)
            const isHover = hoverKey === m.key
            ctx.beginPath()
            if (m.kind === 'teleport') {
                ctx.fillStyle = m.known
                    ? (isHover ? themeColor('--dc-gold-bright', '#e0c078') : themeColor('--dc-info', '#3f5f93'))
                    : themeColor('--dc-text-mute', '#6d6558')
                ctx.moveTo(mx, my - 7)
                ctx.lineTo(mx + 7, my)
                ctx.lineTo(mx, my + 7)
                ctx.lineTo(mx - 7, my)
                ctx.closePath()
            } else {
                ctx.fillStyle = themeColor('--dc-orange', '#c9761f')
                ctx.arc(mx, my, 6, 0, Math.PI * 2)
            }
            ctx.fill()
            ctx.fillStyle = m.known ? themeColor('--dc-text', '#e8dfce') : themeColor('--dc-text-mute', '#6d6558')
            ctx.font = '10px system-ui'
            ctx.fillText(m.name, mx + 9, my + 3)
        }
        /* 玩家 */
        const [px, py] = project(playerX, playerZ)
        ctx.save()
        ctx.translate(px, py)
        ctx.rotate(playerYaw)
        ctx.beginPath()
        ctx.moveTo(0, -8)
        ctx.lineTo(5, 7)
        ctx.lineTo(-5, 7)
        ctx.closePath()
        ctx.fillStyle = themeColor('--dc-gold', '#c9a24b')
        ctx.fill()
        ctx.restore()
    }

    const pickAt = (clientX: number, clientY: number): MapMarker | undefined => {
        if (canvasEl === undefined) return undefined
        const rect = canvasEl.getBoundingClientRect()
        const mx = (clientX - rect.left) * (MAP_W / rect.width)
        const my = (clientY - rect.top) * (MAP_H / rect.height)
        let best: MapMarker | undefined
        let bestD = 14
        for (const m of getMarkers()) {
            if (m.kind !== 'teleport' || !m.known) continue
            const [x, y] = project(m.x, m.z)
            const d = Math.hypot(x - mx, y - my)
            if (d < bestD) { bestD = d; best = m }
        }
        return best
    }

    /* 惰性挂载：首次显示时才挂载 Vue 组件与 Canvas */
    const ensureMounted = (): void => {
        if (handle !== undefined) return
        handle = mountVue(MapPanelView, {
            width: MAP_W,
            height: MAP_H,
            visible,
            pickMode,
            cursor,
            onCanvasReady: (canvas: HTMLCanvasElement) => {
                canvasEl = canvas
                ctx = canvas.getContext('2d') ?? undefined
                if (visible.value) draw()
            },
            onCanvasMouseMove: (e: MouseEvent) => {
                const m = pickAt(e.clientX, e.clientY)
                const next = m?.key
                if (next !== hoverKey) {
                    hoverKey = next
                    cursor.value = m !== undefined ? 'pointer' : 'default'
                    draw()
                }
            },
            onCanvasClick: (e: MouseEvent) => {
                if (!pickMode.value) return
                const m = pickAt(e.clientX, e.clientY)
                if (m !== undefined) onPick?.(m.key)
            },
            onRequestClose: () => setVisible(false),
        })
    }

    const setVisible = (v: boolean): void => {
        visible.value = v
        if (v) {
            ensureMounted()
            draw()
        }
    }

    return {
        setVisible,
        isVisible: () => visible.value,
        toggle: () => setVisible(!visible.value),
        beginTeleportSelect: (pick) => {
            pickMode.value = true
            onPick = pick
            setVisible(true)
        },
        update: (x, z, yaw) => {
            playerX = x
            playerZ = z
            playerYaw = yaw
            if (visible.value) draw()
        },
        dispose: () => {
            handle?.unmount()
            handle = undefined
            canvasEl = undefined
            ctx = undefined
        },
    }
}
