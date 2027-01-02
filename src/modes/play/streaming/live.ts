import {Color, Fog, Mesh, Sphere, Vector3, type Camera, type Object3D, type Scene} from 'three'
import type {BuildingGeneratorContext, CollisionCorridor} from '../../../entity/building_generator/types'
import type {CharacterEntitySystem} from '../../../entity/character/physics/world.ts'
import type {BaseTerrainEntity, TerrainContext} from '../../../entity/terrain/base/types'
import type {SharedWorld} from '../../../physics/world.ts'
import {planDemand, regionAt, regionId, sampleBiome, type Focus, type Tier, type WorldCoordinates} from '../../../world'
import {STREAM_BUDGET, STREAM_RADII} from '../../../world/constants.ts'
import {ENTITY_RENDER_RADIUS, FLIGHT_LOOKAHEAD, FOG_COLOR, SUPPORT_RADIUS, LANDING} from './constants.ts'
import {createRapierRayCaster} from '../../../physics/raycast.ts'
import {collisionCategoryMask} from '../../../physics/collision_category.ts'
import {originToCenterY} from '../../../entity/character/physics/collider_desc.ts'
import RAPIER from '@dimforge/rapier3d-compat'
import {createTerrainLod} from './terrain.ts'
import {createRegionPool} from './pool.ts'
import type {MeshJob} from '../../../entity/building_generator/render/chunk_renderer.ts'

type Point = CollisionCorridor['from']

export type CullSource = () => readonly ({readonly mesh: Object3D} | {readonly group: Object3D})[]

/** 单地图保留已创建的实体及存档身份，按世界分片管理活动范围。 */
export const createLiveStream = (scene: Scene, camera: Camera, shared: SharedWorld, coordinates: WorldCoordinates,
    characters: CharacterEntitySystem, building: BuildingGeneratorContext, terrains: readonly TerrainContext[],
    getSeed: () => number = () => 0, cullSources: readonly CullSource[] = []) => {
    const paths: CollisionCorridor[] = []
    let pool: ReturnType<typeof createRegionPool> | undefined
    let generation = 0
    const meshJob: MeshJob = async (id, chunk, chunks, signal, shapes) => {
        pool ??= createRegionPool()
        const result = await pool.run({kind: 'mesh', region: String(id), generation: ++generation,
            revision: generation, chunk, chunks, shade: true, shapes}, signal)
        if (result.kind !== 'mesh') throw new Error('网格任务结果非法')
        return result.mesh
    }
    const focuses: Focus[] = []
    const pinned = new Set<number>()
    const tiers = new Map<string, Tier>()
    const lods = new Map<BaseTerrainEntity, ReturnType<typeof createTerrainLod>>()
    const hidden = new Set<BaseTerrainEntity>()
    const hiddenObjects = new Set<Object3D>()
    const sphere = new Sphere()
    const forward = new Vector3()
    const originalFog = scene.fog
    const background = scene.background
    const fog = new Fog(FOG_COLOR, ENTITY_RENDER_RADIUS, STREAM_RADII.cached)
    const absolute = (p: Point) => coordinates.toWorld({space: 'runtime', x: p.x, y: p.y, z: p.z})
    const ray = createRapierRayCaster(shared)
    const floorMask = collisionCategoryMask(['ground', 'building', 'terrain', 'interactable'])
    let destination: ReturnType<typeof absolute> | undefined
    let prepared = false
    const teleport = (target: Point) => {
        destination = absolute(target)
        prepared = false
    }
    // 等待碰撞体进入查询管线，旧位置继续参与上一步模拟。
    const finishTeleport = () => {
        const player = characters.getPlayerCharacter()
        if (!destination || !prepared || !player) return
        const target = coordinates.toRuntime(destination)
        destination = undefined
        prepared = false
        for (const [dx, dz] of LANDING.offsets) {
            const x = target.x + dx, z = target.z + dz
            const hit = ray.castOne(x, target.y + LANDING.above, z, 0, -1, 0, LANDING.above + LANDING.below,
                {includeMask: floorMask, excludeMask: 0, excludeBodies: [player.body.handle]})
            if (!hit || hit.normalY < LANDING.slope) continue
            const position = {x, y: hit.pointY + originToCenterY(player.state.config) + LANDING.clearance, z}
            if (shared.world.intersectionWithShape(position, player.mainCollider.rotation(), player.mainCollider.shape,
                RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, undefined, undefined, player.body)) continue
            player.body.setTranslation(position, true)
            player.body.setLinvel({x: 0, y: 0, z: 0}, true)
            characters.resetRenderState(player.state.identity.id)
            return
        }
    }
    const protect = (from: Point, velocity: Point) => {
        const to = {x: from.x + velocity.x * FLIGHT_LOOKAHEAD, y: from.y + velocity.y * FLIGHT_LOOKAHEAD,
            z: from.z + velocity.z * FLIGHT_LOOKAHEAD}
        paths.push({from, to, radius: SUPPORT_RADIUS})
        focuses.push({from: absolute(from), to: absolute(to), tier: 'active', radius: SUPPORT_RADIUS})
    }
    const prepare = () => {
        finishTeleport()
        paths.length = focuses.length = 0
        pinned.clear()
        const player = characters.getPlayerCharacter()
        const eye = player?.body.translation() ?? camera.position
        focuses.push({from: absolute(eye), tier: 'active', radius: STREAM_RADII.visible},
            {from: absolute(camera.position), tier: 'visible', radius: STREAM_RADII.visible},
            {from: absolute(camera.position), tier: 'distant', radius: STREAM_RADII.distant})
        if (player) {
            characters.setDormant(player, false)
            protect(eye, player.body.linvel())
        }
        if (destination) {
            const target = coordinates.toRuntime(destination)
            paths.push({from: target, to: target, radius: SUPPORT_RADIUS})
            focuses.push({from: destination, tier: 'active', radius: SUPPORT_RADIUS})
        }
        characters.visitFlights(protect)
        for (const [handle, {v, w}] of shared.movingSupports) {
            if (!(v.x || v.y || v.z || w.x || w.y || w.z)) continue
            const body = shared.world.getRigidBody(handle)
            if (body) protect(body.translation(), v)
        }
        const entities = characters.getAll()
        for (const entity of entities) {
            const {identity, physics, interaction, timers} = entity.state
            const target = characters.combatTarget(identity.id)
            if (target !== undefined) pinned.add(target)
            if (identity.isPlayer || target !== undefined || interaction.active || interaction.ladder || timers.isDying
                || (physics.groundBodyHandle !== undefined && physics.groundBodyHandle !== null
                    && shared.movingSupports.has(physics.groundBodyHandle))) pinned.add(identity.id)
        }
        for (const entity of entities) if (entity !== player && pinned.has(entity.state.identity.id)) {
            focuses.push({from: absolute(entity.body.translation()), tier: 'active', radius: SUPPORT_RADIUS})
        }
        const demand = planDemand(coordinates.regionSize, focuses, tiers)
        const movingCount = paths.length
        tiers.clear()
        for (const d of demand) tiers.set(regionId(d.key), d.tier)
        for (const entity of entities) {
            if (entity === player || entity.state.combat.isDead) continue
            const p = entity.body.translation()
            const world = absolute(p)
            const tier = tiers.get(regionId(regionAt(world.x, world.z, coordinates.regionSize)))
            const distance = Math.hypot(p.x - eye.x, p.z - eye.z)
            const radius = ENTITY_RENDER_RADIUS + (entity.body.isEnabled() ? STREAM_RADII.margin : 0)
            const nearby = distance <= radius || Math.hypot(p.x - camera.position.x, p.z - camera.position.z) <= radius
            let awake = pinned.has(entity.state.identity.id) || nearby
            for (let i = 0; !awake && tier === 'active' && i < movingCount; i++) {
                const path = paths[i]
                const {from, to} = path
                awake = p.x >= Math.min(from.x, to.x) - path.radius && p.x <= Math.max(from.x, to.x) + path.radius
                    && p.z >= Math.min(from.z, to.z) - path.radius && p.z <= Math.max(from.z, to.z) + path.radius
            }
            characters.setDormant(entity, !awake)
            if (awake) paths.push({from: p, to: p, radius: SUPPORT_RADIUS})
        }
        const ready = building.prepareCollision(paths)
        prepared = ready && destination !== undefined
        return ready
    }
    const render = () => {
        if (!scene.fog) scene.fog = fog
        const seed = getSeed()
        const eye = absolute(camera.position)
        const biome = sampleBiome(eye.x, eye.z, seed)
        fog.color.setRGB(...biome.fog)
        if (scene.fog === fog && background instanceof Color && scene.background === background) scene.background = fog.color
        fog.far = STREAM_RADII.cached - biome.forest * (STREAM_RADII.cached - STREAM_RADII.distant)
        let remaining = STREAM_BUDGET.terrain
        camera.getWorldDirection(forward)
        for (const source of terrains) for (const terrain of source.getAll()) {
            let lod = lods.get(terrain)
            const {mesh} = terrain
            // 线性雾按视深计算。整块包围球完全进入雾后才隐藏，回程提前一个滞回带恢复。
            if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
            mesh.updateWorldMatrix(true, false)
            sphere.copy(mesh.geometry.boundingSphere!).applyMatrix4(mesh.matrixWorld)
            const depth = sphere.center.sub(camera.position).dot(forward) - sphere.radius
            if (scene.fog === fog && depth > fog.far + (hidden.has(terrain) ? 0 : STREAM_RADII.margin)) {
                if (mesh.visible) {
                    hidden.add(terrain)
                    mesh.visible = false
                }
                lod?.dispose()
                lods.delete(terrain)
                continue
            }
            if (hidden.delete(terrain)) mesh.visible = true
            if (lod?.geometry !== terrain.mesh.geometry) {
                lod?.dispose()
                lods.delete(terrain)
                if (!remaining) continue
                remaining--
                lod = createTerrainLod(terrain, coordinates.originOffset, seed)
                lods.set(terrain, lod)
            }
            lod.update(camera.position)
        }
        for (const [terrain, lod] of lods) if (!terrain.mesh.parent) {
            lod.dispose()
            lods.delete(terrain)
        }
        for (const terrain of hidden) if (!terrain.mesh.parent) {
            terrain.mesh.visible = true
            hidden.delete(terrain)
        }
        const playerPos = characters.getPlayerCharacter()?.body.translation()
        for (const source of cullSources) for (const entry of source()) {
            const obj = 'group' in entry ? entry.group : entry.mesh
            let pad = 0
            if (obj instanceof Mesh) {
                if (obj.geometry.boundingSphere === null) obj.geometry.computeBoundingSphere()
                const s = obj.scale
                pad = (obj.geometry.boundingSphere?.radius ?? 0) * Math.max(s.x, s.y, s.z)
            }
            let dist = Math.hypot(obj.position.x - camera.position.x, obj.position.z - camera.position.z) - pad
            if (playerPos) {
                const playerDist = Math.hypot(obj.position.x - playerPos.x, obj.position.z - playerPos.z) - pad
                if (playerDist < dist) dist = playerDist
            }
            const limit = ENTITY_RENDER_RADIUS + (hiddenObjects.has(obj) ? 0 : STREAM_RADII.margin)
            if (dist > limit) {
                if (obj.visible) {
                    hiddenObjects.add(obj)
                    obj.visible = false
                }
            } else if (hiddenObjects.delete(obj)) {
                obj.visible = true
            }
        }
        for (const obj of hiddenObjects) if (!obj.parent) {
            obj.visible = true
            hiddenObjects.delete(obj)
        }
    }
    const reset = () => {
        destination = undefined
        prepared = false
        pool?.close()
        pool = undefined
        if (scene.fog === fog) scene.fog = originalFog
        if (scene.background === fog.color) scene.background = background
        for (const lod of lods.values()) lod.dispose()
        lods.clear()
        for (const terrain of hidden) terrain.mesh.visible = true
        hidden.clear()
        for (const obj of hiddenObjects) obj.visible = true
        hiddenObjects.clear()
        tiers.clear()
        for (const entity of characters.getAll()) characters.setDormant(entity, false)
        building.prepareCollision([])
    }
    return {prepare, render, reset, tiers, meshJob, teleport}
}
