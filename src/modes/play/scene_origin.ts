import type {Object3D} from 'three'
import type {SharedWorld} from '../../physics/world.ts'
import type {EntitySourceMap, SaveData} from '../../save_load/types.ts'
import {convertPlaySave} from '../../save_load/play_coordinates.ts'
import {worldPosition} from '../../world'
import {createPlayWorldOrigin, type PlayWorldOrigin} from './world_origin.ts'

/** 仅收集绝对坐标根。网格背景、屏幕标记、灯光和动态生成的局部子节点各自随相机或父级更新。 */
export const createSceneOrigin = (
    shared: SharedWorld,
    camera: Object3D,
    systems: EntitySourceMap,
    shiftControls: (dx: number, dz: number) => void,
): PlayWorldOrigin => createPlayWorldOrigin({
    shared,
    roots: () => {
        const roots: Object3D[] = [camera]
        for (const e of systems.character.getAll()) roots.push(e.mesh, e.appearanceGroup)
        for (const e of systems.box.getAll()) {
            roots.push(e.mesh)
            if (e.runtime.burning) roots.push(e.runtime.burning.particles)
        }
        for (const e of systems['fragment/common'].getAll()) roots.push(e.mesh)
        for (const e of systems.area.getAll()) roots.push(e.mesh)
        for (const e of systems.terrain.getAll()) roots.push(e.mesh)
        for (const e of systems.slope_block.getAll()) roots.push(e.mesh)
        for (const e of systems.item.getAll()) roots.push(e.mesh)
        for (const e of systems.interactable.getAll()) roots.push(e.group)
        for (const e of systems.building_generator.getAll()) roots.push(e.group)
        for (const e of systems.diorama.getAll()) roots.push(e.root)
        return roots
    },
    shiftLogic: ({dx, dz}) => {
        systems.character.shiftOrigin(dx, dz)
        systems.interactable.shiftOrigin(dx, dz)
        systems.area.shiftOrigin(dx, dz)
        for (const e of systems.area.getAll()) {
            e.transform.x += dx
            e.transform.z += dz
        }
        for (const e of systems.diorama.getAll()) {
            e.origin = [e.origin[0] + dx, e.origin[1], e.origin[2] + dz]
        }
        for (const e of systems.box.getAll()) {
            const state = e.runtime.destructible
            if (!state) continue
            // 碰撞队列和历史可能引用同一条记录。
            for (const {contactPoint} of new Set([...state.collisions, ...state.collisionHistory])) {
                contactPoint[0] += dx
                contactPoint[2] += dz
            }
        }
        shiftControls(dx, dz)
    },
})

/** 创建单精度刚体之前，先以存档玩家所在处选取初始原点。 */
export const preparePlaySave = (data: SaveData, origin: PlayWorldOrigin): SaveData => {
    const player = data.entities.find(e => e.type === 'character' && e.config.isPlayer)
    const position = player?.type === 'character' ? player.position : data.modeInfo?.play?.cameraInfo?.position
    if (position) origin.beforePhysicsStep(origin.coordinates.toRuntime(worldPosition(...position)))
    return convertPlaySave(data, origin.coordinates, 'load')
}
