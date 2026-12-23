<script setup lang="ts">
// 내역: 한 달 보기 + 전체 기간 검색(돋보기). 검색 규칙은 domain/search.ts
import { computed, nextTick, onUnmounted, ref, watch } from 'vue';
import { closeOnBack } from '../../../core/backLayer';
import { route } from '../../../core/router';
import TxList from '../components/TxList.vue';
import { addMonths } from '../domain/dates';
import { groupByMonth, search, searchIndex } from '../domain/search';
import { savingSign } from '../domain/stats';
import { openEdit, openRefund, removeTx } from '../editor';
import { formatWon } from '../format';
import { accounts, categories, holdings, instrumentById, instruments, searching, today, transactions } from '../useMoney';
import PixelIcon from '../../../core/pixel/PixelIcon.vue';

const month = ref(today.value.slice(0, 7));
const accountId = ref<string | null>(null);
const categoryId = ref<string | null>(null);
/** 통계의 '카테고리 없음'에서 왔을 때 */
const noCategory = ref(false);
/** 통계의 체크카드 사용에서 왔을 때 (선택 상자 없이 칩으로 표시) */
const instrumentId = ref<string | null>(null);
/** 유형: 저축·상환은 통계와 같은 기준의 이체만 */
type Kind = 'expense' | 'income' | 'saving' | 'trade';
const KINDS: [Kind, string][] = [['expense', '지출'], ['income', '수입'], ['saving', '저축·상환'], ['trade', '매매']];
const kind = ref<Kind | null>(null);
const typeOf = computed(() => new Map(accounts.value.map((a) => [a.id, a.type])));

// 통계에서 누르면 #/history/<월>/<category|account|instrument|type>/<id>
watch(
  route,
  ([page, m, by, id]) => {
    if (page !== 'history' || !m || !/^\d{4}-\d{2}$/.test(m)) return;
    month.value = m;
    accountId.value = by === 'account' ? id! : null;
    categoryId.value = by === 'category' && id !== 'none' ? id! : null;
    noCategory.value = by === 'category' && id === 'none';
    instrumentId.value = by === 'instrument' ? id! : null;
    kind.value = by === 'type' && KINDS.some(([k]) => k === id) ? (id as Kind) : null;
  },
  { immediate: true },
);
watch(categoryId, (v) => v && (noCategory.value = false));

// ── 검색: 월 대신 전체 기간. 계좌·카테고리·유형 필터는 같이 쓴다 ──
const PAGE = 50;
/** 입력 칸의 글자. 0.15초 멈추면 query로 옮겨 찾는다: 치는 중간 글자('스탑')마다 목록을 다시 그리지 않게 */
const typed = ref('');
const query = ref('');
let timer = 0;
function onType(e: Event) {
  typed.value = (e.target as HTMLInputElement).value;
  clearTimeout(timer);
  timer = window.setTimeout(() => (query.value = typed.value), 150);
}
/** 키보드의 검색 키: 기다리지 않고 찾고 키보드를 내린다 */
function searchNow() {
  clearTimeout(timer);
  searchInput.value?.blur(); // 조합 중이던 글자가 여기서 확정된다
  clearTimeout(timer);
  query.value = typed.value;
}
const limit = ref(PAGE);
const searchInput = ref<HTMLInputElement>();
function openSearch() {
  searching.value = true;
  nextTick(() => searchInput.value?.focus());
}
function closeSearch() {
  clearTimeout(timer);
  searching.value = false;
  typed.value = query.value = '';
}
closeOnBack(() => searching.value, closeSearch);
// 다른 탭으로 나가면 검색도 끝
onUnmounted(() => {
  clearTimeout(timer);
  searching.value = false;
});
const index = computed(() =>
  searching.value
    ? searchIndex(transactions.value, { accounts: accounts.value, categories: categories.value, instruments: instruments.value, holdings: holdings.value })
    : [],
);
/** 검색어나 필터가 있어야 결과를 보여 준다 */
const asked = computed(() => Boolean(query.value.trim() || accountId.value || categoryId.value || kind.value || instrumentId.value || noCategory.value));
watch([query, accountId, categoryId, kind], () => (limit.value = PAGE));

const items = computed(() =>
  (searching.value ? (asked.value ? search(index.value, query.value) : []) : transactions.value).filter(
    (t) =>
      (searching.value || t.date.startsWith(month.value)) &&
      (!accountId.value || t.accountId === accountId.value || t.toAccountId === accountId.value) &&
      (!categoryId.value || t.categoryId === categoryId.value) &&
      (!noCategory.value || (t.type === 'expense' && !t.categoryId)) &&
      (!instrumentId.value || t.instrumentId === instrumentId.value) &&
      matchesKind(t),
  ),
);
function matchesKind(t: (typeof transactions.value)[number]) {
  if (!kind.value) return true;
  if (kind.value === 'saving') return savingSign(t, typeOf.value) !== 0;
  if (kind.value === 'trade') return t.type === 'buy' || t.type === 'sell';
  return t.type === kind.value;
}
const total = (type: 'expense' | 'income') => items.value.filter((t) => t.type === type).reduce((s, t) => s + t.amount, 0);
const monthLabel = (m: string) => `${Number(m.slice(0, 4))}년 ${Number(m.slice(5))}월`;
/** 월별 묶음. 소계는 전체로, 그리는 줄은 limit까지만 */
const groups = computed(() => {
  let left = limit.value;
  return groupByMonth(items.value).flatMap((g) => {
    const visible = g.items.slice(0, Math.max(0, left));
    left -= visible.length;
    return visible.length ? [{ ...g, visible }] : [];
  });
});
const subtotal = (g: { items: unknown[]; expense: number; income: number }) =>
  [`${g.items.length}건`, g.expense && `지출 ${formatWon(g.expense)}`, g.income && `수입 ${formatWon(g.income)}`].filter(Boolean).join(' · ');
</script>

<template>
  <form v-if="searching" class="search" role="search" @submit.prevent="searchNow">
    <!-- v-model은 한글 조합이 끝나야 값을 바꾸므로, 치는 대로 찾게 input 이벤트를 직접 받는다 -->
    <input ref="searchInput" :value="typed" type="search" class="search__field" aria-label="내역 검색" placeholder="가게, 카테고리, 계좌, 금액" enterkeyhint="search" @input="onType" />
    <van-button size="small" native-type="button" @click="closeSearch">닫기</van-button>
  </form>
  <div v-else class="month">
    <van-button size="small" aria-label="이전 달" @click="month = addMonths(month, -1)"><PixelIcon name="left" :size="12" /></van-button>
    <span class="month__label">{{ monthLabel(month) }}</span>
    <van-button size="small" aria-label="다음 달" @click="month = addMonths(month, 1)"><PixelIcon name="right" :size="12" /></van-button>
    <van-button size="small" class="month__search" aria-label="전체 기간 검색" @click="openSearch"><PixelIcon name="search" :size="14" /></van-button>
  </div>

  <div class="filters">
    <select v-model="accountId">
      <option :value="null">계좌 전체</option>
      <option v-for="a in accounts" :key="a.id" :value="a.id">{{ a.name }}</option>
    </select>
    <select v-model="categoryId">
      <option :value="null">카테고리</option>
      <option v-for="c in categories" :key="c.id" :value="c.id">{{ c.name }}</option>
    </select>
    <select v-model="kind" aria-label="유형">
      <option :value="null">유형 전체</option>
      <option v-for="[k, l] in KINDS" :key="k" :value="k">{{ l }}</option>
    </select>
  </div>

  <div v-if="instrumentId || noCategory" class="chips">
    <van-tag v-if="instrumentId" closeable size="medium" type="primary" @close="instrumentId = null">{{ instrumentById(instrumentId)?.name }}</van-tag>
    <van-tag v-if="noCategory" closeable size="medium" type="primary" @close="noCategory = false">카테고리 없음</van-tag>
  </div>

  <div v-if="!searching || asked" class="totals">
    <span v-if="searching">{{ items.length }}건</span>
    <span>지출 {{ formatWon(total('expense')) }}</span>
    <span>수입 {{ formatWon(total('income')) }}</span>
  </div>

  <TxList v-if="!searching" :items="items" swipe @edit="openEdit" @refund="openRefund" @remove="removeTx" />
  <p v-else-if="!asked" class="hint">전체 기간에서 찾아요. 여러 단어를 쓰면 모두 맞는 내역만 나와요.<br />예: 스타벅스 네페, 12000</p>
  <TxList v-else-if="!items.length" :items="[]" empty="찾은 내역이 없어요" />
  <template v-else>
    <section v-for="g in groups" :key="g.month">
      <div class="group"><b>{{ monthLabel(g.month) }}</b><span>{{ subtotal(g) }}</span></div>
      <TxList :items="g.visible" swipe @edit="openEdit" @refund="openRefund" @remove="removeTx" />
    </section>
    <div v-if="items.length > limit" class="more"><van-button block @click="limit += PAGE">더 보기 ({{ items.length - limit }}건 남음)</van-button></div>
  </template>
</template>

<style scoped>
.month { display: flex; align-items: center; gap: 8px; padding: 12px 16px; }
.month__search { margin-left: auto; }
.search { display: flex; align-items: center; gap: 8px; padding: 12px 16px; }
.search__field { flex: 1; min-width: 0; height: 32px; box-sizing: border-box; padding: 0 10px; border: 0; border-radius: 0; outline: none; appearance: none; font: inherit; font-size: 13px; color: var(--ink); background: #fff; box-shadow: inset 0 0 0 2px var(--ink); }
.search__field:focus { box-shadow: inset 0 0 0 2px var(--pink-dark); }
.hint { margin: 0; padding: 12px 20px; font-size: 13px; line-height: 1.6; color: var(--van-text-color-2); }
.group { display: flex; justify-content: space-between; gap: 8px; padding: 14px 20px 8px; font-size: 12px; color: var(--van-text-color-2); }
.more { padding: 16px; }
.month__label { font-family: var(--title-font); font-size: 14px; min-width: 100px; text-align: center; }
.chips { display: flex; gap: 8px; padding: 0 16px 8px; }
.filters { display: flex; gap: 8px; padding: 0 16px 8px; }
.filters select { flex: 1; min-width: 0; width: 0; text-overflow: ellipsis; padding: 6px 24px 6px 8px; border: 0; box-shadow: inset 0 0 0 2px var(--ink); background-color: #fff; font: inherit; color: var(--ink); }
.totals { display: flex; justify-content: space-between; padding: 4px 20px 12px; color: var(--van-text-color-2); font-size: 14px; }
</style>
