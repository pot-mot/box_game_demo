import {expect, it, vi} from 'vitest'
import {PerspectiveCamera, Scene} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {createInputRegistry} from '../input/registry.ts'
import {setupShowcasePlayer} from '../modes/showcase/player.ts'
import {createSharedWorld} from '../physics/world.ts'
import {FIXED_TIME_STEP} from '../physics/constants.ts'
import {setupCharacterEntities} from '../entity/character/physics/world.ts'
import {defaultInteractableConfig, setupInteractables} from '../entity/interactable'

it('展示玩家使用游玩控制器切换攻击模组、攻击和开箱，退出时释放输入与状态条', async () => {
    await RAPIER.init()
    const input = createInputRegistry()
    const events = new AbortController()
    const scene = new Scene()
    const shared = createSharedWorld()
    const canvas = document.createElement('canvas')
    const original = HTMLCanvasElement.prototype.getContext
    // 测试环境缺少二维纹理上下文，仅替代绘图接口。
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
        configurable: true, value: () => new Proxy({}, {
            get: (_, key) => key === 'createLinearGradient' || key === 'createRadialGradient'
                ? () => ({addColorStop: vi.fn()}) : vi.fn(),
        }),
    })
    try {
        const system = setupCharacterEntities(scene, shared)
        const objects = setupInteractables(scene, shared)
        const {id} = system.add({
            speed: 3.5, jumpHeight: 2, scale: 1, isPlayer: true, flightEnabled: true,
            equipment: {weapon: {main_hand: 'short_sword'}, armor: {}, limb: {}},
            tendency: {tendencyId: 'hostileExceptSelf'}, faction: 0, maxHealth: 100,
        }, 0, 0.6, 1.4)
        system.markPlayer(id)
        objects.add(defaultInteractableConfig('chest'), 0, 0, 0, 0)
        const opened = vi.fn()
        objects.setHooks({onOpenChest: opened})
        const controller = setupShowcasePlayer(
            {scene, camera: new PerspectiveCamera(), signal: events.signal},
            {domElement: canvas}, shared, system, objects, 10,
        )
        const tick = (frames = 1) => {
            for (let i = 0; i < frames; i++) {
                controller.update(FIXED_TIME_STEP)
                input.getUpdater()()
            }
        }
        const press = (code: string) => {
            window.dispatchEvent(new KeyboardEvent('keydown', {code}))
            tick()
            window.dispatchEvent(new KeyboardEvent('keyup', {code}))
        }
        tick(30)
        const state = system.getPlayerCharacter()!.state
        const first = state.combat.attackModule
        press('ControlLeft')
        expect(state.combat.attackModule).not.toBe(first)
        expect(controller.moduleKey.value).toBe(state.combat.attackModules.get(state.combat.attackModule)?.def.nameKey)
        press('KeyF')
        tick(60)
        expect(opened).toHaveBeenCalledOnce()
        const cancelled = vi.spyOn(system, 'cancelPlayerAttackHold')
        canvas.dispatchEvent(new MouseEvent('mousedown', {button: 0}))
        const focused = new MouseEvent('mouseup', {button: 0, cancelable: true})
        focused.preventDefault()
        window.dispatchEvent(focused)
        expect(cancelled).toHaveBeenCalledWith('light')
        const attack = vi.spyOn(system, 'beginPlayerAttackHold')
        for (const button of [0, 2]) {
            canvas.dispatchEvent(new MouseEvent('mousedown', {button}))
            window.dispatchEvent(new MouseEvent('mouseup', {button}))
            tick()
        }
        expect(attack.mock.calls).toEqual([['light'], ['heavy']])
        expect(document.querySelector('#player-hud')).not.toBeNull()
        events.abort()
        expect(document.querySelector('#player-hud')).toBeNull()
        canvas.dispatchEvent(new MouseEvent('mousedown', {button: 0}))
        expect(attack).toHaveBeenCalledTimes(2)
    } finally {
        events.abort()
        input.destroy()
        shared.eventQueue.free()
        shared.world.free()
        Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {value: original, configurable: true, writable: true})
    }
})
