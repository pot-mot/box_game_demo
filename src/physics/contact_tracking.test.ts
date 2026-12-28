import {expect, it} from 'vitest'
import type RAPIER from '@dimforge/rapier3d-compat'
import type {CollisionEventHandler} from './collision_events.ts'
import {createContactTracker} from './contact_tracking.ts'

it('接触索引在重复开始、反向结束与刚体移除后保持双向一致', () => {
    let emit!: CollisionEventHandler
    const tracker = createContactTracker({
        subscribe: handler => { emit = handler },
        onStepEnd: () => {},
        drain: () => {},
    })
    emit(1, 2, true)
    emit(2, 1, true)
    emit(1, 3, true)
    expect(tracker.pairsInvolving(1)).toHaveLength(2)
    expect(tracker.pairsInvolving(2)).toHaveLength(1)
    emit(2, 1, false)
    expect(tracker.pairsInvolving(2)).toEqual([])
    expect(tracker.pairsInvolving(1)).toEqual(tracker.pairsInvolving(3))
    tracker.prune({getCollider: (id: number) => id === 3 ? null : {}} as unknown as RAPIER.World)
    expect(tracker.pairsInvolving(1)).toEqual([])
    expect(tracker.pairsInvolving(3)).toEqual([])
    expect(tracker.pairs.size).toBe(0)
})
