<script setup lang="ts">
import {useI18n} from '../../../i18n/vue.ts'
import type {InventoryStats} from './stats.ts'

defineProps<{readonly stats: InventoryStats}>()
const {t} = useI18n()
const gauges = [
    {key: 'health', max: 'maxHealth', label: 'play.hud.hp'},
    {key: 'stamina', max: 'maxStamina', label: 'play.hud.stamina'},
    {key: 'poise', max: 'maxPoise', label: 'play.hud.poise'},
    {key: 'weight', max: 'capacity', label: 'play.inventory.load'},
] as const
const format = (value: number): number => Math.round(value * 100) / 100
const percent = (amount: number, max: number): string =>
    max > 0 ? `${Math.min(100, Math.max(0, amount / max * 100))}%` : '0%'
</script>

<template>
    <section class="inv-stats">
        <h3>{{ t('play.inventory.stats') }}</h3>
        <dl>
            <div v-for="gauge in gauges" :key="gauge.key" :class="gauge.key">
                <dt>
                    {{ t(gauge.label) }}
                    <span v-if="gauge.key === 'weight'" :class="{'dc-text-warning': stats.weight > stats.capacity}">
                        {{ t(`play.inventory.${stats.tier}`) }}
                    </span>
                </dt>
                <dd>{{ format(stats[gauge.key]) }} / {{ format(stats[gauge.max]) }}</dd>
                <dd class="dc-bar" aria-hidden="true">
                    <div class="dc-bar__fill" :style="{width: percent(stats[gauge.key], stats[gauge.max])}" />
                </dd>
            </div>
        </dl>
        <dl>
            <dt>{{ t('play.inventory.physical_attack') }}</dt><dd>{{ format(stats.physicalAttack) }}</dd>
            <dt>{{ t('play.inventory.magic_attack') }}</dt><dd>{{ format(stats.magicAttack) }}</dd>
            <dt>{{ t('play.inventory.physical_defense') }}</dt><dd>{{ format(stats.physicalDefense) }}</dd>
            <dt>{{ t('play.inventory.magic_defense') }}</dt><dd>{{ format(stats.magicDefense) }}</dd>
        </dl>
        <dl>
            <dt>{{ t('play.inventory.jump') }}</dt><dd>{{ format(stats.jump) }} {{ t('play.inventory.distance_unit') }}</dd>
            <dt>{{ t('play.inventory.speed') }}</dt><dd>{{ format(stats.walk) }} {{ t('play.inventory.speed_unit') }}</dd>
            <dt>{{ t('play.inventory.sprint') }}</dt><dd>{{ format(stats.sprint) }} {{ t('play.inventory.speed_unit') }}</dd>
        </dl>
    </section>
</template>

<style scoped>
.inv-stats {
    flex: none;
    min-width: 14rem;
    white-space: nowrap;
    box-sizing: border-box;
    margin-block: auto;
    padding: var(--dc-space-4);
    color: var(--dc-text-dim);
    border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius-lg);
    background: var(--dc-bg-1);
    font-size: var(--dc-fs-13);
}

h3 {
    font: inherit;
    font-family: var(--dc-font-display);
    font-size: var(--dc-fs-16);
    color: var(--dc-gold-bright);
    margin: 0;
}

dl, dl > div {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: var(--dc-space-2);
    align-items: baseline;
}

dl {
    margin: var(--dc-space-3) 0 0;
    padding-top: var(--dc-space-3);
    border-top: 1px solid var(--dc-border);
}

dl > div {
    grid-column: 1 / -1;
    row-gap: var(--dc-space-1);
}

dd {
    margin: 0;
    text-align: right;
    color: var(--dc-text);
    font-variant-numeric: tabular-nums;
}

.weight span:not(.dc-text-warning) {
    color: var(--dc-gold-bright);
    font-size: var(--dc-fs-12);
}

.dc-bar { grid-column: 1 / -1; }
.health .dc-bar__fill { background: var(--dc-red-bright); }
.stamina .dc-bar__fill { background: var(--dc-success); }
.poise .dc-bar__fill { background: var(--dc-info); }
.weight .dc-bar__fill { background: var(--dc-gold); }

@media (max-width: 80em), (max-height: 43em) {
    .inv-stats { font-size: var(--dc-fs-12); white-space: normal; }
    h3 { display: none; }
    dl { margin-top: var(--dc-space-1); padding-top: var(--dc-space-1); gap: var(--dc-space-1); }
    dl:first-of-type { margin: 0; padding: 0; border: none; }
    dl > div { row-gap: var(--dc-space-half); }
    dd { white-space: nowrap; }
}
</style>
