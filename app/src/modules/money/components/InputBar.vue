<script setup lang="ts">
// 화면 하단 고정 입력창: 입력 → 파싱 → 확인 폼 → 저장 → (카테고리를 고쳤으면) 키워드 학습 제안
import { showConfirmDialog, showToast } from 'vant';
import { onMounted, ref } from 'vue';
import { save } from '../../../core/store';
import { keywordCandidate, parse, type Draft } from '../domain/parser';
import { categoryById, emptyDraft, parseContext, saveTransaction } from '../useMoney';
import TxForm from './TxForm.vue';

const text = ref('');
const input = ref<HTMLInputElement>();
const draft = ref<Draft | null>(null);
let parsedCategoryId: string | null = null;

onMounted(() => {
  if (new URLSearchParams(location.search).has('input')) input.value?.focus(); // 홈 화면 바로가기
});

function submit() {
  if (!text.value.trim()) {
    draft.value = emptyDraft();
    parsedCategoryId = null;
    return;
  }
  const result = parse(text.value, parseContext.value);
  if (!result.ok) return showToast(result.error);
  draft.value = result.draft;
  parsedCategoryId = result.draft.categoryId;
}

async function onSave(d: Draft) {
  draft.value = null;
  text.value = '';
  await saveTransaction(d);
  showToast('저장했어요');
  await offerKeyword(d);
}

async function offerKeyword(d: Draft) {
  const word = keywordCandidate(d.memo);
  const category = categoryById(d.categoryId);
  if (!word || !category || d.categoryId === parsedCategoryId || category.keywords.includes(word)) return;
  const ok = await showConfirmDialog({ message: `'${word}'을(를) ${category.icon} ${category.name} 키워드로 추가할까요?` })
    .then(() => true)
    .catch(() => false);
  if (ok) await save('categories', [{ ...category, keywords: [...category.keywords, word] }]);
}
</script>

<template>
  <form class="input-bar" @submit.prevent="submit">
    <input ref="input" v-model="text" class="input-bar__field" placeholder="점심 12000" enterkeyhint="send" />
    <van-button native-type="submit" type="primary" size="small" round>{{ text.trim() ? '입력' : '+' }}</van-button>
  </form>
  <van-popup :show="draft !== null" position="bottom" round @click-overlay="draft = null">
    <TxForm v-if="draft" :key="JSON.stringify(draft)" :draft="draft" title="이렇게 저장할까요?" @save="onSave" @cancel="draft = null" />
  </van-popup>
</template>

<style scoped>
.input-bar {
  position: fixed; left: 0; right: 0; bottom: calc(50px + env(safe-area-inset-bottom));
  display: flex; gap: 8px; padding: 8px 12px; background: #fff; border-top: 1px solid #eee; z-index: 10;
}
.input-bar__field { flex: 1; border: 1px solid #ddd; border-radius: 18px; padding: 6px 14px; font-size: 15px; outline: none; }
</style>
