<script setup lang="ts">
// 별점 0.5 단위. 별의 왼쪽 반을 누르면 반 개, 고른 점수를 다시 누르면 지운다
import PixelIcon from '../../../core/pixel/PixelIcon.vue';

const props = withDefaults(defineProps<{ modelValue: number | null; readonly?: boolean; size?: number }>(), { size: 22 });
const emit = defineEmits<{ 'update:modelValue': [value: number | null] }>();
const fill = (i: number) => `${Math.min(1, Math.max(0, (props.modelValue ?? 0) - i)) * 100}%`;
const pick = (v: number) => emit('update:modelValue', v === props.modelValue ? null : v);
</script>

<template>
  <span class="stars" :role="readonly ? 'img' : 'group'" :aria-label="modelValue ? `별점 ${modelValue}점` : '별점 없음'">
    <span v-for="i in 5" :key="i" class="star" :style="{ width: `${size}px` }">
      <PixelIcon name="star" :size="size" class="star__empty" />
      <span class="star__fill" :style="{ width: fill(i - 1) }"><PixelIcon name="star" :size="size" /></span>
      <template v-if="!readonly">
        <button type="button" class="half" :aria-label="`${i - 0.5}점`" @click="pick(i - 0.5)" />
        <button type="button" class="half right" :aria-label="`${i}점`" @click="pick(i)" />
      </template>
    </span>
  </span>
</template>

<style scoped>
.stars { display: inline-flex; gap: 4px; }
.star { position: relative; display: block; }
.star__empty { color: var(--line); }
.star__fill { position: absolute; left: 0; top: 0; overflow: hidden; color: var(--star, var(--pink)); }
.half { position: absolute; left: -2px; top: -8px; bottom: -8px; width: calc(50% + 2px); padding: 0; border: 0; background: none; }
.half.right { left: 50%; }
</style>
