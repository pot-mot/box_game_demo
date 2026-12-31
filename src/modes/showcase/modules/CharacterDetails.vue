<script setup lang="ts">
import {useI18n} from '../../../i18n/vue.ts'

export interface CharacterDetailsSnapshot {
    readonly id: number
    readonly faction: number
    readonly status: string
    readonly health: string
    readonly poise: string
    readonly stamina: string
    readonly weapon: string
    readonly armor: string
    readonly limbs: string
    readonly tactics: string
}

const props = defineProps<{readonly details: CharacterDetailsSnapshot}>()
const {t} = useI18n()
</script>

<template>
    <section class="dc-panel dc-panel--compact dc-scroll sch-character-details">
        <h2 class="dc-panel__title">{{ t('showcase.ai.details') }} #{{ props.details.id }}</h2>
        <dl>
            <dt>{{ t('character.faction') }}</dt>
            <dd>{{ props.details.faction }}</dd>
            <dt>{{ t('showcase.ai.status') }}</dt>
            <dd>{{ props.details.status }} · {{ props.details.tactics }}</dd>
            <dt>{{ t('showcase.ai.health') }}</dt>
            <dd>{{ props.details.health }}</dd>
            <dt>{{ t('play.hud.poise') }}</dt>
            <dd>{{ props.details.poise }}</dd>
            <dt>{{ t('play.hud.stamina') }}</dt>
            <dd>{{ props.details.stamina }}</dd>
            <dt>{{ t('character.weapon') }}</dt>
            <dd>{{ props.details.weapon }}</dd>
            <dt>{{ t('showcase.ai.armor') }}</dt>
            <dd>{{ props.details.armor || t('showcase.ai.none') }}</dd>
            <dt>{{ t('showcase.ai.limbs') }}</dt>
            <dd>{{ props.details.limbs || t('showcase.ai.none') }}</dd>
        </dl>
    </section>
</template>

<style scoped>
.sch-character-details {
    position: fixed;
    inset: auto var(--dc-edge-right) var(--dc-edge-bottom) auto;
    width: min(24rem, 44vw);
    max-height: 56vh;
    overflow-y: auto;
}

.sch-character-details h2, .sch-character-details dl, .sch-character-details dd {
    margin-inline: 0;
    margin-top: 0;
}

.sch-character-details dl {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    gap: var(--dc-space-1) var(--dc-space-3);
    margin-bottom: 0;
    font-size: var(--dc-fs-12);
}

.sch-character-details dt {
    color: var(--dc-text-dim);
}

.sch-character-details dd {
    overflow-wrap: anywhere;
}
</style>
