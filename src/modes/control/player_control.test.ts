import {describe, it, expect, vi, beforeEach} from 'vitest'
import {PerspectiveCamera, Vector3} from 'three'
import {createInputRegistry, getInputRegistry} from '../../input/registry.ts'
import {DEFAULT_BINDINGS} from '../../input/constants.ts'
import {INPUT_ACTIONS, MOUSE_ACTIONS_BY_MODE, type BindingsMap} from '../../input/types.ts'
import RAPIER from '@dimforge/rapier3d-compat'
import {createCameraCollisionResolver} from '../../physics/camera_collision.ts'
import {createSharedWorld} from '../../physics/world.ts'
import {createFixedStepStepper} from '../../physics/fixed_step.ts'
import {categoryCollisionGroups} from '../../physics/collision_category.ts'
import {BUILDING_COLLISION_GROUP, BUILDING_COLLISION_MASK, FIXED_TIME_STEP} from '../../physics/constants.ts'
import {ORBIT_SENSITIVITY} from '../constants.ts'
import {FRAMING} from './constants.ts'
import {createPlayerControl} from './player_control.ts'

/** 构造带像素位移的 mousemove（happy-dom 的 MouseEvent 不支持 movementX/Y 初始化） */
const moveEvent = (x: number, y: number): MouseEvent => {
    const e = new MouseEvent('mousemove', {bubbles: true})
    Object.defineProperty(e, 'movementX', {value: x})
    Object.defineProperty(e, 'movementY', {value: y})
    return e
}

/** 将「锁定目标」改绑到 KeyQ（克隆默认绑定后覆盖） */
const bindLockTargetToKeyQ = (): void => {
    const bindings = {} as BindingsMap
    for (const action of INPUT_ACTIONS) {
        bindings[action] = DEFAULT_BINDINGS[action].map(combo => [...combo])
    }
    bindings.lock_target = [['KeyQ']]
    getInputRegistry().setBindings(bindings)
}

const press = (code: string): void => { window.dispatchEvent(new KeyboardEvent('keydown', {code})) }
const release = (code: string): void => { window.dispatchEvent(new KeyboardEvent('keyup', {code})) }

type MoveFn = (dx: number, dz: number, jump: boolean, forwardX: number, forwardZ: number, roll: boolean, swimLift: number, sprint: boolean, fly: boolean, flyLift: number) => void

const baseOptions = (move: MoveFn) => ({
    getTarget: () => new Vector3(0, 0.5, 0),
    move,
    pointerActions: MOUSE_ACTIONS_BY_MODE.play,
})

describe('玩家主控：相机与移动', () => {
    beforeEach(() => {
        localStorage.clear()
        createInputRegistry()
    })

    it('触屏翻滚、锁定与切换模组各消费一次，升降可保持、加速和取消', () => {
        const move = vi.fn<MoveFn>()
        const cycleAttackModule = vi.fn(), onToggle = vi.fn()
        const control = createPlayerControl(new PerspectiveCamera(), document.createElement('div'), {
            ...baseOptions(move), cycleAttackModule,
            lock: {onToggle, getAimPoint: () => undefined, onOrbit: vi.fn()},
        })
        const pad = control.touch
        pad.tap('roll')
        pad.tap('cycle_attack_module')
        pad.tap('lock_target')
        control.move()
        control.update(1 / 60)
        control.move()
        control.update(1 / 60)
        expect(move.mock.calls.map(call => call[5])).toEqual([true, false])
        expect(cycleAttackModule).toHaveBeenCalledTimes(1)
        expect(onToggle).toHaveBeenCalledTimes(1)

        pad.lift = 1
        pad.sprint = true
        control.move()
        control.move()
        pad.lift = -1
        control.move()
        pad.tap('roll')
        pad.tap('cycle_attack_module')
        pad.tap('lock_target')
        pad.reset()
        control.move()
        control.update(1 / 60)
        const vertical = move.mock.calls.slice(2).map(([, , , , , roll, swimLift, sprint, , flyLift]) =>
            ({roll, swimLift, sprint, flyLift}))
        expect(vertical).toEqual([1, 1, -1, 0].map(lift => ({
            roll: false, swimLift: lift, sprint: lift !== 0, flyLift: lift,
        })))
        expect(cycleAttackModule).toHaveBeenCalledTimes(1)
        expect(onToggle).toHaveBeenCalledTimes(1)
    })

    it('同帧双击跳跃只触发一次飞行切换', () => {
        const move = vi.fn<MoveFn>()
        const control = createPlayerControl(new PerspectiveCamera(), document.createElement('div'), baseOptions(move))
        control.touch.jump()
        control.touch.jump()
        control.move()
        control.move()
        expect(move.mock.calls.map(call => call[8])).toEqual([true, false])
    })

    it('摇杆保持连续方向，跳跃只消费一次，清理触控不会触发翻滚或释放攻击', () => {
        const move = vi.fn<MoveFn>()
        const attack = vi.fn(), cancel = vi.fn()
        const control = createPlayerControl(new PerspectiveCamera(), document.createElement('div'), {
            ...baseOptions(move), initialYaw: 0, getHeight: () => 2,
            combat: {onHeavyAttack: attack, onLightAttack: vi.fn(), onHeavyAttackCancel: cancel},
        })
        const pad = control.touch
        pad.move(0.3, -0.8)
        pad.sprint = true
        pad.jump()
        pad.start('heavy', 2)
        pad.finish(1, false)
        control.move()
        control.move()
        const [first, second] = move.mock.calls
        expect(first[0] / -first[1]).toBeCloseTo(0.3 / 0.8)
        expect(first[2]).toBe(true)
        expect(second[2]).toBe(false)
        expect(second[7]).toBe(true)
        pad.reset()
        pad.finish(2, false)
        control.move()
        const [dx, dz, , , , roll, , sprint] = move.mock.calls[2]
        expect(Math.hypot(dx, dz)).toBe(0)
        expect(roll || sprint).toBe(false)
        expect(cancel).toHaveBeenCalledTimes(1)
        expect(attack).not.toHaveBeenCalled()
        pad.start('heavy', 3)
        pad.finish(3, false)
        pad.finish(3, true)
        expect(attack).toHaveBeenCalledTimes(1)
        expect(cancel).toHaveBeenCalledTimes(1)
    })

    it('拖拽超过点击阈值后才解除锁定（攻击点击抖动不解除）', () => {
        const element = document.createElement('div')
        const onOrbit = vi.fn()
        const control = createPlayerControl(new PerspectiveCamera(), element, {
            ...baseOptions(vi.fn<MoveFn>()),
            lock: {onToggle: vi.fn(), getAimPoint: () => undefined, onOrbit},
        })

        element.dispatchEvent(new MouseEvent('mousedown', {button: 0, bubbles: true, cancelable: true}))
        window.dispatchEvent(moveEvent(1, 0))
        expect(onOrbit).not.toHaveBeenCalled()

        window.dispatchEvent(moveEvent(5, 0))
        expect(onOrbit).toHaveBeenCalledTimes(1)

        window.dispatchEvent(new MouseEvent('mouseup', {button: 0, bubbles: true}))
        control.update(1 / 60)
    })

    it('「锁定目标」改绑键盘后按下触发切换', () => {
        const onToggle = vi.fn()
        const control = createPlayerControl(new PerspectiveCamera(), document.createElement('div'), {
            ...baseOptions(vi.fn<MoveFn>()),
            lock: {onToggle, getAimPoint: () => undefined, onOrbit: vi.fn()},
        })
        bindLockTargetToKeyQ()

        press('KeyQ')
        control.update(1 / 60)
        expect(onToggle).toHaveBeenCalledTimes(1)
    })

    it('按住空格只发一次跳跃或蹬水指令，长按 Z 则持续上浮', () => {
        const move = vi.fn<MoveFn>()
        const control = createPlayerControl(new PerspectiveCamera(), document.createElement('div'), baseOptions(move))
        const finishFrame = getInputRegistry().getUpdater()
        press('Space')
        control.move()
        expect(move.mock.calls.at(-1)?.[2]).toBe(true)
        finishFrame()
        window.dispatchEvent(new KeyboardEvent('keydown', {code: 'Space', repeat: true}))
        control.move()
        expect(move.mock.calls.at(-1)?.[2]).toBe(false)
        release('Space')
        press('Space')
        control.move()
        expect(move.mock.calls.at(-1)?.[2]).toBe(true)
        release('Space')
        press('KeyZ')
        control.move()
        expect(move.mock.calls.at(-1)?.[6]).toBe(1)
        finishFrame()
        control.move()
        expect(move.mock.calls.at(-1)?.[6]).toBe(1)
        release('KeyZ')
    })

    it.each([-1, 0, 1])('镜头俯仰 %i 时前后游动保持水平，升降仅由 Z / X 控制', initialPitch => {
        const move = vi.fn<MoveFn>()
        const control = createPlayerControl(new PerspectiveCamera(), document.createElement('div'), {
            ...baseOptions(move), initialPitch,
        })
        const lift = (): number | undefined => {
            control.move()
            return move.mock.calls.at(-1)?.[6]
        }
        press('KeyW')
        expect(lift()).toBe(0)
        expect(move.mock.calls.at(-1)?.[1]).toBeCloseTo(1)
        press('KeyZ')
        expect(lift()).toBe(1)
        press('KeyX')
        expect(lift()).toBe(0)
        release('KeyZ')
        expect(lift()).toBe(-1)
        release('KeyX')
        release('KeyW')
        press('KeyS')
        expect(lift()).toBe(0)
        expect(move.mock.calls.at(-1)?.[1]).toBeCloseTo(-1)
        release('KeyS')
    })

    it('move() 将 WASD 合成相机水平方向并输出翻滚边沿', () => {
        const move = vi.fn<MoveFn>()
        const control = createPlayerControl(new PerspectiveCamera(), document.createElement('div'), baseOptions(move))

        press('KeyW')
        control.move()
        release('KeyW')
        const first = move.mock.calls[0]
        /* 默认 yaw=π：水平前向 = (-sin π, -cos π) = (0, 1) */
        expect(first[3]).toBeCloseTo(0)
        expect(first[4]).toBeCloseTo(1)
        expect(first[5]).toBe(false)

        /* Shift（roll 动作）短按：松开时才触发翻滚 */
        press('ShiftLeft')
        control.move()
        expect(move.mock.calls.at(-1)?.[5]).toBe(false)
        expect(move.mock.calls.at(-1)?.[7]).toBe(false)
        release('ShiftLeft')
        control.move()
        expect(move.mock.calls.at(-1)?.[5]).toBe(true)
        expect(move.mock.calls.at(-1)?.[7]).toBe(false)
    })

    it('长按翻滚键只进入跑步，不会触发翻滚；松开停止跑步', () => {
        let now = 0
        const nowSpy = vi.spyOn(performance, 'now').mockImplementation(() => now)
        const move = vi.fn<MoveFn>()
        const control = createPlayerControl(new PerspectiveCamera(), document.createElement('div'), baseOptions(move))

        press('KeyW')
        press('ShiftLeft')
        control.move()
        expect(move.mock.calls.at(-1)?.[5]).toBe(false)
        expect(move.mock.calls.at(-1)?.[7]).toBe(false)

        now = 350
        control.move()
        expect(move.mock.calls.at(-1)?.[5]).toBe(false)
        expect(move.mock.calls.at(-1)?.[7]).toBe(true)

        release('ShiftLeft')
        control.move()
        expect(move.mock.calls.at(-1)?.[5]).toBe(false)
        expect(move.mock.calls.at(-1)?.[7]).toBe(false)
        nowSpy.mockRestore()
    })

    it('聚焦接口：focusTo / isFocused 切换，Esc 取消聚焦并回归原观察距离', () => {
        const camera = new PerspectiveCamera()
        const target = new Vector3(0, 0.5, 0)
        const control = createPlayerControl(camera, document.createElement('div'), {
            getTarget: () => target,
            move: vi.fn<MoveFn>(),
            pointerActions: MOUSE_ACTIONS_BY_MODE.play,
        })

        control.update(1 / 60)
        const initialDistance = camera.position.distanceTo(target)

        expect(control.isFocused()).toBe(false)
        const focus = new Vector3(20, 1, 20)
        control.focusTo(focus, 3)
        expect(control.isFocused()).toBe(true)
        for (let i = 0; i < 180; i++) control.update(1 / 60)
        /* 聚焦收敛：相机贴近聚焦点、距离收敛到聚焦距离 */
        expect(camera.position.distanceTo(focus)).toBeCloseTo(3, 1)

        /* Esc 取消聚焦：目标回到玩家、观察距离平滑回归初始值 */
        window.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', code: 'Escape'}))
        expect(control.isFocused()).toBe(false)
        for (let i = 0; i < 300; i++) control.update(1 / 60)
        expect(camera.position.distanceTo(target)).toBeCloseTo(initialDistance, 1)
    })

    it('主控构图按画面比例偏移，缩放与宽高比改变后保持锚点，退出时恢复居中', () => {
        const camera = new PerspectiveCamera(60, 16 / 9)
        const element = document.createElement('div')
        const abort = new AbortController()
        const options = baseOptions(vi.fn<MoveFn>())
        const target = options.getTarget()
        const control = createPlayerControl(camera, element, {
            ...options, signal: abort.signal, getHeight: () => 1, isEngaged: () => true,
        })
        const project = () => {
            camera.updateMatrixWorld()
            return target.clone().project(camera)
        }
        try {
            for (const aspect of [16 / 9, 4 / 3, 9 / 16]) {
                camera.aspect = aspect
                camera.updateProjectionMatrix()
                control.update(1)
                const point = project()
                expect(point.x / 2).toBeCloseTo(FRAMING.offsetX)
                expect(-point.y / 2).toBeCloseTo(FRAMING.offsetY)
            }
        } finally {
            abort.abort()
        }
        expect(project().x).toBeCloseTo(0)
        expect(project().y).toBeCloseTo(0)
    })

    it('物理避障：退入障碍高速平滑拉近且保留最小距离 0.9m、离开遮挡防抖限速恢复且不改写逻辑缩放距离', () => {
        const camera = new PerspectiveCamera()
        const target = new Vector3(0, 0.5, 0)
        let allowedDistance = 6
        const control = createPlayerControl(camera, document.createElement('div'), {
            getTarget: () => target,
            move: vi.fn<MoveFn>(),
            pointerActions: MOUSE_ACTIONS_BY_MODE.play,
            initialDistance: 6,
            resolveCameraDistance: (_px, _py, _pz, _dx, _dy, _dz, maxDist) => Math.min(maxDist, allowedDistance),
        })

        control.update(1 / 60)
        expect(camera.position.distanceTo(target)).toBeCloseTo(6, 3)

        /* 角色退入障碍：高速平滑拉近（单帧不瞬跳到 1.5m，多帧后收敛到 1.5m） */
        allowedDistance = 1.5
        control.update(1 / 60)
        const firstPullDist = camera.position.distanceTo(target)
        expect(firstPullDist).toBeLessThan(6)
        expect(firstPullDist).toBeGreaterThan(1.5)
        for (let i = 0; i < 30; i++) control.update(1 / 60)
        expect(camera.position.distanceTo(target)).toBeCloseTo(1.5, 2)

        /* 墙角边缘短暂脱离遮挡（防抖延迟内）不立即抽搐回弹 */
        allowedDistance = 6
        control.update(1 / 60)
        control.update(1 / 60)
        expect(camera.position.distanceTo(target)).toBeCloseTo(1.5, 1)

        /* 持续脱离遮挡超过延迟后限速平滑拉远，最终恢复到原始 6m */
        for (let i = 0; i < 15; i++) control.update(1 / 60)
        const midDist = camera.position.distanceTo(target)
        expect(midDist).toBeGreaterThan(1.5)
        expect(midDist).toBeLessThan(6)
        for (let i = 0; i < 120; i++) control.update(1 / 60)
        expect(camera.position.distanceTo(target)).toBeCloseTo(6, 2)

        /* 极近障碍（<0.9m）：始终保留最小安全距离 0.9m，绝不钻进角色体内 */
        allowedDistance = 0.1
        for (let i = 0; i < 40; i++) control.update(1 / 60)
        expect(camera.position.distanceTo(target)).toBeCloseTo(0.9, 2)

        /* focusTo 聚焦不触发防穿模截断 */
        allowedDistance = 0.5
        control.focusTo(new Vector3(10, 1, 10), 4)
        for (let i = 0; i < 120; i++) control.update(1 / 60)
        expect(camera.position.distanceTo(new Vector3(10, 1, 10))).toBeCloseTo(4, 1)
    })

    it('快速环绕不能穿越建筑薄墙，持续拖动不缩距，反向可立即离墙', async () => {
        await RAPIER.init()
        const shared = createSharedWorld()
        const abort = new AbortController()
        try {
            const camera = new PerspectiveCamera()
            const element = document.createElement('div')
            const target = new Vector3(0, 0.5, 0)
            const radius = 4
            const wallX = 2
            shared.world.createCollider(RAPIER.ColliderDesc.cuboid(0.05, 2, 1)
                .setTranslation(wallX, target.y, 3.5)
                .setCollisionGroups(categoryCollisionGroups(BUILDING_COLLISION_GROUP, BUILDING_COLLISION_MASK, 'building')))
            createFixedStepStepper(shared, [])(FIXED_TIME_STEP, 0)
            const control = createPlayerControl(camera, element, {
                ...baseOptions(vi.fn<MoveFn>()),
                signal: abort.signal,
                initialYaw: 0, initialPitch: 0, initialDistance: radius,
                resolveOrbitTravel: createCameraCollisionResolver(shared, {obstacles: 'building'}),
            })
            control.update(FIXED_TIME_STEP)
            element.dispatchEvent(new MouseEvent('mousedown', {button: 0, bubbles: true, cancelable: true}))
            for (let i = 0; i < 3; i++) {
                window.dispatchEvent(moveEvent(-Math.PI / 2 / ORBIT_SENSITIVITY, 0))
                control.update(FIXED_TIME_STEP)
                expect(camera.position.x).toBeGreaterThan(0)
                expect(camera.position.x).toBeLessThan(wallX)
                expect(camera.position.distanceTo(target)).toBeCloseTo(radius)
            }
            const blocked = camera.position.x
            window.dispatchEvent(moveEvent(50, 0))
            control.update(FIXED_TIME_STEP)
            expect(camera.position.x).toBeLessThan(blocked)
        } finally {
            abort.abort()
            shared.world.free()
        }
    })

    it('贴墙旋转：近墙（<0.9m）拦截不缩放且保持俯仰自由，中距窄廊继续用力拖拽缓慢缩近转身', () => {
        const camera = new PerspectiveCamera()
        const element = document.createElement('div')
        const target = new Vector3(0, 0.5, 0)
        /* 墙位于 yaw < Math.PI - 0.1 方向：返回 safeDist */
        let wallSafeDist = 0.3
        const resolve = (_px: number, _py: number, _pz: number, dx: number, _dy: number, dz: number, maxDist: number): number => {
            const rayYaw = Math.atan2(dx, dz)
            const normalized = Math.atan2(Math.sin(rayYaw), Math.cos(rayYaw))
            return normalized > 0 && normalized < Math.PI - 0.1 ? Math.min(maxDist, wallSafeDist) : maxDist
        }
        const control = createPlayerControl(camera, element, {
            getTarget: () => target,
            move: vi.fn<MoveFn>(),
            pointerActions: MOUSE_ACTIONS_BY_MODE.play,
            initialYaw: Math.PI,
            initialPitch: 0.2,
            initialDistance: 6,
            resolveCameraDistance: resolve,
        })
        control.update(1 / 60)

        /* 1. 近墙（0.3m < 0.9m）：向墙方向拖拽被拦在墙边，距离仍维持 6m；俯仰仍可自由调整 */
        element.dispatchEvent(new MouseEvent('mousedown', {button: 0, bubbles: true, cancelable: true}))
        window.dispatchEvent(moveEvent(80, 10))
        control.update(1 / 60)
        const blockedYaw = control.getYaw()
        expect(blockedYaw).toBeGreaterThanOrEqual(Math.PI - 0.105)
        expect(camera.position.distanceTo(target)).toBeCloseTo(6, 2)

        /* 反向远离墙体立刻可转 */
        window.dispatchEvent(moveEvent(-20, 0))
        control.update(1 / 60)
        expect(control.getYaw()).toBeGreaterThan(blockedYaw)
        window.dispatchEvent(new MouseEvent('mouseup', {button: 0, bubbles: true}))

        /* 2. 中距窄廊（3.0m >= 0.9m）：轻拖停在墙边不缩近；继续用力拖拽超过阈值后缓慢缩近到墙内可用距离 */
        wallSafeDist = 3.0
        element.dispatchEvent(new MouseEvent('mousedown', {button: 0, bubbles: true, cancelable: true}))
        window.dispatchEvent(moveEvent(60, 0))
        control.update(1 / 60)
        const distBeforePush = camera.position.distanceTo(target)
        expect(distBeforePush).toBeGreaterThan(5.5)

        /* 持续大幅度往墙内推，触发缓慢缩近（但绝不瞬跳到 3.0m 以下） */
        for (let i = 0; i < 6; i++) window.dispatchEvent(moveEvent(25, 0))
        control.update(1 / 60)
        const distAfterPush = camera.position.distanceTo(target)
        expect(distAfterPush).toBeLessThan(distBeforePush)
        expect(distAfterPush).toBeGreaterThanOrEqual(0.9)
        window.dispatchEvent(new MouseEvent('mouseup', {button: 0, bubbles: true}))
    })
})
