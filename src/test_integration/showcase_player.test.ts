import {expect, it, vi} from 'vitest'
import {nextTick} from 'vue'
import {translate} from '../i18n/index.ts'
import {setupItemEntities} from '../entity/item'
import {createItemModel} from '../modes/play/inventory_ui/silhouette.ts'
import {PLAYER_SPAWN_Z} from '../modes/showcase/constants.ts'
import {PerspectiveCamera, Scene} from 'three'
import RAPIER from '@dimforge/rapier3d-compat'
import {createInputRegistry} from '../input/registry.ts'
import {setupShowcasePlayer} from '../modes/showcase/player.ts'
import {createSharedWorld} from '../physics/world.ts'
import {FIXED_TIME_STEP} from '../physics/constants.ts'
import {setupCharacterEntities} from '../entity/character/physics/world.ts'
import {CLOSE_INTERACTION_REACH} from '../entity/interactable/constants.ts'
import {defaultInteractableConfig, INTERACTABLE_KINDS, setupInteractables} from '../entity/interactable'

it('展示玩家使用游玩控制器切换攻击模组、攻击和开箱，退出时释放输入与状态条', async () => {
    await RAPIER.init()
    const input = createInputRegistry()
    const events = new AbortController()
    const scene = new Scene()
    const shared = createSharedWorld()
    const canvas = document.createElement('canvas')
    try {
        const system = setupCharacterEntities(scene, shared)
        const objects = setupInteractables(scene, shared)
        const {id} = system.add({
            speed: 3.5, jumpHeight: 2, scale: 1, isPlayer: true, flightEnabled: true,
            equipment: {weapon: {main_hand: 'short_sword'}, armor: {}, limb: {}},
            tendency: {tendencyId: 'hostileExceptSelf'}, faction: 0, maxHealth: 100,
        }, 0, 0.6, PLAYER_SPAWN_Z)
        system.markPlayer(id)
        // 宝箱在负 Z 方向，近身交互检查角色朝向。
        system.setTransform(id, {x: 0, y: 0, z: PLAYER_SPAWN_Z}, {x: 0, y: 180, z: 0})
        const chest = defaultInteractableConfig('chest')
        objects.add(chest, 0, 0, PLAYER_SPAWN_Z - chest.size[2] / 2 - CLOSE_INTERACTION_REACH * 0.75, 0)
        const items = setupItemEntities(scene, shared, createItemModel)
        items.drop('material_stone', 3, 0, 0, PLAYER_SPAWN_Z - CLOSE_INTERACTION_REACH / 2)
        const pickup = vi.fn(() => true)
        items.setPickupHandler(pickup)
        const activateObject = vi.spyOn(objects, 'activateInteraction')
        const activateItem = vi.spyOn(items, 'activateInteraction')
        const opened = vi.fn()
        objects.setHooks({onOpenChest: opened})
        const controller = setupShowcasePlayer(
            {scene, camera: new PerspectiveCamera(), signal: events.signal},
            {domElement: canvas}, shared, system, objects, 10, items,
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
        await nextTick()
        const options = () => document.querySelectorAll('.interaction-prompt [role="option"]')
        expect(options()).toHaveLength(2)
        expect(options()[1].textContent).toContain(translate('interact.prompt.chest_open'))
        press('ArrowDown')
        await nextTick()
        expect(options()[1].getAttribute('aria-selected')).toBe('true')
        press('KeyF')
        tick(60)
        expect(opened).toHaveBeenCalledOnce()
        expect(activateItem).not.toHaveBeenCalled()
        canvas.dispatchEvent(new WheelEvent('wheel', {deltaY: -1, cancelable: true}))
        press('KeyF')
        tick(60)
        expect(pickup).toHaveBeenCalledWith('material_stone', 3)
        expect(activateObject).toHaveBeenCalledOnce()
        expect(items.getAll()).toHaveLength(0)
        await nextTick()
        expect(options()).toHaveLength(1)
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
        // 后方对象无法加入近身交互列表。
        for (const kind of INTERACTABLE_KINDS) {
            /* 梯子底端仅接受梯前开放侧交互，放在玩家后方时需朝向玩家（yawQuarter=2） */
            if (kind !== 'chest') objects.add(defaultInteractableConfig(kind), 0, 0, PLAYER_SPAWN_Z + 2, kind === 'ladder' ? 2 : 0)
        }
        tick()
        await nextTick()
        expect(options()).toHaveLength(1)
        events.abort()
        expect(document.querySelector('#player-hud')).toBeNull()
        canvas.dispatchEvent(new MouseEvent('mousedown', {button: 0}))
        expect(attack).toHaveBeenCalledTimes(2)
    } finally {
        events.abort()
        input.destroy()
        shared.eventQueue.free()
        shared.world.free()
    }
})
