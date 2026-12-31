import {Vector3, type PerspectiveCamera} from 'three'
import type {InteractionProvider, InteractionTarget} from '../../../character/interaction/types.ts'
import {INTERACTION_ACTIVATE_TIME} from '../../../character/interaction/types.ts'
import type {CharacterStateName} from '../../../character/state_machine/types.ts'
import {translate} from '../../../i18n/index.ts'
import {getInputRegistry} from '../../../input/registry.ts'
import {collectInteractions, facesInteraction} from './resolve.ts'
import {createInteractionPrompt} from './prompt.ts'

/** 交互控制器所需的最小角色视图（便于单测注入，不依赖完整实体系统） */
export interface InteractionActorView {
    readonly state: {readonly animation: {readonly params: {readonly facingYaw: number}}}
    readonly body: {readonly translation: () => {readonly x: number; readonly y: number; readonly z: number}}
    readonly stateMachine: {readonly currentState: CharacterStateName}
}

export interface PlayInteractionCharacterSource {
    getPlayerCharacter: () => InteractionActorView | undefined
    setPlayerInteract: (pending: boolean, targetX: number, targetZ: number) => void
    stopPlayerLadderClimb?: () => void
}

export interface PlayInteractionController {
    readonly shiftOrigin: (dx: number, dz: number) => void
    /**
     * 每渲染帧一次、物理步进前：捕获交互按下边沿、解析当前目标并更新提示。
     * 边沿在此锁存，避免高刷下「0 物理步」渲染帧被 input 清理而丢输入。
     */
    sampleInput: () => void
    /** 每物理步：交互计时与激活（锁存边沿只在首个物理步消费一次） */
    fixedUpdate: (dt: number) => void
    registerProvider: (provider: InteractionProvider) => void
    getCurrentTarget: () => InteractionTarget | undefined
    dispose: () => void
}

export const setupPlayInteraction = (
    camera: PerspectiveCamera,
    characterSystem: PlayInteractionCharacterSource,
    canvas?: HTMLElement,
): PlayInteractionController => {
    const input = getInputRegistry()
    let tappedKey: string | undefined
    const prompt = createInteractionPrompt(key => { tappedKey = key })
    const providers: InteractionProvider[] = []
    const candidates: InteractionTarget[] = []
    const owners = new Map<string, InteractionProvider>()
    const forward = new Vector3()
    const eligible: InteractionTarget[] = []
    let currentTarget: InteractionTarget | undefined
    let selectedKey: string | undefined
    const cycle = (step: number): void => {
        if (eligible.length < 2) return
        const index = eligible.findIndex(t => t.key === currentTarget?.key)
        currentTarget = eligible[(index + step + eligible.length) % eligible.length]
        selectedKey = currentTarget.key
    }
    const onWheel = (e: WheelEvent): void => {
        if (eligible.length < 2 || !e.deltaY || e.ctrlKey) return
        e.preventDefault()
        e.stopImmediatePropagation()
        cycle(Math.sign(e.deltaY))
        prompt.update(eligible, currentTarget)
    }
    canvas?.addEventListener('wheel', onWheel, {capture: true, passive: false})

    let pending: {key: string; provider: InteractionProvider; requiresFacing?: boolean} | undefined
    const activationTargets: InteractionTarget[] = []
    let awaitingEntry = false
    let activationTimer = 0
    let fired = false
    /** 交互按下边沿锁存：渲染帧采样、首个物理步消费 */
    let interactLatched: InteractionTarget | undefined
    let leaveLadderLatched = false
    const activate = (action: NonNullable<typeof pending>, actor: InteractionActorView): void => {
        if (action.requiresFacing) {
            const pos = actor.body.translation()
            const yaw = actor.state.animation.params.facingYaw
            activationTargets.length = 0
            action.provider.collectInteractionTargets(pos.x, pos.y, pos.z, activationTargets)
            const target = activationTargets.find(t => t.key === action.key)
            if (!target || !facesInteraction(target.x - pos.x, target.z - pos.z, Math.sin(yaw), Math.cos(yaw))) return
        }
        action.provider.activateInteraction?.(action.key)
    }

    /** 每渲染帧：捕获边沿 + 解析目标 + 更新提示（不推进计时） */
    const sampleInput = (): void => {
        const tap = tappedKey
        tappedKey = undefined
        const player = characterSystem.getPlayerCharacter()
        if (player === undefined) {
            currentTarget = undefined
            pending = undefined
            awaitingEntry = false
            interactLatched = undefined
            selectedKey = undefined
            eligible.length = 0
            prompt.update(eligible, undefined)
            return
        }

        const pos = player.body.translation()
        const interactPressed = input.wasActionPressed('interact') && input.isActionActive('interact')
        if (characterSystem.stopPlayerLadderClimb && player.stateMachine.currentState === 'ladder_climb') {
            eligible.length = 0
            owners.clear()
            selectedKey = undefined
            interactLatched = undefined
            if (interactPressed || tap === 'player:leave_ladder') leaveLadderLatched = true
            currentTarget = {
                ...pos, key: 'player:leave_ladder', kind: 'ladder',
                prompt: translate('interact.prompt.ladder_release'), score: 0,
            }
            eligible.push(currentTarget)
            prompt.update(eligible, currentTarget)
            return
        }
        camera.getWorldDirection(forward)
        forward.y = 0

        candidates.length = 0
        owners.clear()
        for (const provider of providers) {
            const start = candidates.length
            provider.collectInteractionTargets(pos.x, pos.y, pos.z, candidates)
            for (let i = start; i < candidates.length; i++) owners.set(candidates[i].key, provider)
        }
        const preferred = collectInteractions(eligible, candidates, pos.x, pos.y, pos.z, forward.x, forward.z,
            player.state.animation.params.facingYaw)
        if (tap !== undefined) selectedKey = tap
        const selected = selectedKey === undefined ? undefined : eligible.find(t => t.key === selectedKey)
        if (!selected) selectedKey = undefined
        currentTarget = selected ?? preferred
        if (input.wasActionPressed('interaction_prev') && input.isActionActive('interaction_prev')) cycle(-1)
        if (input.wasActionPressed('interaction_next') && input.isActionActive('interaction_next')) cycle(1)

        if ((interactPressed || (tap !== undefined && tap === currentTarget?.key)) &&
            !awaitingEntry && player.stateMachine.currentState !== 'interacting') {
            interactLatched = currentTarget
        }
        prompt.update(eligible, currentTarget)
    }

    /** 每物理步：交互计时与激活 */
    const fixedUpdate = (dt: number): void => {
        const player = characterSystem.getPlayerCharacter()
        if (player === undefined) {
            interactLatched = undefined
            pending = undefined
            awaitingEntry = false
            leaveLadderLatched = false
            return
        }

        if (leaveLadderLatched) {
            leaveLadderLatched = false
            if (player.stateMachine.currentState === 'ladder_climb') {
                characterSystem.stopPlayerLadderClimb?.()
                return
            }
        }

        const justPressed = interactLatched
        interactLatched = undefined

        if (player.stateMachine.currentState === 'interacting') {
            if (awaitingEntry) {
                awaitingEntry = false
                activationTimer = 0
                fired = false
            }
            activationTimer += dt
            if (!fired && activationTimer >= INTERACTION_ACTIVATE_TIME) {
                fired = true
                const action = pending
                pending = undefined
                if (action) activate(action, player)
            }
        } else if (pending) {
            /* 状态机未接受交互（翻滚 / 攻击 / 空中等）：丢弃挂起的激活 */
            awaitingEntry = false
            pending = undefined
        }

        if (justPressed && eligible.some(t => t.key === justPressed.key)) {
            const provider = owners.get(justPressed.key)
            if (!provider) return
            const action = {key: justPressed.key, provider, requiresFacing: justPressed.requiresFacing}
            if (justPressed.immediate) {
                activate(action, player)
                return
            }
            pending = action
            awaitingEntry = true
            characterSystem.setPlayerInteract(true, justPressed.x, justPressed.z)
        }
    }

    const registerProvider = (provider: InteractionProvider): void => {
        providers.push(provider)
    }
    const getCurrentTarget = (): InteractionTarget | undefined => currentTarget
    const dispose = (): void => {
        canvas?.removeEventListener('wheel', onWheel, true)
        prompt.dispose()
        providers.length = 0
        owners.clear()
    }

    const shiftOrigin = (dx: number, dz: number): void => {
        if (interactLatched) interactLatched = {...interactLatched, x: interactLatched.x + dx, z: interactLatched.z + dz}
        if (currentTarget) currentTarget = {...currentTarget, x: currentTarget.x + dx, z: currentTarget.z + dz}
    }
    return {sampleInput, fixedUpdate, registerProvider, getCurrentTarget, dispose, shiftOrigin}
}
