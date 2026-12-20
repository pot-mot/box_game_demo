<script setup lang="ts">
import {computed, type Ref} from 'vue'
import type {ItemEntityContext} from '../types.ts'
import {findItemDef, itemDisplayDescription, itemDisplayName, itemStackLabel} from '../../../inventory/items.ts'
import {useI18n} from '../../../i18n/vue.ts'
import EntityPanelShell from '../../../ui/components/EntityPanelShell.vue'
import ActionRow from '../../../ui/components/ActionRow.vue'

const props = defineProps<{
    readonly ctx: Omit<ItemEntityContext, 'panel'>
    readonly refreshTick: Ref<number>
}>()

const {locale} = useI18n()

const infoText = computed(() => {
    void props.refreshTick.value
    void locale.value
    const id = props.ctx.getSelectedId()
    const e = id === undefined ? undefined : props.ctx.getById(id)
    if (e === undefined) return ''
    const def = findItemDef(e.defId)
    return `${itemStackLabel(def === undefined ? e.defId : itemDisplayName(def), e.count)}\n${def === undefined ? '' : itemDisplayDescription(def)}`
})

const handleDelete = (): void => {
    const id = props.ctx.getSelectedId()
    if (id !== undefined) props.ctx.remove(id)
}
</script>

<template>
    <EntityPanelShell id="item-panel" title-key="entity.item_title" :z-index="30">
        <div class="dc-hint item-panel__info">
            {{ infoText }}
        </div>
        <ActionRow :show-apply="false" :on-delete="handleDelete" />
    </EntityPanelShell>
</template>

<style scoped>
.item-panel__info {
    white-space: pre-line;
}
</style>
