<script setup lang="ts">
// 목록 보기의 책 한 줄
import { computed } from 'vue';
import { byline } from '../domain/edit';
import { dateRange, spineOf } from '../domain/shelf';
import type { Book } from '../domain/types';
import { coverUrl } from '../yes24';
import StarRating from './StarRating.vue';

const props = defineProps<{ book: Book }>();
const color = computed(() => spineOf(props.book));
</script>

<template>
  <button type="button" class="row">
    <img v-if="book.itemId" :src="coverUrl(book.itemId)" alt="" loading="lazy" class="cover" />
    <span v-else class="cover drawn" :style="{ '--body': color.body, '--band': color.band }" />
    <span class="text">
      <span class="title">{{ book.title }}</span>
      <span v-if="byline(book)" class="muted author">{{ byline(book) }}</span>
      <span class="foot muted">
        <span>{{ dateRange(book) }}</span>
        <span v-if="book.rating" class="rating"><StarRating :model-value="book.rating" readonly :size="12" />{{ book.rating }}</span>
      </span>
    </span>
  </button>
</template>

<style scoped>
.row { display: flex; align-items: center; gap: 12px; width: 100%; padding: 10px 12px; border: 0; border-bottom: 1px dashed var(--line); background: none; font: inherit; color: inherit; text-align: left; cursor: pointer; }
.row:last-child { border-bottom: 0; }
.row:active { background: #efe6ff; }
.cover { flex: none; width: 40px; height: 58px; object-fit: cover; box-shadow: 0 0 0 1.5px var(--ink); }
.drawn { background: linear-gradient(var(--band), var(--band)) 0 6px / 100% 4px no-repeat, var(--body); }
.text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.title { font-size: 14px; line-height: 1.35; overflow-wrap: anywhere; }
.author { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.muted { font-size: 12px; color: var(--ink-2); }
.foot { display: flex; justify-content: space-between; gap: 8px; }
.rating { display: inline-flex; align-items: center; gap: 5px; }
.rating :deep(.stars) { gap: 1px; }
</style>
