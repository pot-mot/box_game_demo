<script setup lang="ts">
import {ref, type Ref} from 'vue'
import type {ShowcaseInventorySettings} from './inventory.ts'
import {SHOWCASE_GRID_MIN, SHOWCASE_GRID_MAX_WIDTH, SHOWCASE_GRID_MAX_HEIGHT} from '../constants.ts'
import type {StringLocaleKey} from '../../../i18n/index.ts'
import {useI18n} from '../../../i18n/vue.ts'

const props = defineProps<{
    readonly forms: readonly {id: string; nameKey: StringLocaleKey}[]
    readonly formId: Ref<string>
    readonly onChangeForm: (id: string) => void
    readonly onScatter: () => void
    readonly onRefreshItems: () => void
    readonly settings: ShowcaseInventorySettings
    readonly onApply: (next: ShowcaseInventorySettings) => void
    readonly moduleKey: Ref<StringLocaleKey>
    readonly statusKey: Ref<StringLocaleKey>
    readonly onToggleInventory: () => void
}>()

const {t} = useI18n()

const configuring = ref(false)
const draft = ref({...props.settings})
const toggleSettings = () => { configuring.value = !configuring.value }
const dimensions = [
    {key: 'showcase.inventory.bag_size', width: 'width', height: 'height'},
    {key: 'showcase.inventory.chest_size', width: 'chestWidth', height: 'chestHeight'},
] as const satisfies readonly {
    key: StringLocaleKey
    width: keyof ShowcaseInventorySettings
    height: keyof ShowcaseInventorySettings
}[]

const apply = () => {
    props.onApply({...draft.value})
    configuring.value = false
}

const changeForm = (event: Event) => {
    const target = event.currentTarget
    if (!(target instanceof HTMLSelectElement)) return
    props.onChangeForm(target.value)
    target.blur()
}

const runAction = (event: MouseEvent, action: () => void) => {
    action()
    if (event.currentTarget instanceof HTMLButtonElement) event.currentTarget.blur()
}
</script>

<template>
    <div class="dc-panel sch-inv dc-scene-controls dc-scroll" :class="{'is-configuring': configuring}">
        <div class="sch-inv-actions">
            <button type="button" class="dc-btn" @click="runAction($event, props.onRefreshItems)">
                {{ t('showcase.inventory.refresh') }}
            </button>
            <button type="button" class="dc-btn" @click="runAction($event, props.onScatter)">
                {{ t('showcase.inventory.scatter') }}
            </button>
            <select class="dc-select" :aria-label="t('character.body_form')" :value="props.formId.value" @change="changeForm">
                <option v-for="form in props.forms" :key="form.id" :value="form.id">{{ t(form.nameKey) }}</option>
            </select>
            <button type="button" class="dc-btn sch-inv-btn" @click="runAction($event, props.onToggleInventory)">
                {{ t('showcase.inventory.open') }}
            </button>
            <button type="button" class="dc-btn" :aria-expanded="configuring"
                @click="runAction($event, toggleSettings)">
                {{ t('showcase.inventory.settings') }}
            </button>
        </div>
        <form v-if="configuring" class="sch-inv-settings" @submit.prevent="apply">
            <label class="sch-inv-field">
                <input v-model="draft.hideLimbs" type="checkbox" class="dc-check">
                {{ t('showcase.inventory.hide_limbs') }}
            </label>
            <div v-for="row in dimensions" :key="row.key" class="sch-inv-field">
                <span>{{ t(row.key) }}</span>
                <input v-model.number="draft[row.width]" type="number" class="dc-input" required
                    :min="SHOWCASE_GRID_MIN" :max="SHOWCASE_GRID_MAX_WIDTH"
                    :aria-label="t(row.key) + ' ' + t('showcase.inventory.width')">
                ×
                <input v-model.number="draft[row.height]" type="number" class="dc-input" required
                    :min="SHOWCASE_GRID_MIN" :max="SHOWCASE_GRID_MAX_HEIGHT"
                    :aria-label="t(row.key) + ' ' + t('showcase.inventory.height')">
            </div>
            <div class="dc-dim">{{ t('showcase.inventory.resize_hint') }}</div>
            <button type="submit" class="dc-btn dc-btn--primary">{{ t('showcase.inventory.apply') }}</button>
        </form>
        <div class="sch-inv-prompt">
            {{ t('character.attack_module') }} · {{ t(props.moduleKey.value) }}
        </div>
        <div class="sch-inv-title">
            {{ t('showcase.module.inventory.title') }}
        </div>
        <div class="sch-inv-sub">
            {{ t('showcase.inventory.controls') }}
        </div>
        <div class="sch-inv-status">
            {{ t(props.statusKey.value) }}
        </div>
    </div>
</template>

<style scoped>
.sch-inv {
    position: fixed; width: min(28rem, 94vw);
    box-sizing: border-box;
    font-family: var(--dc-font-mono); font-size: var(--dc-fs-12); line-height: 1.5;
    padding: var(--dc-space-3);
    user-select: none;
}
.sch-inv.is-configuring {
    z-index: 65;
}
.sch-inv-settings {
    display: grid;
    gap: var(--dc-space-2);
    margin-block: var(--dc-space-3);
}
.sch-inv-field {
    display: flex;
    align-items: center;
    gap: var(--dc-space-2);
}
.sch-inv-field span {
    flex: 1;
}
.sch-inv-field input[type="number"] {
    width: 5em;
}
.sch-inv-actions {
    flex-wrap: wrap;
    display: flex;
    gap: var(--dc-space-2);
    align-items: center;
    margin-bottom: var(--dc-space-2);
}
.sch-inv-title {
    font-family: var(--dc-font-display);
    font-size: var(--dc-fs-14);
    font-weight: 700;
    color: var(--dc-gold);
}
.sch-inv-sub, .sch-inv-status {
    color: var(--dc-text-dim);
}
.sch-inv-prompt {
    color: var(--dc-gold);
}
.sch-inv-status {
    border-top: 1px solid var(--dc-border);
    margin-top: var(--dc-space-2);
    padding-top: var(--dc-space-2);
}

@media (max-width: 68.75em) and (orientation: landscape), (max-height: 32.5em) {
    .sch-inv { max-height: min(35dvh, var(--dc-usable-height) - var(--dc-toolbar-offset)); }

}
</style>
