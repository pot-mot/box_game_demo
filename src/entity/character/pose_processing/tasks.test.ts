import {expect, it} from 'vitest'
import {compilePoseTasks, type PoseTask} from './tasks.ts'

const task = (id: string, writes = [id]): PoseTask => ({id, scope: 'visual', writes, priority: 1})

it('六足独立调度，攻击可抢占同一条链', () => {
    const legs = Array.from({length: 6}, (_, i) => task('leg' + i))
    const strike = {...task('strike', ['leg2']), priority: 2}
    const result = compilePoseTasks([...legs, strike])
    expect(result).toHaveLength(6)
    expect(result[0]).toBe(strike)
    expect(result).not.toContain(legs[2])
})
it('拒绝循环依赖、未知任务、反向依赖和同级冲突', () => {
    const a = {...task('a'), after: ['b']}
    expect(() => compilePoseTasks([a])).toThrow('无效')
    expect(() => compilePoseTasks([a, {...task('b'), after: ['a']}])).toThrow('循环')
    expect(() => compilePoseTasks([{...a, scope: 'gameplay'}, task('b')])).toThrow('无效')
    expect(() => compilePoseTasks([task('a'), task('b', ['a'])])).toThrow('冲突')
})
