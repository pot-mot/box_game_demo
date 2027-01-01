<script setup lang="ts">
import {onMounted, ref, type Ref} from 'vue'
import {useI18n} from '../../../i18n/vue.ts'
import PanelCloseButton from '../../../ui/components/PanelCloseButton.vue'
import {useEscapeClose} from '../../../ui/components/use_escape_close.ts'

const props = defineProps<{
    readonly width: number
    readonly height: number
    readonly visible: Ref<boolean>
    readonly pickMode: Ref<boolean>
    readonly cursor: Ref<string>
    readonly onCanvasReady: (canvas: HTMLCanvasElement) => void
    readonly onCanvasMouseMove: (e: MouseEvent) => void
    readonly onCanvasClick: (e: MouseEvent) => void
    readonly onRequestClose: () => void
}>()

const {t} = useI18n()
const canvasRef = ref<HTMLCanvasElement | null>(null)
useEscapeClose(props.visible, props.onRequestClose)

onMounted(() => {
    if (canvasRef.value !== null) props.onCanvasReady(canvasRef.value)
})
</script>

<template>
    <div v-show="props.visible.value" class="dc-panel map-panel">
        <div class="dc-panel__title map-panel__header">
            <span>{{ t('play.map.title') }}</span>
            <PanelCloseButton @click="props.onRequestClose" />
        </div>
        <canvas
            ref="canvasRef"
            :width="props.width"
            :height="props.height"
            class="map-canvas"
            :style="{cursor: props.cursor.value}"
            @mousemove="props.onCanvasMouseMove"
            @click="props.onCanvasClick"
        />
        <div class="dc-dim map-hint">
            {{ props.pickMode.value ? t('play.map.hint') : '' }}
        </div>
    </div>
</template>

<style scoped>
.map-panel {
    position: fixed;
    inset: var(--dc-edge-top) var(--dc-edge-right) var(--dc-edge-bottom) var(--dc-edge-left);
    margin: auto;
    height: fit-content;
    max-height: var(--dc-usable-height);
    max-width: var(--dc-usable-width);
    z-index: 55;
    padding: var(--dc-space-3);
    user-select: none;
}

.map-canvas {
    display: block;
    border: 1px solid var(--dc-border);
    border-radius: var(--dc-radius);
    background: var(--dc-bg-0);
}

.map-hint {
    margin-top: var(--dc-space-tight);
    min-height: 1.125rem;
}

.map-panel { width: max-content; overflow-y: auto; scrollbar-gutter: stable; }
.map-panel__header { display: flex; align-items: center; justify-content: space-between; gap: var(--dc-space-2); }
.map-canvas { max-width: 100%; height: auto; }
</style>
