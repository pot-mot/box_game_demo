<script setup lang="ts">
import {computed, ref, type Ref, type ShallowRef} from 'vue'
import type {InventoryState} from '../../../inventory/types.ts'
import GridPiece from '../inventory_ui/GridPiece.vue'
import {useGridDrag} from '../inventory_ui/drag.ts'
import {moveStack, transferStack} from '../../../inventory/index.ts'
import {useI18n} from '../../../i18n/vue.ts'
import InventoryGrid from '../inventory_ui/InventoryGrid.vue'
import type {ContainerPanelCallbacks} from './panel.ts'

type PaneSide = 'player' | 'chest'

const props = defineProps<{
    readonly cb: ContainerPanelCallbacks
    readonly visible: Ref<boolean>
    readonly chest: ShallowRef<InventoryState | undefined>
    readonly titleId: Ref<number | undefined>
    readonly version: Ref<number>
    readonly onRequestClose: () => void
}>()

const {t} = useI18n()

const playerGridRef = ref<HTMLDivElement | null>(null)
const chestGridRef = ref<HTMLDivElement | null>(null)

const titleText = computed(() =>
    props.titleId.value === undefined
        ? t('play.container.title')
        : t({key: 'play.container.named', args: [String(props.titleId.value)]}),
)

const playerInventory = computed(() => {
    void props.version.value
    return props.cb.getPlayerInventory()
})

const invOf = (side: PaneSide): InventoryState | undefined =>
    side === 'player' ? props.cb.getPlayerInventory() : props.chest.value

const sync = (): void => {
    props.cb.onChanged?.()
    props.version.value += 1
}

const quickTransfer = (instanceId: string, from: PaneSide): void => {
    const src = invOf(from)
    const dst = invOf(from === 'player' ? 'chest' : 'player')
    if (src === undefined || dst === undefined) return
    if (transferStack(src, dst, instanceId)) sync()
}

const {dragGhost, startDrag: drag} = useGridDrag(props.visible)
const startDrag = (ev: PointerEvent, instanceId: string, from: PaneSide): void => {
    ev.stopPropagation()
    const player = {inventory: playerInventory.value, host: playerGridRef.value}
    const chest = {inventory: props.chest.value, host: chestGridRef.value}
    const source = from === 'player' ? player : chest
    const src = source.inventory
    if (!src) return
    drag(ev, instanceId, source, [player, chest], (target, placement) => {
        const changed = target === src
            ? moveStack(src, instanceId, placement)
            : transferStack(src, target, instanceId, placement)
        if (changed) sync()
    })
}
</script>

<template>
    <div v-show="props.visible.value" class="dc-panel container-panel">
        <div class="dc-panel__title">
            {{ titleText }}
        </div>
        <div class="container-panel__body">
            <div class="container-panel__col">
                <div class="dc-text-info container-panel__col-head">
                    {{ t('play.container.player') }}
                </div>
                <div ref="playerGridRef" class="container-panel__grid-wrap">
                    <InventoryGrid
                        :inventory="playerInventory"
                        :version="props.version.value"
                        :on-item-pointer-down="(ev, id) => startDrag(ev, id, 'player')"
                        :on-item-double-click="(id) => quickTransfer(id, 'player')"
                    />
                </div>
            </div>
            <div class="container-panel__col">
                <div class="dc-text-info container-panel__col-head">
                    {{ t('play.container.chest') }}
                </div>
                <div ref="chestGridRef" class="container-panel__grid-wrap">
                    <InventoryGrid
                        v-if="props.chest.value !== undefined"
                        :inventory="props.chest.value"
                        :version="props.version.value"
                        :on-item-pointer-down="(ev, id) => startDrag(ev, id, 'chest')"
                        :on-item-double-click="(id) => quickTransfer(id, 'chest')"
                    />
                </div>
            </div>
        </div>
        <div class="dc-dim container-panel__hint">
            {{ t('play.container.hint') }}
        </div>
        <button type="button" class="dc-btn container-panel__close" @click="props.onRequestClose">
            {{ t('play.container.close') }}
        </button>
    </div>

    <GridPiece
        v-if="dragGhost !== undefined"
        :def="dragGhost.def"
        :rot="dragGhost.rot"
        class="container-panel__ghost"
        :class="{'is-valid': dragGhost.valid, 'is-invalid': dragGhost.valid === false}"
        :style="dragGhost.style"
    />
</template>

<style scoped>
.container-panel {
    position: fixed;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    z-index: 62;
    user-select: none;
    padding: var(--dc-space-4);
}

.container-panel__body {
    display: flex;
    gap: var(--dc-space-4);
    align-items: flex-start;
}

.container-panel__col {
    display: flex;
    flex-direction: column;
}

.container-panel__col-head {
    margin-bottom: 6px;
    font-weight: 700;
}

.container-panel__grid-wrap {
    border: 1px solid var(--dc-border);
    background: color-mix(in srgb, var(--dc-bg-0) 55%, transparent);
}

.container-panel__hint {
    border-top: 1px solid var(--dc-border);
    margin-top: 10px;
    padding-top: var(--dc-space-2);
    min-height: 18px;
}

.container-panel__close {
    position: absolute;
    top: 10px;
    right: var(--dc-space-3);
}

</style>
