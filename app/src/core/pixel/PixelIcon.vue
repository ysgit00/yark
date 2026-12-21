<script setup lang="ts">
// 한 색 픽셀 아이콘(탭·버튼). 색은 글자색을 따른다
import { computed } from 'vue';
import { glyph } from './icons';
import PixelArt from './PixelArt.vue';

const props = defineProps<{ name: string; size?: number }>();
const art = computed(() => glyph(props.name));
const w = computed(() => props.size ?? 20);
</script>

<template>
  <PixelArt :art="art" :width="w" :height="(w * art.height) / art.width" />
</template>
