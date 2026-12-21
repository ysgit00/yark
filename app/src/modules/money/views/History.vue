<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { route } from '../../../core/router';
import TxList from '../components/TxList.vue';
import { addMonths } from '../domain/dates';
import { savingSign } from '../domain/stats';
import { openEdit, openRefund, removeTx } from '../editor';
import { formatWon } from '../format';
import { accounts, categories, instrumentById, today, transactions } from '../useMoney';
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

const items = computed(() =>
  transactions.value.filter(
    (t) =>
      t.date.startsWith(month.value) &&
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
const label = computed(() => `${Number(month.value.slice(0, 4))}년 ${Number(month.value.slice(5))}월`);
</script>

<template>
  <div class="month">
    <van-button size="small" aria-label="이전 달" @click="month = addMonths(month, -1)"><PixelIcon name="left" :size="12" /></van-button>
    <span class="month__label">{{ label }}</span>
    <van-button size="small" aria-label="다음 달" @click="month = addMonths(month, 1)"><PixelIcon name="right" :size="12" /></van-button>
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

  <div class="totals">
    <span>지출 {{ formatWon(total('expense')) }}</span>
    <span>수입 {{ formatWon(total('income')) }}</span>
  </div>

  <TxList :items="items" swipe @edit="openEdit" @refund="openRefund" @remove="removeTx" />
</template>

<style scoped>
.month { display: flex; align-items: center; justify-content: center; gap: 16px; padding: 12px; }
.month__label { font-family: var(--title-font); font-size: 14px; min-width: 100px; text-align: center; }
.chips { display: flex; gap: 8px; padding: 0 16px 8px; }
.filters { display: flex; gap: 8px; padding: 0 16px 8px; }
.filters select { flex: 1; min-width: 0; width: 0; text-overflow: ellipsis; padding: 6px 24px 6px 8px; border: 0; box-shadow: inset 0 0 0 2px var(--ink); background-color: #fff; font: inherit; color: var(--ink); }
.totals { display: flex; justify-content: space-between; padding: 4px 20px 12px; color: var(--van-text-color-2); font-size: 14px; }
</style>
