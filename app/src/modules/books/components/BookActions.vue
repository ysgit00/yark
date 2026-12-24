<script setup lang="ts">
// 쪽수 기록과 완독. 책장과 책 화면에서 ref로 열어 쓴다: record(book), finish(book)
import { showToast } from 'vant';
import { reactive, ref } from 'vue';
import { closeOnBack, confirmDialog } from '../../../core/backLayer';
import { today } from '../../../core/today';
import { bookError, pageError } from '../domain/edit';
import type { Book } from '../domain/types';
import { saveBook, voyage } from '../useBooks';
import StarRating from './StarRating.vue';

const recording = ref<Book | null>(null);
const page = ref('');
const finishing = ref<Book | null>(null);
const form = reactive({ finishedAt: '', rating: null as number | null, review: '' });

function record(book: Book) {
  page.value = book.currentPage ? String(book.currentPage) : '';
  recording.value = book;
}
function finish(book: Book) {
  Object.assign(form, { finishedAt: today.value, rating: book.rating, review: book.review ?? '' });
  finishing.value = book;
}
defineExpose({ record, finish });

/** 확인을 눌러도 쪽수가 틀렸으면 창을 닫지 않는다 */
async function beforeClose(action: string) {
  const book = recording.value;
  if (action !== 'confirm' || !book) return true;
  const n = page.value.trim() ? Number(page.value) : NaN;
  const error = pageError(n, book.pages);
  if (error) {
    showToast(error);
    return false;
  }
  recording.value = null;
  const next = { ...book, currentPage: n };
  await saveBook(next);
  if (book.pages && n === book.pages && (await confirmDialog({ message: `'${book.title}'을(를) 다 읽었나요?`, confirmButtonText: '완독', cancelButtonText: '아직' }))) finish(next);
  return true;
}

async function submitFinish() {
  const book = finishing.value;
  if (!book) return;
  const next: Book = { ...book, status: 'done', finishedAt: form.finishedAt || null, rating: form.rating, review: form.review };
  const error = bookError(next, today.value);
  if (error) return showToast(error);
  const before = voyage.value.stage;
  finishing.value = null;
  await saveBook(next);
  showToast(voyage.value.stage > before ? `새 기체: ${voyage.value.name}` : '완독했어요');
}

closeOnBack(() => recording.value !== null, () => (recording.value = null));
closeOnBack(() => finishing.value !== null, () => (finishing.value = null));
</script>

<template>
  <van-dialog
    :show="recording !== null" title="어디까지 읽었나요?" show-cancel-button confirm-button-text="저장" :before-close="beforeClose"
    @cancel="recording = null"
  >
    <p class="which">{{ recording?.title }}</p>
    <van-field v-model="page" type="digit" :label="recording?.pages ? `쪽 / ${recording.pages}` : '쪽'" placeholder="읽은 쪽" input-align="right" />
  </van-dialog>

  <van-popup :show="finishing !== null" position="bottom" @click-overlay="finishing = null">
    <form class="finish" @submit.prevent="submitFinish">
      <div class="finish__title">{{ finishing?.title }} 완독</div>
      <van-cell-group inset>
        <van-field label="완독일"><template #input><input v-model="form.finishedAt" type="date" :max="today" class="native" /></template></van-field>
        <van-cell title="별점" center><template #value><StarRating v-model="form.rating" /></template></van-cell>
        <van-field v-model="form.review" type="textarea" rows="3" autosize label="감상평" label-align="top" placeholder="짧게 남겨 보세요" />
      </van-cell-group>
      <div class="finish__actions">
        <van-button block native-type="button" @click="finishing = null">취소</van-button>
        <van-button block type="primary" native-type="submit">저장</van-button>
      </div>
    </form>
  </van-popup>
</template>

<style scoped>
.which { margin: 8px 16px 0; font-size: 13px; color: var(--ink-2); text-align: center; }
.finish { padding: 16px 0 calc(16px + env(safe-area-inset-bottom)); }
.finish__title { padding: 0 16px 12px; font-family: var(--title-font); font-size: 14px; }
.finish__actions { display: flex; gap: 12px; padding: 16px 16px 0; }
.native { width: 100%; border: 0; background: transparent; font: inherit; color: inherit; text-align: right; }
</style>
