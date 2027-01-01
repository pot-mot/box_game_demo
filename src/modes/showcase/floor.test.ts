import RAPIER from '@dimforge/rapier3d-compat'
import {Box3, Object3D, Scene, Vector3} from 'three'
import {beforeAll, expect, it} from 'vitest'
import {findWeaponPreset} from '../../character/weapon/catalog.ts'
import {createShowcaseActor} from './actor.ts'
import {FIXED_TIME_STEP} from '../../physics/constants.ts'
import {createFixedStepStepper} from '../../physics/fixed_step.ts'
import {createSupportProbe} from '../../physics/raycast.ts'
import {createSharedWorld} from '../../physics/world.ts'
import {FOCUS_FLOOR} from './constants.ts'
import {createFloorBody, duelFloorHeight, duelFloorSize, placeFloor} from './floor.ts'

beforeAll(async () => { await RAPIER.init() })

it('聚焦与对照场的支撑探测命中可见坡面，下坡侧不被默认水平地面遮挡', () => {
    const shared = createSharedWorld()
    try {
        const floor = new Object3D()
        const step = createFixedStepStepper(shared, [])
        const distance = FOCUS_FLOOR.size / 4
        const tilt = 20
        const sync = createFloorBody(shared, duelFloorSize(distance, tilt))
        const probe = createSupportProbe(shared)
        for (const yaw of [0, 45, 180]) {
            placeFloor(floor, tilt, yaw, 3, 4)
            sync(floor)
            step(FIXED_TIME_STEP, 0)
            const hit = probe(3, 1, 4 + distance, 2)
            expect(hit?.pointY).toBeCloseTo(duelFloorHeight(distance, tilt, yaw))
            const point = floor.worldToLocal(new Vector3(3, hit!.pointY, 4 + distance))
            expect(point.y).toBeCloseTo(FOCUS_FLOOR.thickness / 2)
        }
    } finally {
        shared.eventQueue.free()
        shared.world.free()
    }
})

it('聚焦坡面时，基础动作时间轴回退、暂停和单步与连续采样一致', () => {
    const shared = createSharedWorld()
    const actor = createShowcaseActor({
        id: 1, x: 0, z: 0, scene: new Scene(), faction: 0,
        weapon: findWeaponPreset('long_sword')!, attackModule: 'one_handed', weaponName: '',
    })
    const snapshot = () => {
        const values: number[] = []
        actor.anchor.updateMatrixWorld(true)
        actor.anchor.traverse(node => values.push(...node.matrixWorld.elements))
        return values
    }
    try {
        const floor = new Object3D()
        placeFloor(floor, 15, 45, 0, 0)
        createFloorBody(shared, FOCUS_FLOOR.size)(floor)
        createFixedStepStepper(shared, [])(FIXED_TIME_STEP, 0)
        actor.setGroundingWorld?.(shared)
        actor.setAction?.('walking')
        for (let i = 0; i < 8; i++) actor.update(FIXED_TIME_STEP)
        const time = actor.status().timeline!.time
        const expected = snapshot()
        actor.update(FIXED_TIME_STEP)
        const next = snapshot()
        actor.seekAction?.(time)
        expect(snapshot()).toEqual(expected)
        actor.update(0)
        expect(snapshot()).toEqual(expected)
        actor.update(FIXED_TIME_STEP)
        expect(snapshot()).toEqual(next)
    } finally {
        actor.dispose()
        shared.eventQueue.free()
        shared.world.free()
    }
})

it('平地聚焦启用贴地后，人形脚底保持在地板上表面', () => {
    const shared = createSharedWorld()
    const actor = createShowcaseActor({
        id: 1, x: 0, z: 0, scene: new Scene(), faction: 0,
        weapon: findWeaponPreset('long_sword')!, attackModule: 'one_handed', weaponName: '',
    })
    try {
        const floor = new Object3D()
        placeFloor(floor, 0, 0, 0, 0)
        createFloorBody(shared, FOCUS_FLOOR.size)(floor)
        createFixedStepStepper(shared, [])(FIXED_TIME_STEP, 0)
        actor.setGroundingWorld?.(shared)
        for (let i = 0; i < 15; i++) actor.update(FIXED_TIME_STEP)
        actor.anchor.updateMatrixWorld(true)
        expect(new Box3().setFromObject(actor.anchor).min.y).toBeCloseTo(0, 3)
    } finally {
        actor.dispose()
        shared.eventQueue.free()
        shared.world.free()
    }
})
