<script setup lang="ts">
// 읽는 중인 책 한 줄. 표지를 누르면 책 화면, 나머지를 누르면 쪽수 기록
import { computed } from 'vue';
import { spineOf } from '../domain/shelf';
import type { Book } from '../domain/types';
import { coverUrl } from '../yes24';

const props = defineProps<{ book: Book }>();
defineEmits<{ open: []; record: [] }>();
const color = computed(() => spineOf(props.book));
const percent = computed(() => (props.book.pages ? Math.min(100, (props.book.currentPage / props.book.pages) * 100) : 0));
</script>

<template>
  <div class="now">
    <button type="button" class="now__open" :aria-label="`${book.title} 책 보기`" @click="$emit('open')">
      <img v-if="book.itemId" :src="coverUrl(book.itemId)" alt="" class="now__cover" />
      <span v-else class="now__cover drawn" :style="{ '--body': color.body, '--band': color.band }" />
    </button>
    <button type="button" class="now__record" :aria-label="`${book.title} 쪽수 기록, 지금 ${book.currentPage}쪽`" @click="$emit('record')">
      <span class="now__title">{{ book.title }}</span>
      <span class="now__foot">
        <span v-if="book.pages" class="bar"><span class="bar__fill" :style="{ width: `${percent}%` }" /></span>
        <span class="now__page">{{ book.currentPage }}<template v-if="book.pages"> / {{ book.pages }}</template>쪽</span>
      </span>
    </button>
  </div>
</template>

<style scoped>
.now { display: flex; }
.now + .now { border-top: 1px dashed var(--line); }
.now button { border: 0; background: none; font: inherit; color: inherit; text-align: left; cursor: pointer; }
.now button:active { background: #efe6ff; }
.now__open { flex: none; padding: 8px 10px 8px 12px; }
.now__cover { display: block; width: 30px; height: 44px; object-fit: cover; box-shadow: 0 0 0 1.5px var(--ink); }
.drawn { background: linear-gradient(var(--band), var(--band)) 0 5px / 100% 3px no-repeat, var(--body); }
.now__record { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: center; gap: 5px; padding: 6px 12px 6px 2px; }
.now__title { font-size: 14px; line-height: 1.3; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.now__foot { display: flex; align-items: center; gap: 8px; }
.now__page { margin-right: auto; font-size: 12px; color: var(--ink-2); white-space: nowrap; }
.bar { flex: 1; height: 10px; background: #efe6ff; box-shadow: inset 0 0 0 2px var(--ink); overflow: hidden; }
.bar + .now__page { margin: 0; }
.bar__fill { display: block; height: 100%; background: repeating-linear-gradient(90deg, var(--mint) 0 6px, #a8f0e4 6px 8px); }
</style>
