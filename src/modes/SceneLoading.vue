<script setup lang="ts">
import {onMounted, ref, type Ref} from 'vue'
import {useI18n} from '../i18n/vue.ts'

defineProps<{failed: Ref<boolean>}>()
const {t} = useI18n()
const dialog = ref<HTMLDialogElement>()
onMounted(() => dialog.value?.showModal())
const reload = (): void => window.location.reload()
</script>

<template>
    <dialog ref="dialog" class="dc-overlay dc-overlay--solid scene-loading" aria-labelledby="scene-loading-title"
            @cancel.prevent @keydown.stop @keyup.stop>
        <h1 id="scene-loading-title" class="dc-title">{{ t('startup.title') }}</h1>
        <template v-if="failed.value">
            <p role="alert">{{ t('startup.scene_failed') }}</p>
            <button type="button" class="dc-btn dc-btn--primary" @click="reload">{{ t('startup.reload') }}</button>
        </template>
        <template v-else>
            <p role="status">{{ t('startup.scene_loading') }}</p>
            <progress aria-hidden="true"></progress>
        </template>
    </dialog>
</template>

<style scoped>
.scene-loading {
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    margin: 0;
    border: 0;
    flex-direction: column;
    gap: var(--dc-space-4);
    color: var(--dc-text);
}

.scene-loading::backdrop {
    background: var(--dc-bg-0);
}

.scene-loading progress {
    accent-color: var(--dc-gold);
    width: min(16rem, 70%);
    height: var(--dc-space-2);
}
</style>
