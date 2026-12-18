<script setup lang="ts">
import {onMounted, ref, type Ref} from 'vue'
import {useI18n} from '../../../i18n/vue.ts'

const props = defineProps<{
    readonly width: number
    readonly height: number
    readonly visible: Ref<boolean>
    readonly pickMode: Ref<boolean>
    readonly cursor: Ref<string>
    readonly onCanvasReady: (canvas: HTMLCanvasElement) => void
    readonly onCanvasMouseMove: (e: MouseEvent) => void
    readonly onCanvasClick: (e: MouseEvent) => void
}>()

const {t} = useI18n()
const canvasRef = ref<HTMLCanvasElement | null>(null)

onMounted(() => {
    if (canvasRef.value !== null) props.onCanvasReady(canvasRef.value)
})
</script>

<template>
    <div v-show="props.visible.value" class="dc-panel map-panel">
        <div class="dc-panel__title">
            {{ t('play.map.title') }}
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
    left: 50%;
    top: 50%;
    transform: translate(-50%, -50%);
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
    margin-top: 6px;
    min-height: 18px;
}
</style>
