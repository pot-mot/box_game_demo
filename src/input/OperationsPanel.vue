<script setup lang="ts">
import {onBeforeUnmount, onMounted, ref} from 'vue'
import {getInputRegistry} from './registry.ts'
import type {InputAction, KeyCombo, BindingsMap, MouseOperationsMode} from './types.ts'
import {INPUT_ACTIONS, ACTION_LABELS, ACTION_GROUPS, MOUSE_ACTIONS_BY_MODE, FIXED_MOUSE_OPERATIONS} from './types.ts'
import {DEFAULT_BINDINGS, findConflicts} from './constants.ts'
import {keyComboToDisplay} from './display.ts'
import type {DeepReadonly} from '../types/readonly.ts'
import {translate} from '../i18n/index.ts'
import {useI18n} from '../i18n/vue.ts'
import Icon from '../ui/icons/Icon.vue'

const props = defineProps<{
    readonly mode: MouseOperationsMode
    readonly onClose: () => void
}>()

const {t} = useI18n()
const input = getInputRegistry()

/** 从 DeepReadonly 深拷贝为可变 BindingsMap */
const cloneBindings = (src: DeepReadonly<BindingsMap>): BindingsMap => {
    const copy = {} as BindingsMap
    for (const action of INPUT_ACTIONS) {
        copy[action] = src[action].map(c => [...c])
    }
    return copy
}

const bindings = ref<BindingsMap>(cloneBindings(input.getBindings()))
const capturingAction = ref<InputAction | undefined>(undefined)

interface ConflictPrompt {
    readonly message: string
    readonly onConfirm: () => void
    readonly onCancel: () => void
}
const conflictPrompt = ref<ConflictPrompt | undefined>(undefined)
const toastMessage = ref<string | undefined>(undefined)
let toastTimer: ReturnType<typeof setTimeout> | undefined

const refreshBindings = (): void => {
    bindings.value = cloneBindings(input.getBindings())
}

const showToast = (msg: string): void => {
    toastMessage.value = msg
    if (toastTimer !== undefined) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => {
        toastMessage.value = undefined
        toastTimer = undefined
    }, 2000)
}

const deleteBinding = (action: InputAction, index: number): void => {
    const current = cloneBindings(input.getBindings())
    if (current[action].length <= 1) return
    current[action] = current[action].filter((_, j) => j !== index)
    input.setBindings(current)
    input.saveToStorage()
    refreshBindings()
}

const startCapture = (action: InputAction, index: number | undefined): void => {
    capturingAction.value = action
    input.setInputCapture((combo: KeyCombo) => {
        capturingAction.value = undefined

        const currentBindings = cloneBindings(input.getBindings())
        const actionCombos = currentBindings[action]

        /* 检查是否与当前动作的其他绑定重复 */
        const dupInSame = actionCombos.some((existing, existingIdx) => {
            if (existingIdx === index) return false
            return existing.length === combo.length && existing.every((c, ci) => c === combo[ci])
        })
        if (dupInSame) {
            refreshBindings()
            return
        }

        /* 冲突检查（可能同时与多个动作冲突：不同模式的鼠标动作默认共用同一按键） */
        const conflictActions = findConflicts(currentBindings, combo, action)

        const applyBinding = (): void => {
            for (const conflictAction of conflictActions) {
                currentBindings[conflictAction] = currentBindings[conflictAction].filter(
                    existing => !(existing.length === combo.length && existing.every((c, ci) => c === combo[ci])),
                )
            }
            if (index !== undefined) {
                currentBindings[action][index] = combo
            } else {
                currentBindings[action].push(combo)
            }
            input.setBindings(currentBindings)
            input.saveToStorage()
            refreshBindings()
        }

        if (conflictActions.length > 0) {
            const names = conflictActions.map(a => `「${translate(ACTION_LABELS[a])}」`).join('、')
            conflictPrompt.value = {
                message: translate({key: 'input.conflict_message', args: [names]}),
                onConfirm: () => {
                    conflictPrompt.value = undefined
                    applyBinding()
                },
                onCancel: () => {
                    conflictPrompt.value = undefined
                    refreshBindings()
                },
            }
        } else {
            applyBinding()
        }
    })
}

const handleResetDefaults = (): void => {
    input.resetToDefaults()
    refreshBindings()
}

const handleExport = (): void => {
    const data = JSON.stringify(input.getBindings(), null, 2)
    const blob = new Blob([data], {type: 'application/json'})
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'box_demo_keybindings.json'
    a.click()
    URL.revokeObjectURL(url)
}

const importInputRef = ref<HTMLInputElement | null>(null)

const handleImportClick = (): void => {
    if (importInputRef.value !== null) {
        importInputRef.value.value = ''
        importInputRef.value.click()
    }
}

const handleImportFileChange = (): void => {
    const file = importInputRef.value?.files?.[0]
    if (file === undefined) return
    const reader = new FileReader()
    reader.onload = () => {
        try {
            const raw = reader.result as string
            const parsed = JSON.parse(raw) as unknown
            if (parsed === null || typeof parsed !== 'object') {
                showToast(translate('input.toast.invalid_root'))
                return
            }
            const obj = parsed as Record<string, unknown>
            /* 旧版本导出的文件可能缺少后新增的动作：用默认绑定补齐，不整体拒绝 */
            for (const action of INPUT_ACTIONS) {
                if (obj[action] === undefined) {
                    obj[action] = DEFAULT_BINDINGS[action].map(combo => [...combo])
                }
            }
            for (const action of INPUT_ACTIONS) {
                if (!Array.isArray(obj[action])) {
                    showToast(translate({key: 'input.toast.missing_action', args: [action]}))
                    return
                }
                const combos = obj[action] as unknown[]
                if (combos.length === 0) {
                    showToast(translate({key: 'input.toast.no_binding', args: [translate(ACTION_LABELS[action])]}))
                    return
                }
                for (const combo of combos) {
                    if (!Array.isArray(combo) || combo.some((c: unknown) => typeof c !== 'string')) {
                        showToast(translate({key: 'input.toast.bad_combo', args: [translate(ACTION_LABELS[action])]}))
                        return
                    }
                }
            }
            const nextBindings = obj as unknown as BindingsMap
            input.setBindings(nextBindings)
            input.saveToStorage()
            refreshBindings()
            showToast(translate('input.toast.import_success'))
        } catch {
            showToast(translate('input.toast.parse_error'))
        }
    }
    reader.readAsText(file)
}

const handleOverlayClick = (e: MouseEvent): void => {
    if (e.target === e.currentTarget) props.onClose()
}

const handleConflictOverlayClick = (e: MouseEvent): void => {
    if (e.target === e.currentTarget) conflictPrompt.value?.onCancel()
}

const handleEsc = (e: KeyboardEvent): void => {
    if (e.code !== 'Escape') return
    if (capturingAction.value !== undefined) {
        capturingAction.value = undefined
        input.setInputCapture(undefined)
        refreshBindings()
    } else if (conflictPrompt.value !== undefined) {
        conflictPrompt.value.onCancel()
    } else {
        props.onClose()
    }
}

onMounted(() => {
    window.addEventListener('keydown', handleEsc)
})

onBeforeUnmount(() => {
    window.removeEventListener('keydown', handleEsc)
    input.setInputCapture(undefined)
    if (toastTimer !== undefined) clearTimeout(toastTimer)
})
</script>

<template>
    <div class="bp-overlay" @click="handleOverlayClick">
        <div class="bp-panel">
            <div class="bp-header">
                <span class="bp-title">{{ t('input.operations_title') }}</span>
                <button type="button" class="bp-close-btn" @click="props.onClose">
                    <Icon name="close" />
                </button>
            </div>
            <div class="bp-content">
                <div class="bp-group-title">
                    {{ t('input.mouse_group') }}
                </div>
                <div
                    v-for="action in MOUSE_ACTIONS_BY_MODE[props.mode]"
                    :key="action"
                    class="bp-row"
                    :class="{'bp-row-capturing': capturingAction === action}"
                >
                    <span class="bp-row-label">{{ t(ACTION_LABELS[action]) }}</span>
                    <template v-for="(combo, idx) in bindings[action]" :key="idx">
                        <span class="bp-row-key">{{ keyComboToDisplay(combo) }}</span>
                        <button
                            type="button"
                            class="bp-row-btn bp-row-btn-edit"
                            :title="t('input.replace_binding')"
                            @click.stop="startCapture(action, idx)"
                        >
                            <Icon name="pencil" size="sm" />
                        </button>
                        <button
                            type="button"
                            class="bp-row-btn bp-row-btn-del"
                            :title="t('input.delete_binding')"
                            :disabled="bindings[action].length <= 1"
                            :style="bindings[action].length <= 1 ? 'opacity:0.3' : undefined"
                            @click.stop="deleteBinding(action, idx)"
                        >
                            <Icon name="close" size="sm" />
                        </button>
                    </template>
                    <button
                        v-if="bindings[action].length === 0 || bindings[action].length < 3"
                        type="button"
                        class="bp-row-btn bp-row-btn-add"
                        :title="t('input.add_alt_binding')"
                        @click.stop="startCapture(action, undefined)"
                    >
                        <Icon name="plus" size="sm" />
                    </button>
                    <span
                        v-if="capturingAction === action"
                        class="bp-row-key bp-row-key-capturing"
                    >
                        {{ t('input.capture_prompt') }}
                    </span>
                </div>
                <div
                    v-for="(op, idx) in FIXED_MOUSE_OPERATIONS[props.mode]"
                    :key="`fixed-${idx}`"
                    class="bp-row"
                >
                    <span class="bp-row-label">{{ t(op.label) }}</span>
                    <span class="bp-row-key bp-row-key-fixed">{{ t(op.keys) }}</span>
                    <span class="bp-row-hint">{{ t('input.fixed') }}</span>
                </div>

                <template v-for="group in ACTION_GROUPS" :key="group.name">
                    <div class="bp-group-title">
                        {{ t(group.name) }}
                    </div>
                    <div
                        v-for="action in group.actions"
                        :key="action"
                        class="bp-row"
                        :class="{'bp-row-capturing': capturingAction === action}"
                    >
                        <span class="bp-row-label">{{ t(ACTION_LABELS[action]) }}</span>
                        <template v-for="(combo, idx) in bindings[action]" :key="idx">
                            <span class="bp-row-key">{{ keyComboToDisplay(combo) }}</span>
                            <button
                                type="button"
                                class="bp-row-btn bp-row-btn-edit"
                                :title="t('input.replace_binding')"
                                @click.stop="startCapture(action, idx)"
                            >
                                <Icon name="pencil" size="sm" />
                            </button>
                            <button
                                type="button"
                                class="bp-row-btn bp-row-btn-del"
                                :title="t('input.delete_binding')"
                                :disabled="bindings[action].length <= 1"
                                :style="bindings[action].length <= 1 ? 'opacity:0.3' : undefined"
                                @click.stop="deleteBinding(action, idx)"
                            >
                                <Icon name="close" size="sm" />
                            </button>
                        </template>
                        <button
                            v-if="bindings[action].length === 0 || bindings[action].length < 3"
                            type="button"
                            class="bp-row-btn bp-row-btn-add"
                            :title="t('input.add_alt_binding')"
                            @click.stop="startCapture(action, undefined)"
                        >
                            <Icon name="plus" size="sm" />
                        </button>
                        <span
                            v-if="capturingAction === action"
                            class="bp-row-key bp-row-key-capturing"
                        >
                            {{ t('input.capture_prompt') }}
                        </span>
                    </div>
                </template>
            </div>
            <div class="bp-footer">
                <button type="button" class="bp-btn" @click="handleResetDefaults">
                    {{ t('input.reset_defaults') }}
                </button>
                <button type="button" class="bp-btn" @click="handleImportClick">
                    {{ t('input.import_config') }}
                </button>
                <button type="button" class="bp-btn" @click="handleExport">
                    {{ t('input.export_config') }}
                </button>
                <input
                    ref="importInputRef"
                    type="file"
                    accept=".json"
                    style="display:none"
                    @change="handleImportFileChange"
                >
            </div>
        </div>
    </div>

    <div
        v-if="conflictPrompt !== undefined"
        class="bp-conflict-overlay"
        @click="handleConflictOverlayClick"
    >
        <div class="bp-conflict-box">
            <div class="bp-conflict-title">
                {{ t('input.conflict_title') }}
            </div>
            <div class="bp-conflict-msg">
                {{ conflictPrompt.message }}
            </div>
            <div class="bp-conflict-actions">
                <button type="button" class="bp-btn bp-btn-cancel" @click="conflictPrompt.onCancel">
                    {{ t('common.cancel') }}
                </button>
                <button type="button" class="bp-btn bp-btn-confirm" @click="conflictPrompt.onConfirm">
                    {{ t('common.overwrite') }}
                </button>
            </div>
        </div>
    </div>

    <div v-if="toastMessage !== undefined" class="bp-toast">
        {{ toastMessage }}
    </div>
</template>

<style scoped>
.bp-overlay { position:fixed; inset:0; z-index:998; background:var(--dc-overlay); display:flex; align-items:center; justify-content:center; }
.bp-panel { background:var(--dc-bg-2); border:1px solid var(--dc-border); border-radius:var(--dc-radius-lg); box-shadow:var(--dc-shadow-panel), inset 0 0 0 1px var(--dc-hairline); width:30rem; max-height:80vh; display:flex; flex-direction:column; overflow:hidden; }
.bp-header { display:flex; align-items:center; justify-content:space-between; padding:var(--dc-space-roomy) var(--dc-space-5); border-bottom:1px solid var(--dc-border); }
.bp-title { font-family:var(--dc-font-display); font-size:var(--dc-fs-16); font-weight:700; color:var(--dc-gold); letter-spacing:var(--dc-tracking-1); }
.bp-close-btn { display:inline-flex; align-items:center; justify-content:center; width:1.75rem; height:1.75rem; background:none; border:none; color:var(--dc-text-dim); cursor:pointer; }
.bp-close-btn:hover { color:var(--dc-gold); }
.bp-content { flex:1; overflow-y:auto; scrollbar-gutter:stable; padding:var(--dc-space-2) var(--dc-space-5) var(--dc-space-4); }
.bp-group-title { font-size:var(--dc-fs-11); line-height:1.8; font-weight:700; color:var(--dc-text-mute); text-transform:uppercase; letter-spacing:var(--dc-tracking-1); padding:var(--dc-space-3) 0 var(--dc-space-1); border-bottom:1px solid var(--dc-border); margin-bottom:var(--dc-space-1); }
.bp-group-title:first-child { padding-top:var(--dc-space-1); }
.bp-row { display:flex; align-items:center; gap:var(--dc-space-tight); padding:var(--dc-space-tight) 0; }
.bp-row-label { flex:1; font-size:var(--dc-fs-13); color:var(--dc-text); }
.bp-row-key { display:inline-block; font-family:var(--dc-font-mono); font-size:var(--dc-fs-12); background:var(--dc-bg-3); color:var(--dc-text-dim); padding:var(--dc-space-half) var(--dc-space-2); border-radius:var(--dc-radius-sm); border:1px solid var(--dc-border); min-width:3.75rem; text-align:center; }
.bp-row-key-fixed { background:var(--dc-bg-1); color:var(--dc-text-mute); border-color:var(--dc-border); }
.bp-row-key-capturing { background:var(--dc-bg-3); border-color:var(--dc-orange); color:var(--dc-gold-bright); animation:bp-pulse .8s ease-in-out infinite alternate; }
@keyframes bp-pulse { from{opacity:.7} to{opacity:1} }
.bp-row-btn { display:inline-flex; align-items:center; justify-content:center; background:var(--dc-bg-3); border:1px solid var(--dc-border); color:var(--dc-text-dim); cursor:pointer; padding:var(--dc-space-half) var(--dc-space-tight); border-radius:var(--dc-radius-sm); min-width:1.375rem; min-height:1.375rem; }
.bp-row-btn:hover { background:var(--dc-bg-2); border-color:var(--dc-border-strong); color:var(--dc-gold); }
.bp-row-btn:disabled { cursor:default; color:var(--dc-text-disabled); }
.bp-row-btn-del { color:var(--dc-danger); border-color:var(--dc-border); }
.bp-row-btn-del:hover { background:var(--dc-bg-2); border-color:var(--dc-danger); }
.bp-row-hint { font-size:var(--dc-fs-11); color:var(--dc-text-mute); }
.bp-footer { display:flex; gap:var(--dc-space-2); padding:var(--dc-space-3) var(--dc-space-5); border-top:1px solid var(--dc-border); justify-content:flex-end; }
.bp-btn { padding:var(--dc-space-2) var(--dc-space-4); font-size:var(--dc-fs-13); border:1px solid var(--dc-border); background:var(--dc-bg-3); color:var(--dc-text); cursor:pointer; border-radius:var(--dc-radius); transition:background var(--dc-transition), border-color var(--dc-transition), color var(--dc-transition); }
.bp-btn:hover { background:var(--dc-bg-2); border-color:var(--dc-border-strong); color:var(--dc-text); }
.bp-conflict-overlay { position:fixed; inset:0; z-index:9999; background:var(--dc-overlay); display:flex; align-items:center; justify-content:center; }
.bp-conflict-box { background:var(--dc-bg-2); border:1px solid var(--dc-border-strong); border-radius:var(--dc-radius); box-shadow:var(--dc-shadow-panel); padding:var(--dc-space-6) calc(var(--dc-space-1) * 8); min-width:22.5rem; text-align:center; }
.bp-conflict-title { font-family:var(--dc-font-display); font-size:var(--dc-fs-16); font-weight:700; color:var(--dc-warning); margin-bottom:var(--dc-space-3); }
.bp-conflict-msg { font-size:var(--dc-fs-14); color:var(--dc-text-dim); margin-bottom:var(--dc-space-5); }
.bp-conflict-actions { display:flex; gap:var(--dc-space-3); justify-content:center; }
.bp-btn-cancel { background:var(--dc-bg-3); border-color:var(--dc-border); color:var(--dc-text-mute); }
.bp-btn-confirm { background:var(--dc-red); border-color:var(--dc-red-bright); color:var(--dc-text); }
.bp-toast { position:fixed; bottom:2.5rem; left:50%; transform:translateX(-50%); z-index:9999; background:var(--dc-bg-2); border:1px solid var(--dc-border); color:var(--dc-text); font-size:var(--dc-fs-14); padding:var(--dc-space-compact) var(--dc-space-6); border-radius:var(--dc-radius); pointer-events:none; animation:bp-fade-in .2s ease-out; }
@keyframes bp-fade-in { from{opacity:0;transform:translateX(-50%) translateY(0.625rem)} to{opacity:1;transform:translateX(-50%) translateY(0)} }

.bp-overlay, .bp-conflict-overlay {
    padding: var(--dc-edge-top) var(--dc-edge-right) var(--dc-edge-bottom) var(--dc-edge-left);
}
.bp-panel { max-width: 100%; max-height: min(80dvh, var(--dc-usable-height)); }
.bp-conflict-box {
    min-width: min(22.5rem, var(--dc-usable-width));
    max-height: var(--dc-usable-height);
    overflow-y: auto;
    scrollbar-gutter: stable;
}
@media (max-width: 33.75em) {
    .bp-header, .bp-content, .bp-conflict-box { padding: var(--dc-space-2); }
    .bp-row, .bp-footer, .bp-conflict-actions { flex-wrap: wrap; }
}
</style>
