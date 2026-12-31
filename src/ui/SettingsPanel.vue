<script setup lang="ts">
import {onBeforeUnmount, onMounted, ref} from 'vue'
import {LOCALE_DISPLAY_NAMES, isLocale} from '../i18n/constants.ts'
import {useI18n} from '../i18n/vue.ts'
import {lightingOptions, type LightingPreset} from '../render/lighting.ts'
import {cameraShakeEnabled, setCameraShake} from './camera_shake.ts'
import Icon from './icons/Icon.vue'

const props = defineProps<{
    readonly onLightingChange?: (preset: LightingPreset) => void
    readonly openOperations: () => void
    readonly onReturnHome?: () => void
    readonly onTeleportToSave?: () => void
    readonly onSaveWorld?: () => void
}>()

const {locale, locales, t, setLocale} = useI18n()

const shake = ref(cameraShakeEnabled())
const lighting = ref<LightingPreset>('sunny')
const open = ref(false)
const btnRef = ref<HTMLButtonElement | null>(null)
const menuRef = ref<HTMLDivElement | null>(null)

const close = (): void => {
    open.value = false
}

const toggle = (): void => {
    open.value = !open.value
}

const handleReturnHome = (): void => {
    close()
    if (props.onReturnHome !== undefined) {
        props.onReturnHome()
    } else {
        window.location.reload()
    }
}

const handleOpenOperations = (): void => {
    close()
    props.openOperations()
}

const handleSaveWorld = (): void => {
    close()
    props.onSaveWorld?.()
}

const handleTeleportToSave = (): void => {
    close()
    props.onTeleportToSave?.()
}

const handleLocaleChange = (e: Event): void => {
    const target = e.target as HTMLSelectElement
    if (isLocale(target.value)) setLocale(target.value)
}

const handleDocumentClick = (e: MouseEvent): void => {
    const target = e.target as Node
    if (open.value && !(menuRef.value?.contains(target) ?? false) && target !== btnRef.value) {
        close()
    }
}

onMounted(() => {
    document.addEventListener('click', handleDocumentClick)
})

onBeforeUnmount(() => {
    document.removeEventListener('click', handleDocumentClick)
})
</script>

<template>
    <button
        id="settings-btn"
        ref="btnRef"
        type="button"
        class="dc-icon-btn settings-btn"
        :title="t('settings.title')"
        @click.stop="toggle"
    >
        <Icon name="settings" size="lg" />
    </button>
    <div
        v-show="open"
        id="settings-menu"
        ref="menuRef"
        class="dc-panel settings-menu"
    >
        <div class="dc-menu-item" @click="handleReturnHome">
            {{ t('settings.return_home') }}
        </div>
        <div class="dc-menu-item" @click="handleOpenOperations">
            {{ t('settings.operations') }}
        </div>
        <div v-if="props.onSaveWorld !== undefined" class="dc-menu-item" @click="handleSaveWorld">
            {{ t('settings.save_world') }}
        </div>
        <div v-if="props.onTeleportToSave !== undefined" class="dc-menu-item" @click="handleTeleportToSave">
            {{ t('settings.teleport_save') }}
        </div>
        <label class="dc-menu-item settings-lang-row">
            <span>{{ t('settings.camera_shake') }}</span>
            <input id="settings-camera-shake" v-model="shake" type="checkbox" @change="setCameraShake(shake)">
        </label>
        <label v-if="props.onLightingChange" class="dc-menu-item settings-lang-row">
            <span>{{ t('settings.lighting') }}</span>
            <select id="settings-lighting" v-model="lighting" class="dc-select" @change="props.onLightingChange(lighting)">
                <option v-for="key in lightingOptions" :key="key" :value="key">
                    {{ t(`settings.${key}`) }}
                </option>
            </select>
        </label>
        <div class="dc-menu-item settings-lang-row">
            <span>{{ t('settings.language') }}</span>
            <select
                id="settings-language"
                class="dc-select"
                :value="locale"
                @change="handleLocaleChange"
            >
                <option v-for="code in locales" :key="code" :value="code">
                    {{ LOCALE_DISPLAY_NAMES[code] }}
                </option>
            </select>
        </div>
    </div>
</template>

<style scoped>
.settings-btn {
    position: fixed;
    top: var(--dc-edge-top);
    right: var(--dc-edge-right);
    z-index: 200;
    width: 2.5rem;
    height: 2.5rem;
}

.settings-menu {
    position: fixed;
    top: calc(var(--dc-edge-top) + var(--dc-toolbar-offset));
    right: var(--dc-edge-right);
    z-index: 200;
    min-width: 12.5rem;
    padding: var(--dc-space-1) 0;
    max-height: calc(var(--dc-usable-height) - var(--dc-toolbar-offset));
    max-width: var(--dc-usable-width);
    overflow-y: auto;
    scrollbar-gutter: stable;
}

.dc-menu-item {
    padding: var(--dc-space-compact) calc(var(--dc-space-1) * 4.5);
    font-size: var(--dc-fs-14);
    color: var(--dc-text-dim);
    cursor: pointer;
    transition: background var(--dc-transition), color var(--dc-transition);
}

.dc-menu-item:hover {
    background: var(--dc-bg-3);
    color: var(--dc-text);
}

.settings-lang-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--dc-space-3);
    cursor: default;
}
@media (any-pointer: coarse) {
    .settings-btn { border-radius: 50%; background: var(--dc-bg-1); }
}
</style>
