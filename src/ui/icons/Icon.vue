<script setup lang="ts">
import {computed} from 'vue'
import {installIconSprite, type IconName} from './sprite.ts'
import type {IconSize} from './icon.ts'

const props = defineProps<{
    readonly name: IconName
    readonly size?: IconSize
    readonly title?: string
    readonly className?: string
}>()

installIconSprite()

const svgClass = computed(() => {
    const classes = ['dc-icon']
    if (props.size === 'sm') classes.push('dc-icon--sm')
    else if (props.size === 'lg') classes.push('dc-icon--lg')
    if (props.className !== undefined && props.className.length > 0) classes.push(props.className)
    return classes.join(' ')
})

const hasTitle = computed(() => props.title !== undefined && props.title.length > 0)
</script>

<template>
    <svg
        viewBox="0 0 24 24"
        :class="svgClass"
        :role="hasTitle ? 'img' : undefined"
        :aria-label="hasTitle ? props.title : undefined"
        :aria-hidden="hasTitle ? undefined : 'true'"
    >
        <use :href="`#dc-icon-${props.name}`" />
    </svg>
</template>
