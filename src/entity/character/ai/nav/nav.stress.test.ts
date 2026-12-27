import {beforeAll, expect, it, onTestFinished} from 'vitest'
import {BoxGeometry, Mesh, MeshBasicMaterial, Scene} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {createSharedWorld} from '../../../../physics/world.ts'
import {FIXED_TIME_STEP as FIXED_DT} from '../../../../physics/constants.ts'
import {setupCharacterEntities} from '../../physics/world.ts'
import {createNavSensor} from './sensor.ts'
import {createNavRunContext, processNav} from './machine.ts'
import {STUCK_ESCAPE_DURATION, STUCK_ESCAPE_MAX_RETRIES} from './constants.ts'

beforeAll(async () => { await RAPIER.init() })

it('角色持续被困时，逃逸跳跃耗尽重试预算后停止', () => {
    const shared = createSharedWorld()
    const system = setupCharacterEntities(new Scene(), shared)
    system.spawnAt(0, 0, 0)
    const entity = system.getAll()[0]
    const box = (x: number, y: number, w: number, h: number, d: number) => {
        const mesh = new Mesh(new BoxGeometry(w, h, d), new MeshBasicMaterial())
        mesh.position.set(x, y, 0)
        mesh.updateMatrixWorld()
        return mesh
    }
    const obstacle = box(1.5, 2, 3, 4, 3)
    const ground = box(0, -0.05, 30, 0.1, 30)
    onTestFinished(() => {
        for (const mesh of [obstacle, ground]) {
            mesh.geometry.dispose()
            mesh.material.dispose()
        }
        system.remove(entity.state.identity.id)
        shared.eventQueue.free()
        shared.world.free()
    })
    const sensor = createNavSensor(() => [obstacle], () => [ground], () => [])
    const navCtx = createNavRunContext(true)
    navCtx.config = {checkRadius: 0.5, checkDistance: 1.5, stuckTimeout: 2}
    processNav(FIXED_DT, navCtx, entity, sensor, 1, 0)
    expect(navCtx.state).toBe('stuck')
    /* 单次脉冲帧数上限 = 触发帧 + 0.5s 内逐帧递减帧数（浮点下最多 31 帧）+ 余量 */
    const perPulse = Math.ceil(STUCK_ESCAPE_DURATION / FIXED_DT) + 2

    /* 运行 10s（600 帧）：跳跃帧总数不得超过预算上限 × 单脉冲帧数 */
    let jumpFrames = 0
    for (let i = 0; i < 600; i++) {
        const r = processNav(FIXED_DT, navCtx, entity, sensor, 1, 0)
        if (r.jump) jumpFrames++
        expect(navCtx.state).toBe('stuck')
    }
    expect(jumpFrames).toBeGreaterThan(0)
    expect(jumpFrames).toBeLessThanOrEqual(STUCK_ESCAPE_MAX_RETRIES * perPulse)

    /* 预算耗尽后（最后 2 秒）不再输出跳跃，保持 stuck 待命输出 idle */
    let tailJumps = 0
    for (let i = 0; i < 120; i++) {
        const r = processNav(FIXED_DT, navCtx, entity, sensor, 1, 0)
        if (r.jump) tailJumps++
        expect(navCtx.state).toBe('stuck')
    }
    expect(tailJumps).toBe(0)
})
