import {describe, it, expect, beforeEach, vi} from 'vitest'
import {nextTick} from 'vue'
import {DEFAULT_BINDINGS} from '../../../input/constants.ts'
import {PerspectiveCamera} from 'three'
import {createInputRegistry} from '../../../input/registry.ts'
import {FIXED_TIME_STEP} from '../../../physics/constants.ts'
import {INTERACTION_ACTIVATE_TIME, type InteractionProvider} from '../../../character/interaction/types.ts'
import type {CharacterStateName} from '../../../character/state_machine/types.ts'
import {setupPlayInteraction, type PlayInteractionCharacterSource} from './index.ts'

const pressInteract = (): void => {
    window.dispatchEvent(new KeyboardEvent('keydown', {code: 'KeyF'}))
}

describe('play 交互：渲染帧采样 / 物理步消费', () => {
    let input: ReturnType<typeof createInputRegistry>

    beforeEach(() => {
        localStorage.clear()
        input = createInputRegistry()
    })

    it('多目标按距离排序，滚轮和改键可循环选择，交互锁存所选目标，单目标让出滚轮', async () => {
        const canvas = document.createElement('canvas')
        const activate = vi.fn(() => true)
        let state: CharacterStateName = 'idle'
        const controller = setupPlayInteraction(new PerspectiveCamera(), {
            getPlayerCharacter: () => ({
                state: {animation: {params: {facingYaw: Math.PI}}},
                body: {translation: () => ({x: 0, y: 0, z: 0})},
                stateMachine: {get currentState() { return state }},
            }),
            setPlayerInteract: vi.fn(),
        }, canvas)
        const targets = [
            {key: 'item:2', kind: 'item', prompt: '拾取石块', x: 0, y: 0, z: -2, score: 2},
            {key: 'chest:1', kind: 'chest', prompt: '开箱', x: 0, y: 0, z: -1, score: 1},
        ]
        controller.registerProvider({
            collectInteractionTargets: (_x, _y, _z, out) => out.push(...targets),
            activateInteraction: activate,
        })
        const press = (code: string) => {
            window.dispatchEvent(new KeyboardEvent('keydown', {code}))
            controller.sampleInput()
            input.getUpdater()()
            window.dispatchEvent(new KeyboardEvent('keyup', {code}))
        }
        const wheel = () => canvas.dispatchEvent(new WheelEvent('wheel', {deltaY: 1, cancelable: true}))
        try {
            controller.sampleInput()
            await nextTick()
            expect(document.querySelectorAll('.interaction-prompt [role="option"]')).toHaveLength(2)
            expect(controller.getCurrentTarget()?.key).toBe('chest:1')
            press('ArrowUp')
            expect(controller.getCurrentTarget()?.key).toBe('item:2')
            press('ArrowDown')
            expect(wheel()).toBe(false)
            expect(controller.getCurrentTarget()?.key).toBe('item:2')
            input.setBindings({...DEFAULT_BINDINGS, interaction_next: [['KeyN']], interact: [['KeyG']]})
            press('KeyN')
            expect(controller.getCurrentTarget()?.key).toBe('chest:1')
            press('KeyN')
            press('KeyG')
            await nextTick()
            expect(document.querySelector('.interaction-prompt .is-active')?.textContent).toContain('[G]')
            wheel()
            controller.fixedUpdate(FIXED_TIME_STEP)
            state = 'interacting'
            controller.fixedUpdate(INTERACTION_ACTIVATE_TIME)
            expect(activate).toHaveBeenCalledWith('item:2')
            targets.shift()
            controller.sampleInput()
            expect(wheel()).toBe(true)
            expect(controller.getCurrentTarget()?.key).toBe('chest:1')
        } finally {
            controller.dispose()
        }
    })

    it('角色仍面向目标时，转开镜头不会取消近身交互', () => {
        const camera = new PerspectiveCamera()
        let state: CharacterStateName = 'idle'
        const activate = vi.fn(() => true)
        const controller = setupPlayInteraction(camera, {
            getPlayerCharacter: () => ({
                state: {animation: {params: {facingYaw: Math.PI}}},
                body: {translation: () => ({x: 0, y: 0, z: 0})},
                stateMachine: {get currentState() { return state }},
            }),
            setPlayerInteract: () => { state = 'interacting' },
        })
        controller.registerProvider({
            collectInteractionTargets: (_x, _y, _z, out) => out.push({
                key: 'chest:1', kind: 'chest', prompt: '开箱',
                x: 0, y: 0, z: -0.4, score: 0.4, requiresFacing: true,
            }),
            activateInteraction: activate,
        })
        try {
            pressInteract()
            controller.sampleInput()
            controller.fixedUpdate(FIXED_TIME_STEP)
            expect(state).toBe('interacting')
            camera.rotation.y = Math.PI
            controller.fixedUpdate(INTERACTION_ACTIVATE_TIME)
            expect(activate).toHaveBeenCalledWith('chest:1')
        } finally {
            window.dispatchEvent(new KeyboardEvent('keyup', {code: 'KeyF'}))
            controller.dispose()
        }
    })

    it('0 物理步渲染帧清理边沿后，仍在首个物理步消费交互输入', () => {
        const camera = new PerspectiveCamera()
        let state: CharacterStateName = 'idle'
        const setPlayerInteract = vi.fn()
        const source: PlayInteractionCharacterSource = {
            getPlayerCharacter: () => ({
                state: {animation: {params: {facingYaw: Math.PI}}},
                body: {translation: () => ({x: 0, y: 0, z: 0})},
                stateMachine: {get currentState() { return state }},
            }),
            setPlayerInteract,
        }
        const activate = vi.fn(() => true)
        const provider: InteractionProvider = {
            collectInteractionTargets: (_x, _y, _z, out) => {
                out.push({key: 'test', kind: 'chest', prompt: '', x: 0, y: 0, z: -1, score: 0})
                return 1
            },
            activateInteraction: activate,
        }
        const controller = setupPlayInteraction(camera, source)
        controller.registerProvider(provider)

        pressInteract()
        /* 渲染帧：采样并锁存边沿 */
        controller.sampleInput()
        /* 模拟渲染帧末 input 清理按下边沿（高刷下本帧可能是 0 物理步） */
        input.getUpdater()()
        /* 下一个物理步：锁存边沿仍应被消费 */
        controller.fixedUpdate(FIXED_TIME_STEP)
        expect(setPlayerInteract).toHaveBeenCalledTimes(1)
        expect(setPlayerInteract).toHaveBeenCalledWith(true, 0, -1)

        /* 状态机接受交互后，计时到 50% 触发实际效果 */
        state = 'interacting'
        const steps = Math.ceil(INTERACTION_ACTIVATE_TIME / FIXED_TIME_STEP) + 2
        for (let i = 0; i < steps; i++) controller.fixedUpdate(FIXED_TIME_STEP)
        expect(activate).toHaveBeenCalledWith('test')

        controller.dispose()
    })

    it('边沿只消费一次：同帧多个物理步不会重复触发交互脉冲', () => {
        const camera = new PerspectiveCamera()
        const setPlayerInteract = vi.fn()
        const source: PlayInteractionCharacterSource = {
            getPlayerCharacter: () => ({
                state: {animation: {params: {facingYaw: Math.PI}}},
                body: {translation: () => ({x: 0, y: 0, z: 0})},
                stateMachine: {currentState: 'idle'},
            }),
            setPlayerInteract,
        }
        const provider: InteractionProvider = {
            collectInteractionTargets: (_x, _y, _z, out) => {
                out.push({key: 'test', kind: 'chest', prompt: '', x: 0, y: 0, z: -1, score: 0})
                return 1
            },
            activateInteraction: () => true,
        }
        const controller = setupPlayInteraction(camera, source)
        controller.registerProvider(provider)

        pressInteract()
        controller.sampleInput()
        controller.fixedUpdate(FIXED_TIME_STEP)
        controller.fixedUpdate(FIXED_TIME_STEP)
        expect(setPlayerInteract).toHaveBeenCalledTimes(1)

        controller.dispose()
    })
})
