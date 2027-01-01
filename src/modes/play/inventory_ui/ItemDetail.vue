<script setup lang="ts">
import {computed, ref} from 'vue'
import type {Placement} from '../../../inventory/types.ts'
import {nextRotation} from './drag.ts'
import {useI18n} from '../../../i18n/vue.ts'
import {findItemDef, itemDisplayDescription, itemDisplayName, itemStackLabel, itemWithFootprint} from '../../../inventory/items.ts'
import {itemDetailRows} from './detail.ts'
import ItemSilhouette from './ItemSilhouette.vue'
import PanelCloseButton from '../../../ui/components/PanelCloseButton.vue'
import {useEscapeClose} from '../../../ui/components/use_escape_close.ts'

const props = defineProps<{
    defId: string
    count: number
    legacyFootprint?: boolean
    equippedSlot?: string
    placement?: Placement
    onRotate?: (placement: Placement) => boolean
}>()
const emit = defineEmits<{close: []}>()
const rotationBlocked = ref(false)
const rotate = (): void => {
    const grid = props.placement
    if (!grid || !props.onRotate) return
    if (props.onRotate({...grid, rot: nextRotation(grid.rot)})) emit('close')
    else rotationBlocked.value = true
}
const {t, locale} = useI18n()
const detail = computed(() => {
    void locale.value
    const def = findItemDef(props.defId)
    if (!def) return undefined
    return {
        def,
        title: itemStackLabel(itemDisplayName(def), props.count),
        desc: itemDisplayDescription(def),
        rows: itemDetailRows(itemWithFootprint(def, props.legacyFootprint)),
    }
})
useEscapeClose(() => detail.value !== undefined, () => emit('close'))
</script>

<template>
    <section v-if="detail" class="dc-panel inv-panel__detail"
        role="dialog" :aria-label="detail.title" @pointerdown.stop>
        <header class="inv-panel__detail-header">
            <div class="inv-panel__detail-title">{{ detail.title }}</div>
            <PanelCloseButton @click="emit('close')" />
        </header>
        <div class="dc-scroll inv-panel__detail-content">
            <ItemSilhouette class="inv-panel__detail-model" :def="detail.def" rotatable />
            <div class="dc-dim">
                {{ detail.desc }}
            </div>
            <dl class="inv-panel__stats">
                <div v-if="props.equippedSlot">
                    <dt>{{ t('play.inventory.equipped') }}</dt>
                    <dd>{{ props.equippedSlot }}</dd>
                </div>
                <div v-for="row in detail.rows" :key="row.label">
                    <dt>{{ row.label }}</dt>
                    <dd>{{ row.value }}</dd>
                </div>
            </dl>
        </div>
        <div class="inv-panel__detail-actions">
            <button v-if="placement && props.onRotate" class="dc-btn" type="button" data-action="rotate" @click="rotate">
                {{ t('play.inventory.rotate') }}
            </button>
            <slot />
            <span v-if="rotationBlocked" class="dc-text-warning" role="alert">
                {{ t('play.inventory.rotation_blocked') }}
            </span>
        </div>
    </section>
</template>

<style scoped>
.inv-panel__detail {
    position: absolute;
    z-index: 2;
    display: flex;
    flex-direction: column;
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
    width: min(22rem, 100%);
    max-height: min(100%, 80vh);
    padding: var(--dc-space-3);
    background: var(--dc-bg-1);
    overflow-wrap: anywhere;
}

.inv-panel__detail-content {
    min-height: 0;
}

.inv-panel__detail .inv-panel__detail-model {
    height: clamp(5rem, 15vh, 9rem);
    margin-bottom: var(--dc-space-3);
    padding: var(--dc-space-2);
    background: var(--dc-bg-0);
    border-radius: var(--dc-radius);
}

.inv-panel__detail-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--dc-space-2);
    margin-bottom: var(--dc-space-3);
}

.inv-panel__detail-title {
    font-size: var(--dc-fs-16);
    color: var(--dc-gold);
    font-weight: 700;
}

.inv-panel__stats {
    margin-top: var(--dc-space-3);
}

.inv-panel__stats > div {
    display: flex;
    justify-content: space-between;
    gap: var(--dc-space-3);
    border-bottom: 1px solid var(--dc-border);
    padding-block: var(--dc-space-1);
}

.inv-panel__stats dt {
    color: var(--dc-text-dim);
}

.inv-panel__stats dd {
    margin: 0;
    text-align: right;
    font-variant-numeric: tabular-nums;
}

.inv-panel__detail-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--dc-space-2);
    margin-top: var(--dc-space-2);
}

</style>
