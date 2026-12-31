import type {MouseAttackCallbacks} from './player_control.ts'

type TapAction = 'roll' | 'lock_target' | 'cycle_attack_module'

/** 触点独立于键盘绑定。跳跃只消费一次，攻击沿用主控的按下、释放和取消回调。 */
export const createPlayerTouch = (combat?: MouseAttackCallbacks) => {
    const taps = new Set<TapAction>()
    const jumps: number[] = []
    let attack: {kind: 'light' | 'heavy'; time: number; pointer: number} | undefined
    const touch = {
        right: 0, forward: 0, lift: 0, sprint: false,
        tap(action: TapAction) { taps.add(action) },
        take(action: TapAction) { return taps.delete(action) },
        move(x: number, y: number) {
            const length = Math.hypot(x, y)
            touch.right = length > 0.15 ? x / length : 0
            touch.forward = length > 0.15 ? -y / length : 0
        },
        // 同一渲染帧内也可能收到两次按下，保留触点时间供飞行判定。
        jump() { jumps.push(performance.now()) },
        takeJump() { return jumps.shift() },
        start(kind: 'light' | 'heavy', pointer: number) {
            if (attack || !combat) return
            attack = {kind, pointer, time: performance.now()}
            if (kind === 'light') combat.onLightAttackStart?.()
            else combat.onHeavyAttackStart?.()
        },
        finish(pointer: number, cancel: boolean) {
            if (!attack || attack.pointer !== pointer || !combat) return
            const {kind, time} = attack
            attack = undefined
            const held = (performance.now() - time) / 1000
            if (kind === 'light') {
                if (cancel) combat.onLightAttackCancel?.()
                else combat.onLightAttack(held)
            } else if (cancel) combat.onHeavyAttackCancel?.()
            else combat.onHeavyAttack(held)
        },
        reset() {
            touch.move(0, 0)
            taps.clear()
            touch.lift = 0
            jumps.length = 0
            touch.sprint = false
            if (attack) touch.finish(attack.pointer, true)
        },
    }
    return touch
}

export type PlayerTouchInput = ReturnType<typeof createPlayerTouch>
