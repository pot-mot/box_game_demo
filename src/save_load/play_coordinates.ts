import type {WorldCoordinates} from '../world'
import type {CollisionRecord} from '../entity/box/types'
import type {SavableEntity, SaveData, Vec3JSON} from './types.ts'

/** 仅转换绝对坐标。蓝图内部布局、建筑道具、碎片顶点和其他模式的历史相机均保留原值。 */
export const convertPlaySave = (
    data: SaveData,
    coordinates: WorldCoordinates,
    direction: 'load' | 'save',
    includeEditCamera = false,
): SaveData => {
    const convert = ([x, y, z]: Vec3JSON): Vec3JSON => {
        const p = direction === 'load'
            ? coordinates.toRuntime({space: 'world', x, y, z})
            : coordinates.toWorld({space: 'runtime', x, y, z})
        return [p.x, p.y, p.z]
    }
    const collision = (record: CollisionRecord): CollisionRecord =>
        ({...record, contactPoint: convert(record.contactPoint)})
    const entities = data.entities.map((entry): SavableEntity => {
        switch (entry.type) {
            case 'building_generator':
                return {...entry, worlds: entry.worlds.map(world => ({...world, origin: convert(world.origin)}))}
            case 'diorama':
                return {...entry, origin: convert(entry.origin)}
            case 'box': {
                const state = entry.destructible
                if (state) return {...entry, position: convert(entry.position), destructible: {
                    ...state,
                    collisions: state.collisions?.map(collision),
                    collisionHistory: state.collisionHistory?.map(collision),
                }}
                return {...entry, position: convert(entry.position)}
            }
            default:
                return {...entry, position: convert(entry.position)}
        }
    })
    if (!data.modeInfo) return {...data, entities}
    const modeInfo = {...data.modeInfo}
    const play = modeInfo.play
    if (play?.cameraInfo) modeInfo.play = {...play, cameraInfo: {...play.cameraInfo, position: convert(play.cameraInfo.position)}}
    const edit = modeInfo.edit
    if (includeEditCamera && edit?.cameraInfo) {
        modeInfo.edit = {...edit, cameraInfo: {...edit.cameraInfo, position: convert(edit.cameraInfo.position)}}
    }
    return {...data, entities, modeInfo}
}
