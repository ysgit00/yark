<script setup lang="ts">
// 책 한 권(#/books/<id>): 기록 보기, 쪽수 기록, 완독, 수정, 삭제
import { computed, ref } from 'vue';
import { confirmDialog } from '../../../core/backLayer';
import { back, go, route } from '../../../core/router';
import BookActions from '../components/BookActions.vue';
import BookSpine from '../components/BookSpine.vue';
import StarRating from '../components/StarRating.vue';
import { bookById, formatDay, removeBook } from '../useBooks';
import { coverUrl, productUrl } from '../yes24';

const book = computed(() => bookById(route.value[1]));
const actions = ref<InstanceType<typeof BookActions>>();
async function del() {
  const b = book.value;
  if (!b || !(await confirmDialog({ message: `'${b.title}' 기록을 삭제할까요?` }))) return;
  await removeBook(b.id);
  back();
}
</script>

<template>
  <div v-if="!book" class="empty">책을 찾을 수 없어요</div>
  <template v-else>
    <div class="head" :class="{ wide: book.itemId }">
      <div class="head__book">
        <BookSpine :book="book" original tabindex="-1" />
        <img v-if="book.itemId" :src="coverUrl(book.itemId)" alt="표지" class="cover" />
      </div>
      <div class="head__text">
        <h1>{{ book.title }}</h1>
        <div v-if="book.author" class="muted">{{ book.author }}</div>
        <StarRating v-if="book.rating" :model-value="book.rating" readonly class="head__stars" />
      </div>
    </div>
    <van-cell-group inset>
      <van-cell title="상태" :value="book.status === 'done' ? '다 읽음' : '읽는 중'" />
      <van-cell v-if="book.status === 'reading'" title="읽은 쪽" :value="`${book.currentPage}${book.pages ? ` / ${book.pages}` : ''}쪽`" />
      <van-cell v-else-if="book.pages" title="쪽수" :value="`${book.pages}쪽`" />
      <van-cell v-if="book.startedAt" title="시작일" :value="formatDay(book.startedAt)" />
      <van-cell v-if="book.status === 'done'" title="완독일" :value="book.finishedAt ? formatDay(book.finishedAt) : '모름'" />
    </van-cell-group>
    <p v-if="book.itemId" class="source">도서 정보 제공: <a :href="productUrl(book.itemId)" target="_blank" rel="noopener">예스24에서 보기</a></p>
    <div v-if="book.review" class="review px-box">{{ book.review }}</div>
    <div class="actions">
      <template v-if="book.status === 'reading'">
        <van-button block type="primary" @click="actions?.record(book)">쪽수 기록</van-button>
        <van-button block @click="actions?.finish(book)">완독</van-button>
      </template>
      <van-button block @click="go(`books/${book.id}/edit`)">수정</van-button>
      <van-button block plain type="danger" @click="del">삭제</van-button>
    </div>
  </template>
  <BookActions ref="actions" />
</template>

<style scoped>
.empty { padding: 48px 16px; text-align: center; color: var(--ink-2); }
.head { display: flex; gap: 16px; align-items: flex-end; padding: 16px 16px 16px 17.5px; }
.head :deep(.spine) { pointer-events: none; }
.head.wide { flex-direction: column; align-items: flex-start; }
.head__book { display: flex; gap: 12px; }
.cover { height: 183px; max-width: 200px; box-shadow: 0 0 0 1.5px var(--ink); }
.source { margin: 10px 16px 0; font-size: 12px; color: var(--ink-2); }
.source a { color: inherit; }
.head__text { min-width: 0; padding-bottom: 6px; }
h1 { margin: 0 0 6px; font-family: var(--title-font); font-size: 18px; font-weight: 400; line-height: 1.4; overflow-wrap: anywhere; }
.head__stars { margin-top: 10px; }
.muted { color: var(--ink-2); font-size: 12px; }
.review { margin: 16px 16px 0; padding: 12px 14px; font-size: 13px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.actions { display: flex; flex-direction: column; gap: 8px; padding: 20px 16px; }
</style>
