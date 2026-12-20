<script setup lang="ts">
import {computed} from 'vue'
import type {ItemDef} from '../../../inventory/items.ts'
import type {PlacementRot} from '../../../inventory/types.ts'
import {footprint} from './footprint.ts'
import ItemSilhouette from './ItemSilhouette.vue'

const props = defineProps<{readonly def: ItemDef; readonly rot: PlacementRot}>()
const footprintSize = computed(() => {
    const {width, height} = footprint(props.def.shape, 0).style
    return {width, height}
})
const outline = computed(() => footprint(props.def.shape, props.rot))
</script>

<template>
    <div class="grid-piece" :style="outline.style" :data-item="def.id" :data-category="def.category">
        <svg class="grid-piece__edges" aria-hidden="true">
            <path :d="outline.edges" />
        </svg>
        <div class="grid-piece__profile" :style="{transform: `translate(-50%, -50%) rotate(${rot * 90}deg)`, ...footprintSize}">
            <ItemSilhouette class="inv-grid__icon" :def="def" />
        </div>
        <slot />
    </div>
</template>

<style scoped>
.grid-piece {
    position: absolute;
    color: var(--dc-gold-bright);
    /* 由类别色和面板底色派生各类物品的底板 */
    background: color-mix(in srgb, currentColor 10%, var(--dc-bg-1));
    touch-action: none;
}

.grid-piece[data-category="armor"] { color: var(--dc-text); }
.grid-piece[data-category="limb"] { color: var(--dc-text-dim); }
.grid-piece[data-category="breath"] { color: var(--dc-orange-bright); }

.grid-piece__edges {
    width: 100%;
    height: 100%;
    stroke: var(--dc-border-strong);
    stroke-width: 3;
    pointer-events: none;
}

.grid-piece:is(:hover, .is-selected, .is-valid) .grid-piece__edges {
    stroke: var(--dc-gold);
    stroke-width: 5;
}

.grid-piece__profile {
    position: absolute;
    left: 50%;
    top: 50%;
    padding: var(--dc-space-2);
    box-sizing: border-box;
    pointer-events: none;
}

/* 宽面朝向占格较多的一端，避开异形缺角。 */
[data-item="weapon_longbow"] .inv-grid__icon,
[data-item="item_breath_lightning"] .inv-grid__icon {
    transform: rotate(-24deg);
}

[data-item="weapon_war_hammer"] .inv-grid__icon,
[data-item="weapon_crossbow"] .inv-grid__icon {
    transform: rotate(-16deg);
}

[data-item="weapon_shotgun"] .inv-grid__icon { transform: rotate(18deg); }

[data-item="weapon_shield_small"] .inv-grid__icon,
[data-item="weapon_shield_large"] .inv-grid__icon {
    height: 64%;
}

/* 激光占据两条不连续的横带，令模型对准上侧实格。 */
[data-item="item_breath_laser"] .inv-grid__icon {
    height: 25%;
}

.grid-piece:is(.inv-panel__ghost, .container-panel__ghost) {
    position: fixed;
    pointer-events: none;
    z-index: 70;
    opacity: 0.82;
}

.grid-piece.is-invalid {
    color: var(--dc-danger);
}

.is-invalid .grid-piece__edges {
    stroke: var(--dc-red-bright);
    stroke-width: 5;
}
</style>
