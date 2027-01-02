import RAPIER from '@dimforge/rapier3d-compat'
import {Scene, type ShaderMaterial} from 'three'
import {beforeAll, describe, expect, it} from 'vitest'
import {createSharedWorld} from '../../../physics/world.ts'
import {createPhysicsEnv} from '../../../physics/env.ts'
import {createBodyEnvironment} from '../../../physics/environment.ts'
import type {WaterWaveImpulse} from '../../../render/water_wave_sim.ts'
import {setupAreas} from './world.ts'
import {DEFAULT_AREA_CONFIG} from '../validation.ts'

beforeAll(async () => { await RAPIER.init() })

describe('水体区域物理扰动与流速同步', () => {
    it('所有动态刚体入水与移动产生扰动，静止不刷屏，并同步风场流速到 uFlowVel', () => {
        const scene = new Scene()
        const shared = createSharedWorld()
        const physicsEnv = createPhysicsEnv()
        const boxBody = shared.world.createRigidBody(
            RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 0, 0),
        )
        shared.world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5), boxBody)
        const staticBody = shared.world.createRigidBody(
            RAPIER.RigidBodyDesc.fixed().setTranslation(1, 0, 0),
        )
        shared.world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5), staticBody)
        physicsEnv.bodyProviders.push(() => [boxBody, staticBody])
        const env = createBodyEnvironment()
        physicsEnv.registerEnvironmentProvider(() => env)

        const areas = setupAreas(scene, physicsEnv)
        const water = areas.add({
            ...DEFAULT_AREA_CONFIG,
            material: 'water',
            shape: {kind: 'box', width: 20, height: 4, depth: 20},
            fields: {wind: {speed: 4, dirX: 1, dirY: 0, dirZ: 0, drag: 1}},
        }, 0, 0, 0)
        const impulses: WaterWaveImpulse[] = []

        areas.updateTime(1000, {x: 100, z: 200})
        // 首次入水：仅动态刚体生成一条扰动，静态刚体不造波
        areas.preSync?.(1 / 60, 0)
        expect(areas.drainWaveImpulses(impulses)).toBe(1)
        expect(impulses[0].x).toBeCloseTo(100)
        expect(impulses[0].z).toBeCloseTo(200)
        const flow = (water.mesh.material as ShaderMaterial).uniforms.uFlowVel.value as {x: number; y: number}
        expect(flow.x).toBeCloseTo(1)
        expect(flow.y).toBeCloseTo(0)

        // 静止时不再产生扰动
        areas.preSync?.(1 / 60, 0)
        expect(areas.drainWaveImpulses(impulses)).toBe(0)

        // 移动时持续产生尾迹扰动
        boxBody.setLinvel({x: 3, y: 0, z: 0}, true)
        areas.preSync?.(1 / 60, 0)
        expect(areas.drainWaveImpulses(impulses)).toBe(1)
        expect(impulses[0].strength).toBeGreaterThan(0)

        // 换原点保持世界坐标连续
        areas.shiftOrigin(-50, 0)
        boxBody.setTranslation({x: -50, y: 0, z: 0}, true)
        boxBody.setLinvel({x: 2, y: 0, z: 0}, true)
        shared.world.propagateModifiedBodyPositionsToColliders()
        areas.setPosition(water.id, {x: -50, y: 0, z: 0})
        areas.preSync?.(1 / 60, 0)
        expect(areas.drainWaveImpulses(impulses)).toBe(1)
        expect(impulses[0].x).toBeCloseTo(100)

        shared.eventQueue.free()
        shared.world.free()
    })

    it('静止站在两个重叠水体区域交界处仅各发一次入水扰动', () => {
        const scene = new Scene()
        const shared = createSharedWorld()
        const physicsEnv = createPhysicsEnv()
        const body = shared.world.createRigidBody(
            RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 0, 0),
        )
        shared.world.createCollider(RAPIER.ColliderDesc.ball(0.4), body)
        physicsEnv.bodyProviders.push(() => [body])
        const env = createBodyEnvironment()
        physicsEnv.registerEnvironmentProvider(() => env)

        const areas = setupAreas(scene, physicsEnv)
        areas.add({...DEFAULT_AREA_CONFIG, material: 'water', shape: {kind: 'box', width: 10, height: 4, depth: 10}}, -2, 0, 0)
        areas.add({...DEFAULT_AREA_CONFIG, material: 'water', shape: {kind: 'box', width: 10, height: 4, depth: 10}}, 2, 0, 0)
        const impulses: WaterWaveImpulse[] = []

        areas.preSync?.(1 / 60, 0)
        expect(areas.drainWaveImpulses(impulses)).toBe(2)

        areas.preSync?.(1 / 60, 0)
        areas.preSync?.(1 / 60, 0)
        expect(areas.drainWaveImpulses(impulses)).toBe(0)

        shared.eventQueue.free()
        shared.world.free()
    })

    it('sampleWaterSubmersion 支持盒/球/柱/旋转水体，忽略非水体与区域外点', () => {
        const scene = new Scene()
        const shared = createSharedWorld()
        const physicsEnv = createPhysicsEnv()
        const areas = setupAreas(scene, physicsEnv)

        areas.add({...DEFAULT_AREA_CONFIG, material: 'water', shape: {kind: 'box', width: 4, height: 4, depth: 4}}, 0, 0, 0)
        expect(areas.sampleWaterSubmersion(0, 0, 0)).toBeCloseTo(2)
        expect(areas.sampleWaterSubmersion(0, 2.1, 0)).toBe(0)

        areas.add({...DEFAULT_AREA_CONFIG, material: 'water', shape: {kind: 'sphere', radius: 2}}, 10, 0, 0)
        expect(areas.sampleWaterSubmersion(10, 0, 0)).toBeCloseTo(2)
        expect(areas.sampleWaterSubmersion(12.5, 0, 0)).toBe(0)

        areas.add({...DEFAULT_AREA_CONFIG, material: 'water', shape: {kind: 'cylinder', radius: 2, height: 4}}, 20, 0, 0)
        expect(areas.sampleWaterSubmersion(20, -1, 0)).toBeCloseTo(3)
        expect(areas.sampleWaterSubmersion(22.5, 0, 0)).toBe(0)

        const rotated = areas.add({...DEFAULT_AREA_CONFIG, material: 'water', shape: {kind: 'box', width: 6, height: 2, depth: 2}}, 30, 0, 0)
        areas.setTransform(rotated.id, {x: 30, y: 0, z: 0}, {x: 0, y: 90, z: 0})
        // 旋转 90° 后局部 X 沿世界 Z 延伸至 ±3
        expect(areas.sampleWaterSubmersion(30, 0, 2.5)).toBeCloseTo(1)
        expect(areas.sampleWaterSubmersion(32.5, 0, 0)).toBe(0)

        areas.add({...DEFAULT_AREA_CONFIG, material: 'air', shape: {kind: 'box', width: 4, height: 4, depth: 4}}, 40, 0, 0)
        expect(areas.sampleWaterSubmersion(40, 0, 0)).toBe(0)

        shared.eventQueue.free()
        shared.world.free()
    })
})
