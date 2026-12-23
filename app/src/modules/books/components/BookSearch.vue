<script setup lang="ts">
// 예스24에서 책을 찾아 고른다
import { ref } from 'vue';
import PixelIcon from '../../../core/pixel/PixelIcon.vue';
import { byline } from '../domain/edit';
import { coverUrl, searchBooks, type FoundBook } from '../yes24';

const emit = defineEmits<{ pick: [book: FoundBook] }>();
const query = ref('');
const found = ref<FoundBook[] | null>(null);
const loading = ref(false);
const error = ref('');

async function search() {
  const q = query.value.trim();
  if (!q || loading.value) return;
  loading.value = true;
  error.value = '';
  found.value = null;
  try {
    found.value = await searchBooks(q);
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    loading.value = false;
  }
}
function pick(b: FoundBook) {
  emit('pick', b);
  found.value = null;
  query.value = '';
}
const about = (b: FoundBook) => [b.publisher, b.publishDate.slice(0, 4), b.pages && `${b.pages}쪽`].filter(Boolean).join(' · ');
</script>

<template>
  <section class="search">
    <form class="search__form" role="search" @submit.prevent="search">
      <input v-model="query" class="search__field" type="search" enterkeyhint="search" placeholder="제목이나 저자로 책 찾기" aria-label="책 찾기" />
      <van-button size="small" type="primary" native-type="submit" :loading="loading" aria-label="검색"><PixelIcon name="search" :size="16" /></van-button>
    </form>
    <p v-if="error" class="note" role="alert">{{ error }}</p>
    <p v-else-if="found && !found.length" class="note">찾는 책이 없어요. 아래에 직접 입력해도 돼요.</p>
    <div v-else-if="found" class="list px-box">
      <button v-for="b in found" :key="b.itemId" type="button" class="item" @click="pick(b)">
        <img :src="coverUrl(b.itemId)" alt="" loading="lazy" />
        <span class="item__text">
          <span class="item__title">{{ b.title }}</span>
          <span class="muted">{{ byline(b) }}</span>
          <span class="muted">{{ about(b) }}</span>
        </span>
      </button>
    </div>
    <p class="note">도서 정보 제공: <a href="https://www.yes24.com" target="_blank" rel="noopener">예스24</a></p>
  </section>
</template>

<style scoped>
.search { padding: 16px 16px 0; }
.search__form { display: flex; gap: 8px; }
.search__field { flex: 1; min-width: 0; padding: 8px 10px; border: 0; border-radius: 0; outline: none; background: #fff; box-shadow: inset 0 0 0 2px var(--ink), inset 4px 4px 0 #e4daf8; font: inherit; font-size: 14px; color: inherit; appearance: none; }
.search__form .van-button { height: auto; min-width: 44px; }
.list { margin-top: 10px; max-height: 340px; overflow-y: auto; }
.item { display: flex; gap: 12px; width: 100%; padding: 10px 12px; border: 0; border-bottom: 1px dashed var(--line); background: none; font: inherit; color: inherit; text-align: left; }
.item:last-child { border-bottom: 0; }
.item:active { background: #efe6ff; }
.item img { flex: none; width: 44px; height: 64px; object-fit: contain; }
.item__text { min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.item__title { font-size: 14px; line-height: 1.35; overflow-wrap: anywhere; }
.muted, .note { font-size: 12px; color: var(--ink-2); }
.note { margin: 8px 0 0; }
.note a { color: inherit; }
</style>
