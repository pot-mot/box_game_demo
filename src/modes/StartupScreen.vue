<script setup lang="ts">
import {computed, onMounted, ref} from 'vue'
import type {GameMode} from './constants.ts'
import type {SaveData} from '../save_load/types.ts'
import {cacheSaveData, loadCachedSaveData, clearCachedSaveData} from '../save_load/cache.ts'
import {LOCALE_DISPLAY_NAMES, isLocale} from '../i18n/constants.ts'
import {showSkippedEntitiesNotice} from '../ui/components/message_dialog.ts'
import {useI18n} from '../i18n/vue.ts'

const props = defineProps<{
    readonly onStart: (mode: GameMode, saveData?: SaveData) => void
}>()

const {locale, locales, t, setLocale} = useI18n()

const fileInputRef = ref<HTMLInputElement | null>(null)
const chosenFileName = ref<string | undefined>(undefined)

type ImportStatus =
    | {readonly kind: 'idle'}
    | {readonly kind: 'imported'; readonly fileName: string}
    | {readonly kind: 'invalid'}
    | {readonly kind: 'parse_failed'}

const importStatus = ref<ImportStatus>({kind: 'idle'})
// 只让导入状态参与渲染。存档必须保持普通对象，区域和箱庭恢复时会用 structuredClone。
let importedData: SaveData | undefined
let cachedData: SaveData | undefined
const hasCache = ref(false)

const importLabelText = computed(() => {
    const status = importStatus.value
    if (status.kind === 'imported') return t({key: 'startup.imported', args: [status.fileName]})
    if (status.kind === 'invalid') return t('startup.invalid_save')
    if (status.kind === 'parse_failed') return t('startup.parse_failed')
    return t('startup.import_label')
})

const importLabelClass = computed(() => {
    const status = importStatus.value
    if (status.kind === 'imported') return 'dc-text-success'
    if (status.kind === 'invalid' || status.kind === 'parse_failed') return 'dc-text-danger'
    return ''
})

const handleLocaleChange = (e: Event): void => {
    const target = e.target as HTMLSelectElement
    if (isLocale(target.value)) setLocale(target.value)
}

const triggerFileSelect = (): void => {
    fileInputRef.value?.click()
}

const handleFileChange = (): void => {
    const file = fileInputRef.value?.files?.[0]
    if (file === undefined) return
    chosenFileName.value = file.name
    const reader = new FileReader()
    reader.onload = () => {
        try {
            if (typeof reader.result !== 'string') return
            const raw = JSON.parse(reader.result) as unknown
            import('../save_load/validation.ts').then(({parseSaveData}) => {
                try {
                    const parsed = parseSaveData(raw)
                    importedData = parsed.data
                    cacheSaveData(parsed.data)
                    void showSkippedEntitiesNotice(parsed.skipped)
                    hasCache.value = false
                    importStatus.value = {kind: 'imported', fileName: file.name}
                } catch {
                    importStatus.value = {kind: 'invalid'}
                }
            })
        } catch {
            importStatus.value = {kind: 'parse_failed'}
        }
    }
    reader.readAsText(file)
}

const handleClearCache = (): void => {
    clearCachedSaveData()
    cachedData = undefined
    hasCache.value = false
}

const startMode = (mode: GameMode): void => {
    /* 展示 / 骨骼动画 / 箱庭游玩为独立干净场景，不加载旧编辑存档缓存 */
    const saveData = mode === 'showcase' || mode === 'bone_edit' || mode === 'diorama_play'
        ? undefined
        : importedData ?? cachedData
    props.onStart(mode, saveData)
}

onMounted(() => {
    const cached = loadCachedSaveData()
    if (cached !== undefined) {
        cachedData = cached.data
        hasCache.value = true
        void showSkippedEntitiesNotice(cached.skipped)
    }
})
</script>

<template>
    <div id="startup-overlay" class="dc-overlay dc-overlay--solid startup-overlay">
        <div class="dc-panel startup-box">
            <h1 class="dc-title">
                {{ t('startup.title') }}
            </h1>
            <p class="dc-subtitle startup-subtitle">
                {{ t('startup.subtitle') }}
            </p>
            <div class="startup-modes">
                <button type="button" class="dc-btn dc-btn--lg" @click="startMode('edit')">
                    {{ t('startup.mode.edit') }}
                </button>
                <button type="button" class="dc-btn dc-btn--lg dc-btn--primary" @click="startMode('play')">
                    {{ t('startup.mode.play') }}
                </button>
                <button type="button" class="dc-btn dc-btn--lg dc-btn--primary" @click="startMode('diorama_play')">
                    {{ t('startup.mode.diorama_play') }}
                </button>
                <button type="button" class="dc-btn dc-btn--lg" @click="startMode('showcase')">
                    {{ t('startup.mode.showcase') }}
                </button>
                <button type="button" class="dc-btn dc-btn--lg" @click="startMode('bone_edit')">
                    {{ t('startup.mode.bone_edit') }}
                </button>
            </div>
            <div class="dc-label startup-row startup-lang-row">
                <span>{{ t('settings.language') }}</span>
                <select
                    id="startup-language"
                    class="dc-select"
                    :value="locale"
                    @change="handleLocaleChange"
                >
                    <option v-for="code in locales" :key="code" :value="code">
                        {{ LOCALE_DISPLAY_NAMES[code] }}
                    </option>
                </select>
            </div>
            <div class="dc-label startup-row">
                <span :class="importLabelClass">{{ importLabelText }}</span>
                <button type="button" class="dc-btn" @click="triggerFileSelect">
                    {{ t('startup.choose_file') }}
                </button>
                <span>{{ chosenFileName ?? t('startup.no_file') }}</span>
                <input
                    ref="fileInputRef"
                    type="file"
                    accept=".json"
                    class="startup-file-input"
                    @change="handleFileChange"
                >
            </div>
            <div v-show="hasCache" class="dc-label startup-cache-row">
                <span>{{ t('startup.has_cache') }}</span>
                <a class="dc-text-danger startup-clear-link" @click="handleClearCache">
                    {{ t('startup.clear') }}
                </a>
            </div>
        </div>
    </div>
</template>

<style scoped>
.startup-overlay {
    z-index: 1000;
}

.startup-box {
    text-align: center;
    padding: calc(var(--dc-space-1) * 12) calc(var(--dc-space-1) * 16);
}

.startup-subtitle {
    margin-top: var(--dc-space-2);
    margin-bottom: calc(var(--dc-space-1) * 8);
}

.startup-modes {
    display: flex;
    gap: var(--dc-space-4);
    justify-content: center;
    margin-bottom: var(--dc-space-6);
}

.startup-row {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: var(--dc-space-2);
}

.startup-lang-row {
    margin-bottom: var(--dc-space-4);
}

.startup-file-input {
    display: none;
}

.startup-cache-row {
    margin-top: var(--dc-space-4);
}

.startup-clear-link {
    cursor: pointer;
    margin-left: var(--dc-space-3);
    text-decoration: underline;
}

.startup-overlay {
    padding: var(--dc-edge-top) var(--dc-edge-right) var(--dc-edge-bottom) var(--dc-edge-left);
    overflow-y: auto;
    scrollbar-gutter: stable both-edges;
}
.startup-box { margin: auto; max-width: 100%; }
.startup-row { flex-wrap: wrap; overflow-wrap: anywhere; }
.startup-modes { flex-wrap: wrap; }

@media (max-width: 60em), (max-height: 32.5em) {
    .startup-box { padding: var(--dc-space-4); }
    .startup-subtitle, .startup-modes, .startup-lang-row { margin-bottom: var(--dc-space-3); }
    .startup-modes { gap: var(--dc-space-2); }
    .startup-modes .dc-btn { padding: var(--dc-space-3); }
}
@media (max-width: 33.75em) {
    .startup-box { width: 100%; }
    .startup-modes { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .startup-modes .dc-btn { white-space: normal; overflow-wrap: anywhere; }
    .startup-modes .dc-btn:last-child { grid-column: 1 / -1; }
}
</style>
