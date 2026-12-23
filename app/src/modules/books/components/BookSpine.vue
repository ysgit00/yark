<script setup lang="ts">
// 자동으로 그린 책등: 쪽수만큼 두껍고, 제목은 세로로
import { computed } from 'vue';
import { spineOf, spineWidth } from '../domain/shelf';
import type { Book } from '../domain/types';

const props = defineProps<{ book: Book }>();
const color = computed(() => spineOf(props.book));
</script>

<template>
  <button
    type="button" class="spine" :aria-label="book.title"
    :style="{ width: `${spineWidth(book.pages) + 3}px`, '--body': color.body, '--band': color.band, color: color.ink }"
  ><span class="spine__title">{{ book.title }}</span></button>
</template>

<style scoped>
/* 외곽선은 책등 바깥 1도트(1.5px). 옆 책과는 선을 겹치고, 위쪽 모서리를 한 도트 깎는다 */
.spine {
  flex: none; height: 183px; margin: 0 0 0 -1.5px; padding: 20px 0; border: 1.5px solid var(--ink); box-sizing: border-box;
  display: flex; justify-content: center; font: inherit; font-size: 11px; line-height: 1.1; overflow: hidden; cursor: pointer;
  background: linear-gradient(var(--band), var(--band)) 0 9px / 100% 4.5px no-repeat, linear-gradient(var(--band), var(--band)) 0 calc(100% - 9px) / 100% 4.5px no-repeat, var(--body);
  clip-path: polygon(1.5px 0, calc(100% - 1.5px) 0, calc(100% - 1.5px) 1.5px, 100% 1.5px, 100% 100%, 0 100%, 0 1.5px, 1.5px 1.5px);
}
.spine__title { writing-mode: vertical-rl; max-height: 100%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; letter-spacing: 1px; }
.spine:active { filter: brightness(1.08); }
</style>
