import {type Mesh, type Scene, ShaderMaterial} from 'three'
import type {AreaConfig, Area, AreaEntityContext} from '../types'
import type {EntityPanelInfo} from '../../common/types/entity_info.ts'
import type {PhysicsEnv} from '../../../physics/env.ts'
import {quatVmult, type RapQuaternion, type RapVector3} from '../../../physics/rapier_utils.ts'
import type {WaterWaveImpulse} from '../../../render/water_wave_sim.ts'
import {WATER_SIM_MAX_IMPULSES} from '../../../render/constants.ts'
import {createEmitter, type EntityEventMap, type SourceEventMap} from '../../common/types/event_emitter.ts'
import {createWireframe, cleanupWireframe} from '../../common/render'
import {createAreaMesh, updateAreaGeometry, updateAreaMaterial, disposeAreaMesh, isWaterArea} from '../render'
import {WATER_AMBIENT_FLOW, WATER_IMPULSE_MIN_HSPEED, WATER_IMPULSE_MIN_VSPEED} from '../render/constants.ts'
import {sampleOverlap} from './overlap.ts'
import {applyFields} from './fields/index.ts'
import {formatRowText, createAreaPanel} from '../ui'
import {DEFAULT_AREA_CONFIG} from '../validation.ts'
import {badgeOf, enabledFields} from '../constants.ts'
import type {EntityType} from '../../constants.ts'

const TYPE: EntityType = 'area' as const

const _areaPos: RapVector3 = {x: 0, y: 0, z: 0}
const _areaQuat: RapQuaternion = {x: 0, y: 0, z: 0, w: 1}
const _sampleOffset: RapVector3 = {x: 0, y: 0, z: 0}
const _sampleLocal: RapVector3 = {x: 0, y: 0, z: 0}
const _sampleInvQuat: RapQuaternion = {x: 0, y: 0, z: 0, w: 1}

export const setupAreas = (scene: Scene, physicsEnv: PhysicsEnv): AreaEntityContext => {
    const areas: Area[] = []
    let nextId = 1
    let selectedId: number | undefined
    const panelInfo: EntityPanelInfo[] = []
    const sourceEvents = createEmitter<SourceEventMap>()
    let originX = 0
    let originZ = 0
    const wakeTrackers = new Map<number, Set<number>>()
    const seenHandles = new Set<number>()
    const impulsePool: WaterWaveImpulse[] = Array.from({length: WATER_SIM_MAX_IMPULSES}, () => ({x: 0, z: 0, radius: 0.4, strength: 0}))
    let impulseCount = 0

    const pushImpulse = (x: number, z: number, radius: number, strength: number): void => {
        if (strength <= 0.001) return
        if (impulseCount < WATER_SIM_MAX_IMPULSES) {
            const slot = impulsePool[impulseCount++]
            slot.x = x
            slot.z = z
            slot.radius = radius
            slot.strength = strength
            return
        }
        // 队列满时替换最弱扰动，保留角色与重物的大波纹
        let minIdx = 0
        for (let i = 1; i < WATER_SIM_MAX_IMPULSES; i++) {
            if (impulsePool[i].strength < impulsePool[minIdx].strength) minIdx = i
        }
        if (strength > impulsePool[minIdx].strength) {
            const slot = impulsePool[minIdx]
            slot.x = x
            slot.z = z
            slot.radius = radius
            slot.strength = strength
        }
    }

    const syncFlowUniform = (area: Area): void => {
        const mat = area.mesh.material
        if (!(mat instanceof ShaderMaterial) || !mat.uniforms.uFlowVel) return
        const wind = area.config.fields.wind
        if (wind && wind.speed > 0) {
            const len = Math.hypot(wind.dirX, wind.dirZ)
            if (len > 1e-4) {
                mat.uniforms.uFlowVel.value.set((wind.dirX / len) * wind.speed * 0.25, (wind.dirZ / len) * wind.speed * 0.25)
                return
            }
        }
        mat.uniforms.uFlowVel.value.set(WATER_AMBIENT_FLOW[0], WATER_AMBIENT_FLOW[1])
    }

    /** 每帧对每个区域×刚体求重叠，施加启用场并为所有动态刚体注入水面物理扰动 */
    const physicsUpdate = (): void => {
        if (areas.length === 0) {
            wakeTrackers.clear()
            return
        }
        const bodies = physicsEnv.getAllBodies()
        if (bodies.length === 0) {
            wakeTrackers.clear()
            return
        }
        for (const area of areas) {
            const hasFields = enabledFields(area.config.fields).length > 0
            const isWater = isWaterArea(area.config)
            if (!hasFields && !isWater) continue
            if (isWater) {
                syncFlowUniform(area)
                seenHandles.clear()
            }
            let areaTrackers = isWater ? wakeTrackers.get(area.id) : undefined
            _areaPos.x = area.transform.x
            _areaPos.y = area.transform.y
            _areaPos.z = area.transform.z
            _areaQuat.x = area.transform.qx
            _areaQuat.y = area.transform.qy
            _areaQuat.z = area.transform.qz
            _areaQuat.w = area.transform.qw
            for (const body of bodies) {
                const env = physicsEnv.getEnvironment(body)
                if (!hasFields && body.isFixed()) continue
                const overlap = sampleOverlap(body, area.config.shape, _areaPos, _areaQuat)
                if (overlap === undefined) continue
                if (hasFields) {
                    applyFields(
                        {body, overlap, areaPos: _areaPos, areaQuat: _areaQuat, env},
                        area.config,
                    )
                }
                if (isWater && !body.isFixed()) {
                    if (!areaTrackers) {
                        areaTrackers = new Set()
                        wakeTrackers.set(area.id, areaTrackers)
                    }
                    seenHandles.add(body.handle)
                    const t = body.translation()
                    const v = body.linvel()
                    const wx = t.x + originX
                    const wz = t.z + originZ
                    const hSpeed = Math.hypot(v.x, v.z)
                    const vSpeed = Math.abs(v.y)
                    const radius = Math.min(1.8, Math.max(0.22, Math.cbrt(overlap.volume)))
                    if (!areaTrackers.has(body.handle)) {
                        const strength = Math.min(1.2, 0.25 + vSpeed * 0.18 + hSpeed * 0.08)
                        pushImpulse(wx, wz, radius, strength)
                        areaTrackers.add(body.handle)
                    } else if (hSpeed >= WATER_IMPULSE_MIN_HSPEED || vSpeed >= WATER_IMPULSE_MIN_VSPEED) {
                        const strength = Math.min(0.45, hSpeed * 0.06 + vSpeed * 0.05)
                        pushImpulse(wx, wz, radius, strength)
                    }
                }
            }
            if (areaTrackers) {
                for (const handle of areaTrackers) {
                    if (!seenHandles.has(handle)) areaTrackers.delete(handle)
                }
                if (areaTrackers.size === 0) wakeTrackers.delete(area.id)
            }
        }
    }

    const rebuildPanelInfo = (): void => {
        panelInfo.length = 0
        for (const a of areas) {
            const badge = badgeOf(a.config.fields)
            panelInfo.push({
                id: a.id,
                type: TYPE,
                badgeLabel: badge.label,
                badgeColor: badge.color,
                rowText: a.rowText,
            })
        }
    }

    const refreshRowText = (area: Area): void => {
        area.rowText = formatRowText(area)
        area.emitter.emit('infoUpdate')
    }

    const add = (config: AreaConfig, x: number, y: number, z: number, quat?: {x: number; y: number; z: number; w: number}): Area => {
        const id = nextId++
        const mesh = createAreaMesh(config)
        mesh.position.set(x, y, z)
        if (quat) mesh.quaternion.set(quat.x, quat.y, quat.z, quat.w)
        scene.add(mesh)

        const q = quat ?? {x: 0, y: 0, z: 0, w: 1}
        const emitter = createEmitter<EntityEventMap>()
        const area: Area = {
            id,
            config: structuredClone(config),
            mesh,
            transform: {x, y, z, qx: q.x, qy: q.y, qz: q.z, qw: q.w},
            emitter,
            rowText: '',
            wireframe: undefined,
        }
        refreshRowText(area)
        emitter.on('infoUpdate', rebuildPanelInfo)
        areas.push(area)
        rebuildPanelInfo()
        return area
    }

    const spawnAt = (x: number, y: number, z: number): void => {
        add(DEFAULT_AREA_CONFIG, x, y, z)
    }

    const remove = (id: number): void => {
        const idx = areas.findIndex(a => a.id === id)
        if (idx === -1) return
        const area = areas[idx]
        const wasSelected = selectedId === id
        sourceEvents.emit('delete', id, wasSelected)
        if (wasSelected) select(undefined)
        cleanupWireframe(area)
        scene.remove(area.mesh)
        disposeAreaMesh(area.mesh)
        wakeTrackers.delete(id)
        areas.splice(idx, 1)
        rebuildPanelInfo()
    }

    const rebuildWireframe = (area: Area): void => {
        if (!area.wireframe) return
        cleanupWireframe(area)
        area.wireframe = createWireframe(area.mesh.geometry)
        area.mesh.add(area.wireframe)
    }

    const updateConfig = (id: number, partial: Partial<AreaConfig>): void => {
        const area = areas.find(a => a.id === id)
        if (!area) return
        const next: AreaConfig = {...area.config, ...partial}
        const shapeChanged = partial.shape !== undefined
        const materialChanged = partial.material !== undefined && partial.material !== area.config.material
        if (shapeChanged) {
            updateAreaGeometry(area.mesh, next.shape)
            rebuildWireframe(area)
        }
        if (materialChanged) {
            updateAreaMaterial(area.mesh, next.material, next.shape)
        }
        area.config = next
        refreshRowText(area)
    }

    const setPosition = (id: number, pos: {x: number; y: number; z: number}): void => {
        const area = areas.find(a => a.id === id)
        if (!area) return
        area.mesh.position.set(pos.x, pos.y, pos.z)
        area.transform.x = pos.x
        area.transform.y = pos.y
        area.transform.z = pos.z
        refreshRowText(area)
    }

    const setTransform = (id: number, pos: {x: number; y: number; z: number}, rotDeg: {x: number; y: number; z: number}): void => {
        const area = areas.find(a => a.id === id)
        if (!area) return
        area.mesh.position.set(pos.x, pos.y, pos.z)
        area.mesh.rotation.set(rotDeg.x * Math.PI / 180, rotDeg.y * Math.PI / 180, rotDeg.z * Math.PI / 180)
        area.transform.x = pos.x
        area.transform.y = pos.y
        area.transform.z = pos.z
        area.transform.qx = area.mesh.quaternion.x
        area.transform.qy = area.mesh.quaternion.y
        area.transform.qz = area.mesh.quaternion.z
        area.transform.qw = area.mesh.quaternion.w
        refreshRowText(area)
    }

    const updateTime: AreaEntityContext['updateTime'] = (time, offset) => {
        const t = time * 0.001
        originX = offset?.x ?? 0
        originZ = offset?.z ?? 0
        for (const area of areas) {
            const mat = area.mesh.material
            if (!(mat instanceof ShaderMaterial)) continue
            if (mat.uniforms.uTime) mat.uniforms.uTime.value = t
            mat.uniforms.uWorldOrigin?.value.set(originX, originZ)
        }
    }

    const drainWaveImpulses: AreaEntityContext['drainWaveImpulses'] = (out) => {
        const count = impulseCount
        for (let i = 0; i < count; i++) {
            const imp = impulsePool[i]
            let dst = out[i]
            if (!dst) {
                dst = {x: imp.x, z: imp.z, radius: imp.radius, strength: imp.strength}
                out[i] = dst
            } else {
                dst.x = imp.x
                dst.z = imp.z
                dst.radius = imp.radius
                dst.strength = imp.strength
            }
        }
        out.length = count
        impulseCount = 0
        return count
    }

    const shiftOrigin: AreaEntityContext['shiftOrigin'] = (dx, dz) => {
        originX -= dx
        originZ -= dz
    }

    const select = (id: number | undefined): Area | undefined => {
        if (selectedId !== undefined) {
            const prev = areas.find(a => a.id === selectedId)
            if (prev) cleanupWireframe(prev)
        }
        selectedId = id
        sourceEvents.emit('select', id)
        if (id !== undefined) {
            const area = areas.find(a => a.id === id)
            if (area) {
                const line = createWireframe(area.mesh.geometry)
                area.mesh.add(line)
                area.wireframe = line
                return area
            }
        }
        return undefined
    }

    const getSelected = (): Area | undefined => {
        if (selectedId === undefined) return undefined
        return areas.find(a => a.id === selectedId)
    }

    const getSelectedId = (): number | undefined => selectedId

    const syncPositions = (): void => {
        for (const area of areas) area.rowText = formatRowText(area)
        rebuildPanelInfo()
    }

    const preSync = (_dt: number, _time: number): void => {
        physicsUpdate()
    }

    const getRefractionMeshes = (): Mesh[] =>
        areas.filter(a => isWaterArea(a.config)).map(a => a.mesh)

    const sampleWaterSubmersion: AreaEntityContext['sampleWaterSubmersion'] = (x, y, z) => {
        let maxDepth = 0
        for (const area of areas) {
            if (!isWaterArea(area.config)) continue
            _sampleOffset.x = x - area.transform.x
            _sampleOffset.y = y - area.transform.y
            _sampleOffset.z = z - area.transform.z
            _sampleInvQuat.x = -area.transform.qx
            _sampleInvQuat.y = -area.transform.qy
            _sampleInvQuat.z = -area.transform.qz
            _sampleInvQuat.w = area.transform.qw
            quatVmult(_sampleLocal, _sampleInvQuat, _sampleOffset)
            const shape = area.config.shape
            let depth = 0
            if (shape.kind === 'box') {
                const hw = shape.width / 2
                const hh = shape.height / 2
                const hd = shape.depth / 2
                if (Math.abs(_sampleLocal.x) <= hw && Math.abs(_sampleLocal.y) <= hh && Math.abs(_sampleLocal.z) <= hd) {
                    depth = Math.max(0.01, hh - _sampleLocal.y)
                }
            } else if (shape.kind === 'sphere') {
                const r2 = shape.radius * shape.radius
                const d2 = _sampleLocal.x * _sampleLocal.x + _sampleLocal.y * _sampleLocal.y + _sampleLocal.z * _sampleLocal.z
                if (d2 <= r2) {
                    const topY = Math.sqrt(Math.max(0, r2 - _sampleLocal.x * _sampleLocal.x - _sampleLocal.z * _sampleLocal.z))
                    depth = Math.max(0.01, topY - _sampleLocal.y)
                }
            } else {
                const hh = shape.height / 2
                const r2 = shape.radius * shape.radius
                if (Math.abs(_sampleLocal.y) <= hh && _sampleLocal.x * _sampleLocal.x + _sampleLocal.z * _sampleLocal.z <= r2) {
                    depth = Math.max(0.01, hh - _sampleLocal.y)
                }
            }
            if (depth > maxDepth) maxDepth = depth
        }
        return maxDepth
    }

    const ctxWithoutPanel: Omit<AreaEntityContext, 'panel'> = {
        type: TYPE,
        events: sourceEvents,
        panelInfo,
        add,
        spawnAt,
        remove,
        select,
        getSelected,
        getSelectedId,
        getAll: () => areas,
        getEntityList: () => areas,
        getMeshes: () => areas.map(a => a.mesh),
        updateConfig,
        setPosition,
        setTransform,
        updateTime,
        shiftOrigin,
        getRefractionMeshes,
        sampleWaterSubmersion,
        drainWaveImpulses,
        syncPositions,
        preSync,
    }
    return {
        ...ctxWithoutPanel,
        panel: createAreaPanel(ctxWithoutPanel),
    }
}
