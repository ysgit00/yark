<script lang="ts">
/** 도트 그림: 같은 색 도트들을 path 하나로 */
export interface Art {
  width: number;
  height: number;
  layers: { fill: string; d: string }[];
}
</script>

<script setup lang="ts">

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
