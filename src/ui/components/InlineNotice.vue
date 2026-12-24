<script setup lang="ts">
export type InlineNoticeTone = 'info' | 'warning' | 'danger'

withDefaults(defineProps<{
    readonly tone?: InlineNoticeTone
    readonly role?: 'status' | 'alert'
    readonly text?: string
}>(), {
    tone: 'info',
    role: 'status',
})
</script>

<template>
    <p class="dc-notice" :class="`dc-notice--${tone}`" :role="role">
        <slot>{{ text }}</slot>
    </p>
</template>
