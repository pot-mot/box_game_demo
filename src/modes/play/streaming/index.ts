import {createRegionStream, planDemand, regionId, type Focus, type StreamPort, type WorldStore,
    type WorldPosition, type WorldCoordinates} from '../../../world'
import {STREAM_RADII} from '../../../world/constants.ts'
import {loadStoredRegion} from '../world_archive.ts'
import {createRegionPool} from './pool.ts'

export type StoredRegion = Awaited<ReturnType<typeof loadStoredRegion>>

/** 宿主在固定步边界提交世界坐标。传送目标与当前位置分别申请，不加载两者之间的整条路径。 */
export const createPlayStream = (
    store: WorldStore, coordinates: WorldCoordinates, scene: Omit<StreamPort<StoredRegion>, 'load'>,
    pool = createRegionPool(),
) => {
    const stream = createRegionStream<StoredRegion>({
        ...scene,
        load: (key, generation, signal) => loadStoredRegion(store, key, undefined, async snapshot => {
            const result = await pool.run({kind: 'decode', region: regionId(key), generation,
                revision: snapshot.metadata.revision, snapshot}, signal)
            if (result.kind !== 'decode') throw new Error('分片解码结果类型不匹配')
            return result.records
        }),
    })
    const size = coordinates.regionSize
    const corridor = (from: WorldPosition, to: WorldPosition, radius: number): Focus => ({from, to, radius, tier: 'active'})
    return {
        update: (player: WorldPosition, camera: WorldPosition, extra: readonly Focus[], destination?: WorldPosition) => {
            const focuses: Focus[] = [
                {from: player, radius: STREAM_RADII.active, tier: 'active'},
                {from: camera, radius: STREAM_RADII.visible, tier: 'visible'},
                {from: camera, radius: STREAM_RADII.distant, tier: 'distant'},
                {from: player, radius: STREAM_RADII.cached, tier: 'cached'},
                ...extra,
            ]
            if (destination) focuses.push(corridor(destination, destination, STREAM_RADII.active))
            return stream.step(planDemand(size, focuses, stream.tiers()))
        },
        canTravel: (from: WorldPosition, to: WorldPosition, radius: number) =>
            stream.ready(planDemand(size, [corridor(from, to, radius)])),
        canTeleport: (to: WorldPosition, safe: (position: WorldPosition) => boolean) =>
            stream.ready(planDemand(size, [corridor(to, to, STREAM_RADII.active)])) && safe(to),
        error: stream.error, retry: stream.retry, invalidate: stream.invalidate,
        drain: () => {
            stream.step([])
            if (stream.drained) pool.close()
            return stream.drained
        },
    }
}
