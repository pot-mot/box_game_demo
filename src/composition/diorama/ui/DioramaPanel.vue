<script setup lang="ts">
import {onMounted, ref} from 'vue'
import EntityPanelShell from '../../../ui/components/EntityPanelShell.vue'

const props = defineProps<{readonly editor: HTMLElement}>()
const host = ref<HTMLElement>()
// 动态蓝图表单由面板控制器持有，挂载时保留尚未应用的编辑内容。
onMounted(() => host.value?.appendChild(props.editor))
</script>

<template>
    <EntityPanelShell id="diorama-panel" title-key="entity.diorama_control" :z-index="30" class="diorama-panel">
        <div ref="host" />
    </EntityPanelShell>
</template>

<style scoped>
.diorama-panel {
    min-width: 23.75rem;
    max-height: 84vh;
}
</style>
