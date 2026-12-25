import type {Object3D} from 'three'
import type {SharedWorld} from '../../physics/world.ts'
import {shiftRenderHistory} from '../../physics/render_interpolation.ts'
import {shiftPhysicsOrigin} from '../../physics/shift_origin.ts'
import {createWorldCoordinates, type OriginShift, type WorldPosition} from '../../world'

interface PlayOriginPorts {
    readonly shared: SharedWorld
    /** 只枚举以运行时绝对位置放置的根（含独立相机），排除背景、屏幕空间对象。 */
    readonly roots: () => Iterable<Object3D>
    /** 模式负责转发给持有绝对位置的逻辑系统。 */
    readonly shiftLogic: (change: OriginShift) => void
    readonly regionSize?: number
}

export type PlayWorldOrigin = ReturnType<typeof createPlayWorldOrigin>

/** 在移动平台与乘客更新之后、Rapier 步进之前调用，查询留到步进完成后。 */
export const createPlayWorldOrigin = (ports: PlayOriginPorts) => {
    const coordinates = createWorldCoordinates(change => {
        const {dx, dz} = change
        const roots = new Set(ports.roots())
        for (const root of roots) {
            let parent = root.parent
            while (parent && !roots.has(parent)) parent = parent.parent
            if (parent) continue
            root.position.x += dx
            root.position.z += dz
            shiftRenderHistory(root, dx, dz)
            root.updateWorldMatrix(true, true)
        }
        shiftPhysicsOrigin(ports.shared.world, dx, dz)
        ports.shiftLogic(change)
    }, ports.regionSize)
    const focus = {space: 'runtime' as const, x: 0, y: 0, z: 0}
    const beforePhysicsStep = (position: Readonly<{x: number; y: number; z: number}>, destination?: WorldPosition): boolean => {
        focus.x = position.x
        focus.y = position.y
        focus.z = position.z
        return coordinates.rebaseIfNeeded(focus, destination)
    }
    return {coordinates, beforePhysicsStep}
}
