<script setup lang="ts">
// 책 추가(#/books/new)와 수정(#/books/<id>/edit)
import { showToast } from 'vant';
import { reactive, ref } from 'vue';
import { confirmDialog } from '../../../core/backLayer';
import { back, replace, route } from '../../../core/router';
import { today } from '../../../core/today';
import BookSearch from '../components/BookSearch.vue';
import StarRating from '../components/StarRating.vue';
import { bookError } from '../domain/edit';
import { SPINES } from '../domain/shelf';
import type { Book } from '../domain/types';
import { bookById, emptyBook, removeBook, saveBook } from '../useBooks';
import type { FoundBook } from '../yes24';

const saved = bookById(route.value[1]);
const form = reactive<Book>({ ...(saved ?? emptyBook()) });
const pages = ref(form.pages ? String(form.pages) : '');
const currentPage = ref(form.currentPage ? String(form.currentPage) : '');

/** 찾은 책으로 채운다. 예스24에 쪽수가 없으면 직접 적어 둔 것만 남긴다 (앞서 고른 책의 쪽수는 지운다) */
function fill(b: FoundBook) {
  if (form.itemId && form.itemId !== b.itemId) pages.value = '';
  Object.assign(form, { title: b.title, author: b.author, translator: b.translator, itemId: b.itemId });
  if (b.pages) pages.value = String(b.pages);
}

async function submit() {
  const next: Book = { ...form, pages: pages.value ? Number(pages.value) : null, currentPage: Number(currentPage.value) || 0 };
  const error = bookError(next, today.value);
  if (error) return showToast(error);
  await saveBook(next);
  back();
}

async function del() {
  if (!saved || !(await confirmDialog({ message: `'${saved.title}' 기록을 삭제할까요?` }))) return;
  await removeBook(saved.id);
  // 지운 책의 화면을 건너뛰고 책장으로
  if (history.length > 2) history.go(-2);
  else replace('books');
}
</script>

<template>
  <BookSearch @pick="fill" />
  <form @submit.prevent="submit">
    <van-cell-group inset :title="saved ? '책 수정' : '책 추가'">
      <van-field v-model="form.title" label="제목" placeholder="책 제목" input-align="right" />
      <van-field :model-value="form.author ?? ''" label="저자" placeholder="선택" input-align="right" @update:model-value="form.author = $event" />
      <van-field :model-value="form.translator ?? ''" label="옮긴이" placeholder="선택" input-align="right" @update:model-value="form.translator = $event" />
      <van-field v-model="pages" type="digit" label="전체 쪽수" placeholder="선택" input-align="right" />
      <van-cell v-if="form.itemId" title="예스24" center>
        <template #value><van-button size="mini" @click="form.itemId = null">연결 끊기</van-button></template>
      </van-cell>
      <van-field label="상태">
        <template #input>
          <select v-model="form.status" class="native"><option value="reading">읽는 중</option><option value="done">다 읽음</option></select>
        </template>
      </van-field>
      <van-field label="시작일"><template #input><input v-model="form.startedAt" type="date" class="native" /></template></van-field>
      <van-field v-if="form.status === 'reading'" v-model="currentPage" type="digit" label="읽은 쪽" placeholder="0" input-align="right" />
      <template v-else>
        <van-field label="완독일"><template #input><input v-model="form.finishedAt" type="date" :max="today" class="native" /></template></van-field>
        <div class="hint">완독일을 모르면 비워 두세요. 책장에는 꽂히지만 그해 권수에는 세지 않아요.</div>
      </template>
      <van-cell title="별점" center><template #value><StarRating v-model="form.rating" /></template></van-cell>
      <van-field :model-value="form.review ?? ''" type="textarea" rows="3" autosize label="감상평" label-align="top" placeholder="짧게 남겨 보세요" @update:model-value="form.review = $event" />
      <van-cell title="책등 색">
        <template #label>
          <span class="colors" role="radiogroup" aria-label="책등 색">
            <button type="button" role="radio" class="color auto" :class="{ on: !form.color }" :aria-checked="!form.color" @click="form.color = null">자동</button>
            <button
              v-for="(c, name) in SPINES" :key="name" type="button" role="radio" class="color" :class="{ on: form.color === name }"
              :aria-checked="form.color === name" :aria-label="c.label" :style="{ background: c.body }" @click="form.color = String(name)"
            />
          </span>
        </template>
      </van-cell>
    </van-cell-group>
    <div class="actions"><van-button block type="primary" native-type="submit">저장</van-button></div>
    <button v-if="saved" type="button" class="delete" @click="del">이 책 삭제</button>
  </form>
</template>

<style scoped>
.native { width: 100%; border: 0; background-color: transparent; font: inherit; color: inherit; text-align: right; }
.hint { padding: 8px 16px; font-size: 11px; line-height: 1.5; color: var(--ink-2); }
.colors { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.color { width: 30px; height: 30px; padding: 0; border: 0; box-shadow: inset 0 0 0 2px var(--line); font: inherit; font-size: 11px; color: var(--ink); }
.color.auto { width: 44px; background: #fff; }
.color.on { box-shadow: inset 0 0 0 2px var(--ink), 0 0 0 2px var(--pink); }
.actions { padding: 16px; }
.delete { display: block; margin: 8px auto 24px; padding: 12px 16px; border: 0; background: none; color: var(--van-danger-color); font: inherit; font-size: 13px; cursor: pointer; }
</style>
