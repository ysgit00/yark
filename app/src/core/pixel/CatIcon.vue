<script setup lang="ts">
// 카테고리 아이콘: 아는 이모지는 픽셀 그림, 모르는 이모지는 작은 픽셀 상자 안에
import { computed } from 'vue';
import { sprite } from './icons';
import PixelArt from './PixelArt.vue';

const props = defineProps<{ icon: string | null | undefined; size?: number }>();
const art = computed(() => sprite(props.icon));
const s = computed(() => props.size ?? 24);
</script>

<template>
  <PixelArt v-if="art" :art="art" :width="s" :height="s" class="cat-icon" />
  <span v-else-if="icon" class="cat-icon cat-icon--emoji" :style="{ width: `${s}px`, height: `${s}px`, fontSize: `${s * 0.55}px` }" aria-hidden="true">{{ icon }}</span>
</template>

<style scoped>
.cat-icon { display: inline-flex; flex: none; vertical-align: middle; }
.cat-icon--emoji { align-items: center; justify-content: center; background: #efe6ff; clip-path: var(--px); box-shadow: inset 0 0 0 2px var(--ink); }
</style>
