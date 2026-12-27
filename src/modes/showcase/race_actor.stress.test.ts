import {describe, it, expect} from 'vitest'
import {Scene} from 'three'
import {createRaceActor} from './race_actor.ts'
import {RACE_SHOWCASE_ROSTER} from './constants.ts'
import {SHOWCASE_ACTIONS} from './actor_handle.ts'

const spawn = (index: number) => {
    const entry = RACE_SHOWCASE_ROSTER[index]
    if (entry === undefined) throw new Error('清单索引越界')
    return createRaceActor({
        id: index, scene: new Scene(), x: 0, z: 0,
        name: entry.name, subtitle: entry.kind === 'race' ? '种族肢体' : '护甲套装',
        faction: entry.faction, limb: entry.limb ?? {}, armor: entry.armor ?? {},
    })
}

describe('展示模式：种族 / 套装展示角色', () => {
    it('每个种族 / 套装条目都能创建并释放（无攻击状态快照）', () => {
        for (let i = 0; i < RACE_SHOWCASE_ROSTER.length; i++) {
            const actor = spawn(i)
            expect(actor.status).toBeUndefined()
            expect(actor.anchor.parent).not.toBeNull()
            actor.dispose()
            expect(actor.anchor.parent).toBeNull()
        }
    })

    it('不再定时切换动作；仅由 setAction 切换（位置原地不动）', () => {
        const actor = spawn(0)
        const baseX = actor.anchor.position.x
        const baseZ = actor.anchor.position.z

        expect(actor.state).toBe('idle')
        for (let t = 0; t < 8; t += 1 / 60) actor.update(1 / 60)
        expect(actor.state).toBe('idle')

        actor.setAction('swimming')
        expect(actor.state).toBe('swimming')
        for (let t = 0; t < 3; t += 1 / 60) actor.update(1 / 60)
        expect(actor.state).toBe('swimming')

        actor.setAction('floating')
        expect(actor.state).toBe('floating')

        /* 位置始终不动（纯动画展示） */
        expect(actor.anchor.position.x).toBe(baseX)
        expect(actor.anchor.position.z).toBe(baseZ)
        actor.dispose()
    })

    it('可切换到全部非攻击动作，且不含攻击态', () => {
        expect(SHOWCASE_ACTIONS).not.toContain('attacking')
        expect(SHOWCASE_ACTIONS).not.toContain('air_attacking')

        const actor = spawn(0)
        for (const action of SHOWCASE_ACTIONS) {
            actor.setAction(action)
            expect(actor.state).toBe(action)
            actor.update(1 / 60)
        }
        actor.dispose()
    })
})
