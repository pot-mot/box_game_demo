import {ref} from 'vue'
import type {SpawnMode} from '../types/spawnMode.ts'
import {mountVue} from './mount.ts'
import SpawnModePanel from './SpawnModePanel.vue'

export const setupSpawnModePanel = (
    getSpawnMode: () => SpawnMode,
    onSelectMode: (mode: SpawnMode) => void,
): (() => void) => {
    const currentMode = ref<SpawnMode>(getSpawnMode())

    mountVue(SpawnModePanel, {
        currentMode,
        onSelectMode: (mode: SpawnMode) => {
            onSelectMode(mode)
            currentMode.value = getSpawnMode()
        },
    })

    return () => {
        const next = getSpawnMode()
        if (currentMode.value !== next) {
            currentMode.value = next
        }
    }
}
