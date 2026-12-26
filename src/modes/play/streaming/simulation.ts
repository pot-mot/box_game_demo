import {Frustum, Matrix4, Sphere, type Camera} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import type {CharacterEntity} from '../../../character/types.ts'
import type {CharacterEntitySystem} from '../../../entity/character/physics/world.ts'
import {originToCenterY} from '../../../entity/character/physics/collider_desc.ts'
import {stormveilGuardConfig, stormveilSniperConfig} from '../../../composition/diorama/recipes/stormveil/constants.ts'
import {collisionCategoryMask} from '../../../physics/collision_category.ts'
import {createRapierRayCaster} from '../../../physics/raycast.ts'
import type {SharedWorld} from '../../../physics/world.ts'
import type {OwnershipStore} from '../../../types/ownership_store.ts'
import {advanceSimulation, biomeEnemy, createSimulation, recordDeath, regionId, setExposure, setSafety, spawnKey, worldPosition,
    type CampAnchor, type RegionSimulationState, type SimulationSave, type Tier, type WorldCoordinates} from '../../../world'
import {STREAM_RADII} from '../../../world/constants.ts'
import {CAMP, LANDING} from './constants.ts'

/** 运行时编号仅用于查找稳定出生键，角色跨区和换原点不改变出生归属。 */
export const createLiveSimulation = (characters: CharacterEntitySystem, coordinates: WorldCoordinates,
    shared: SharedWorld, camera: Camera, ownership: OwnershipStore, getSeed: () => number) => {
    let clock = 0
    let seed: number | undefined
    const regions = new Map<string, RegionSimulationState>()
    const births = new Map<string, string>()
    const spawnIds = new Map<number, string>()
    const exposed = new Set<string>()
    const queued = new Set<string>()
    const ray = createRapierRayCaster(shared)
    const mask = collisionCategoryMask(['ground', 'building', 'terrain'])
    const shape = new RAPIER.Capsule(CAMP.halfHeight, CAMP.radius)
    const frustum = new Frustum()
    const projection = new Matrix4()
    const sphere = new Sphere()
    const reset = (save?: SimulationSave) => {
        clock = save?.clock ?? 0
        seed = save?.seed
        regions.clear()
        births.clear()
        spawnIds.clear()
        exposed.clear()
        queued.clear()
        for (const {id, state} of save?.regions ?? []) {
            regions.set(id, state)
            for (const key of state.threats) births.set(key, id)
            for (const camp of state.camps) for (const key of camp.memberIds) births.set(key, id)
            if (state.explored && state.offscreenSince === undefined) exposed.add(id)
        }
    }
    const locate = (p: {x: number; y: number; z: number}) => coordinates.toWorld({space: 'runtime', x: p.x, y: p.y, z: p.z})
    const regionOf = (point: ReturnType<typeof locate>) => regionId(coordinates.splitWorld(point).region)
    const register = (entity: CharacterEntity, faction: number) => {
        const {identity, combat} = entity.state
        if (identity.isPlayer || !combat.attackTendency(combat.faction, faction)) return
        const saved = spawnIds.get(identity.id)
        if (saved && births.has(saved)) return
        const owner = ownership.get({type: 'character', runtimeId: identity.id})
        const center = locate(entity.body.translation())
        const position = worldPosition(center.x, center.y - originToCenterY(entity.state.config), center.z)
        const home = regionOf(position)
        const node = owner ? JSON.stringify([owner.dioramaId, owner.nodeId]) : home
        let ordinal = 0
        let key: string
        do {
            key = spawnKey(String(seed), node, JSON.stringify([position.x, position.y, position.z, ordinal++]))
        } while (births.has(key))
        spawnIds.set(identity.id, key)
        births.set(key, home)
        const state = regions.get(home) ?? createSimulation([])
        const anchor = {id: key, position, kind: 'patrol', members: [biomeEnemy(position.x, position.z, seed ?? getSeed())]}
        regions.set(home, {...state, status: 'hostile', threats: [...state.threats, key], anchors: [...state.anchors, anchor]})
    }
    const available = (anchor: CampAnchor) => {
        if (anchor.kind !== 'patrol' || anchor.members.length !== 1) return false
        const p = coordinates.toRuntime(anchor.position)
        const player = characters.getPlayerCharacter()
        if (!player) return false
        const eye = player.body.translation()
        if (Math.hypot(eye.x - p.x, eye.z - p.z) <= STREAM_RADII.visible + STREAM_RADII.margin) return false
        sphere.center.set(p.x, p.y, p.z)
        sphere.radius = CAMP.spacing
        if (camera.position.distanceTo(sphere.center) < STREAM_RADII.cached && frustum.intersectsSphere(sphere)) return false
        for (const actor of characters.getAll()) {
            const q = actor.body.translation()
            if (Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < CAMP.spacing) return false
        }
        const floor = ray.castOne(p.x, p.y + LANDING.above, p.z, 0, -1, 0, LANDING.above + LANDING.below,
            {includeMask: mask, excludeMask: 0, excludeBodies: []})
        if (!floor || floor.normalY < LANDING.slope || Math.abs(floor.pointY - p.y) > LANDING.clearance) return false
        const center = {x: p.x, y: p.y + CAMP.halfHeight + CAMP.radius + LANDING.clearance, z: p.z}
        return !shared.world.intersectionWithShape(center, {x: 0, y: 0, z: 0, w: 1}, shape, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS)
    }
    const captureBirths = () => {
        const player = characters.getPlayerCharacter()
        if (!player) return
        seed ??= getSeed()
        for (const entity of characters.getAll()) register(entity, player.state.combat.faction)
    }
    const tick = (dt: number, tiers: ReadonlyMap<string, Tier>) => {
        const player = characters.getPlayerCharacter()
        if (!player) return
        if (seed === undefined) captureBirths()
        clock += dt
        const here = regionOf(locate(player.body.translation()))
        if (!regions.has(here)) regions.set(here, createSimulation([]))
        exposed.add(here)
        regions.set(here, setExposure(regions.get(here)!, clock, true, true))
        for (const id of exposed) {
            const tier = tiers.get(id)
            if (tier === 'active' || tier === 'visible' || id === here) continue
            regions.set(id, setExposure(regions.get(id)!, clock, false))
            exposed.delete(id)
        }
        for (const id of queued) if (tiers.get(id) !== 'distant') queued.delete(id)
        for (const [id, tier] of tiers) {
            const state = regions.get(id)
            if (!state) continue
            if (tier === 'active' || tier === 'visible' || id === here) {
                exposed.add(id)
                regions.set(id, setExposure(state, clock, true, id === here))
            } else if (tier === 'distant') {
                if (state.explored && state.nextEventAt !== undefined && state.nextEventAt <= clock) queued.add(id)
            }
        }
        const id = queued.values().next().value
        if (id === undefined) return
        queued.delete(id)
        camera.updateMatrixWorld()
        frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
        const result = advanceSimulation(regions.get(id)!, {world: String(seed), region: id, seed: seed ?? getSeed(), time: clock,
            exposed: exposed.has(id), available, now: () => performance.now()})
        if (result.pending) queued.add(id)
        for (const camp of result.created) {
            const p = coordinates.toRuntime(camp.anchor.position)
            const config = camp.anchor.members[0] === 'sniper' ? stormveilSniperConfig() : stormveilGuardConfig()
            config.faction = player.state.combat.faction + 1
            const actor = characters.add(config, p.x, p.y, p.z)
            const member = camp.memberIds[0]
            births.set(member, id)
            spawnIds.set(actor.id, member)
            const entity = characters.getAll().find(e => e.state.identity.id === actor.id)
            if (entity) characters.setDormant(entity, true)
        }
        regions.set(id, result.state)
        if (result.created.length) characters.activateAI()
    }
    const death = (entity: CharacterEntity) => {
        const key = spawnIds.get(entity.state.identity.id)
        const home = key && births.get(key)
        if (!key || !home) return true
        const state = regions.get(home)!
        if (state.deadEntityIds.includes(key)) return false
        regions.set(home, recordDeath(state, key, clock))
        return true
    }
    const secure = () => {
        const player = characters.getPlayerCharacter()
        if (!player) return
        const id = regionOf(locate(player.body.translation()))
        regions.set(id, setSafety(regions.get(id) ?? createSimulation([]), true))
    }
    const snapshot = (): SimulationSave => ({
        seed: seed ?? getSeed(), clock, regions: [...regions].map(([id, state]) => ({id, state})),
    })
    return {spawnIds, reset, captureBirths, tick, death, secure, snapshot, state: (id: string) => regions.get(id),
        get worldSeed() { return seed ?? getSeed() }}
}
