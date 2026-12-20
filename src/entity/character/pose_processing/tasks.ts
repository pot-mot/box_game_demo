export interface PoseTask {
    readonly id: string
    readonly scope: 'gameplay' | 'visual'
    readonly priority: number
    readonly writes: readonly string[]
    readonly after?: readonly string[]
}

/** 装配时检查任务依赖，按作用域和优先级编译独占写入顺序。 */
export const compilePoseTasks = <T extends PoseTask>(tasks: readonly T[]): T[] => {
    const pending = new Map(tasks.map(task => [task.id, task]))
    if (pending.size !== tasks.length) throw new Error('重复的姿态任务')
    const result: T[] = []
    const owners = new Map<string, T>()
    for (const task of tasks) for (const id of task.after ?? []) {
        const dependency = pending.get(id)
        if (!dependency || (task.scope === 'gameplay' && dependency.scope === 'visual')) {
            throw new Error(`姿态任务依赖无效：${task.id} → ${id}`)
        }
    }
    while (pending.size) {
        const ready = Array.from(pending.values()).filter(task => !task.after?.some(id => pending.has(id)))
        ready.sort((a, b) => a.scope === b.scope ? b.priority - a.priority : a.scope === 'gameplay' ? -1 : 1)
        const next = ready[0]
        if (!next) throw new Error('姿态任务循环依赖')
        pending.delete(next.id)
        let skip = false
        for (const joint of next.writes) {
            const owner = owners.get(joint)
            if (!owner) continue
            if (owner.priority === next.priority) throw new Error(`姿态任务关节冲突：${joint}`)
            skip = true
        }
        if (skip) continue
        for (const joint of next.writes) owners.set(joint, next)
        result.push(next)
    }
    return result
}
