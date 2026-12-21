<script setup lang="ts">
import type { Art } from './art';

defineProps<{ art: Art; width: number; height: number; label?: string }>();
</script>

<template>
  <svg
    :width="width" :height="height" :viewBox="`0 0 ${art.width} ${art.height}`" preserveAspectRatio="none"
    :role="label ? 'img' : undefined" :aria-label="label" :aria-hidden="label ? undefined : 'true'" class="pixel-art"
  >
    <path v-for="l in art.layers" :key="l.fill" :d="l.d" :fill="l.fill" />
  </svg>
</template>

<style scoped>
.pixel-art { display: block; shape-rendering: crispEdges; }
</style>
