<script setup lang="ts">
import { closeOnBack, confirmDialog } from '../../../core/backLayer';
// 화면 하단 고정 입력창: 채팅 입력(입력 → 파싱 → 확인 폼 → 저장 → 키워드 학습 제안) + 직접 입력(빈 폼)
import { showToast } from 'vant';
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { save } from '../../../core/store';
import { keywordCandidate, parse, type Draft } from '../domain/parser';
import { suggestSettlement } from '../domain/settlement';
import {
  accounts, categoryById, commitTransaction, emptyDraft, holdings, lastUsed, parseContext, rememberUsed, settlementStatusList, type SplitRow,
} from '../useMoney';
import TxForm from './TxForm.vue';

/** 아래 탭바가 없는 화면에서는 바닥에 붙인다 */
defineProps<{ low?: boolean }>();

const text = ref('');
const input = ref<HTMLInputElement>();
const draft = ref<Draft | null>(null);
const split = ref<number | undefined>();
const title = ref('');
let parsedCategoryId: string | null = null;
let direct = false;

// 입력 예시: 비어 있을 때 placeholder로 돌아가며 보여 준다. 계좌·종목은 실제 별칭으로
const short = (a?: { name: string; aliases: string[] }) => (a ? (a.aliases[0] ?? a.name) : null);
const examples = computed(() => {
  const live = accounts.value.filter((a) => !a.archived);
  const card = short(live.find((a) => a.type === 'credit_card'));
  const [bankA, bankB] = live.filter((a) => a.type === 'bank').map(short);
  const stock = holdings.value.find((h) => !h.archived && h.symbol && !h.symbol.startsWith('FUND:') && !h.symbol.startsWith('CASH:'));
  // 종목 이름에서 숫자가 아닌 마지막 단어 (KODEX 200의 200만으로는 종목을 알아보기 어렵다)
  const stockWord = stock?.name.split(/\s+/).filter((w) => w.length >= 2 && !/^\d+$/.test(w)).pop();
  return [
    '점심 12000',
    card && `커피 4.5천 ${card}`,
    '택시 15000 어제',
    '월급 3000000',
    bankA && bankB && `이체 100000 ${bankA} ${bankB}`,
    card && `취소 12000 ${card}`,
    '훠궈 98300 2명',
    stockWord && `매수 ${stockWord} 1주 50000`,
  ].filter((e): e is string => !!e);
});
const tick = ref(0);
const placeholder = computed(() => examples.value[tick.value % examples.value.length] ?? '점심 12000');
let timer = 0;
onMounted(() => {
  if (new URLSearchParams(location.search).has('input')) input.value?.focus(); // 홈 화면 바로가기
  timer = window.setInterval(() => !text.value && tick.value++, 3000);
});
onUnmounted(() => clearInterval(timer));

/** 직접 입력: 마지막으로 쓴 계좌·결제수단으로 빈 폼 */
function openDirect() {
  const last = lastUsed();
  draft.value = emptyDraft({ ...(last.accountId && { accountId: last.accountId }), instrumentId: last.instrumentId });
  split.value = undefined;
  title.value = '직접 입력';
  parsedCategoryId = null;
  direct = true;
}

function submit() {
  if (!text.value.trim()) return openDirect();
  const result = parse(text.value, parseContext.value);
  if (!result.ok) return showToast(result.error);
  let d = result.draft;
  // 들어온 돈이면 정산 대기 중인 사람과 맞춰 본다 (이름·금액)
  if (d.type === 'income') {
    const match = suggestSettlement(settlementStatusList.value, { date: d.date, amount: d.amount, text: d.memo ?? '' });
    if (match) d = { ...d, settlementId: match.settlement.id };
  }
  draft.value = d;
  split.value = result.split;
  title.value = '이렇게 저장할까요?';
  parsedCategoryId = d.categoryId;
  direct = false;
}

async function onSave(d: Draft, rows: SplitRow[] | null | undefined) {
  draft.value = null;
  text.value = '';
  await commitTransaction(d, undefined, rows);
  if (direct) rememberUsed(d);
  showToast('저장했어요');
  // 정산 연결은 카테고리를 원결제 것으로 바꾸므로 키워드 학습 대상이 아니다
  if (!direct && !d.settlementId) await offerKeyword(d);
}

async function offerKeyword(d: Draft) {
  const word = keywordCandidate(d.memo);
  const category = categoryById(d.categoryId);
  if (!word || !category || d.categoryId === parsedCategoryId || category.keywords.includes(word)) return;
  const ok = await confirmDialog({ message: `'${word}'을(를) ${category.icon} ${category.name} 키워드로 추가할까요?` });
  if (ok) await save('categories', [{ ...category, keywords: [...category.keywords, word] }]);
}

// 모바일 뒤로 가기 = 창 닫기
closeOnBack(() => draft.value !== null, () => (draft.value = null));
</script>

<template>
  <form class="input-bar" :class="{ low }" @submit.prevent="submit">
    <input ref="input" v-model="text" class="input-bar__field" :placeholder="placeholder" enterkeyhint="send" />
    <van-button native-type="submit" type="primary" size="small" :disabled="!text.trim()">입력</van-button>
    <van-button size="small" @click="openDirect">직접</van-button>
  </form>
  <van-popup :show="draft !== null" position="bottom" round @click-overlay="draft = null">
    <TxForm v-if="draft" :key="JSON.stringify(draft)" :draft="draft" :split="split" :title="title" @save="onSave" @cancel="draft = null" />
  </van-popup>
</template>

<style scoped>
.input-bar {
  position: fixed; left: 0; right: 0; bottom: calc(50px + env(safe-area-inset-bottom));
  display: flex; gap: 8px; align-items: center; padding: 8px 12px; background: var(--paper); border-top: 2px solid var(--ink); z-index: 10;
}
.input-bar.low { bottom: 0; padding-bottom: calc(8px + env(safe-area-inset-bottom)); }
.input-bar__field {
  flex: 1; min-width: 0; height: 36px; box-sizing: border-box; padding: 0 12px; border: 0; outline: none;
  font: inherit; font-size: 13px; color: var(--ink); background: #fbf8ff; box-shadow: inset 0 0 0 2px var(--ink), inset 4px 4px 0 0 #e4daf8;
}
.input-bar__field:focus { box-shadow: inset 0 0 0 2px var(--pink-dark), inset 4px 4px 0 0 #e4daf8; }
</style>
