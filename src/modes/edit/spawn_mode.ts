import {SPAWN_MODES, type SpawnMode} from '../../types/spawnMode.ts'
import {getInputRegistry} from '../../input/registry.ts'

export const setupSpawnModeManager = (): {
    getSpawnMode: () => SpawnMode
    setSpawnMode: (mode: SpawnMode) => void
    cycleSpawnMode: (direction: -1 | 1) => void
} => {
    const input = getInputRegistry()
    let index = 0

    const getSpawnMode = (): SpawnMode => SPAWN_MODES[index]

    const setSpawnMode = (mode: SpawnMode): void => {
        const next = SPAWN_MODES.indexOf(mode)
        if (next !== -1) index = next
    }

    const cycleSpawnMode = (direction: -1 | 1): void => {
        index = (index + direction + SPAWN_MODES.length) % SPAWN_MODES.length
    }

    input.onActionDown('cycle_spawn_up', () => cycleSpawnMode(-1))
    input.onActionDown('cycle_spawn_down', () => cycleSpawnMode(1))

    return {getSpawnMode, setSpawnMode, cycleSpawnMode}
}
