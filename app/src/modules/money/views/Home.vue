<script setup lang="ts">
import { showConfirmDialog } from 'vant';
import { computed } from 'vue';
import { save, store, retryPending } from '../../../core/store';
import { go } from '../../../core/router';
import { settlementLabel, type SettlementStatus } from '../domain/settlement';
import type { Suggestion } from '../domain/suggestions';
import { openEdit, openNew, openRefund, removeTx } from '../editor';
import { formatDate, formatWon } from '../format';
import TxList from '../components/TxList.vue';
import {
  accountById, cards, cash, categories, emptyDraft, openSettlements, saveTransaction, settlements, suggestions, thisMonthSpending, transactions,
} from '../useMoney';

// 받을 돈: 정산 대기 중인 사람별 남은 금액
const owed = computed(() => openSettlements.value.reduce((sum, s) => sum + s.remaining, 0));
const owedLabel = (s: SettlementStatus) =>
  `${settlementLabel(s.settlement, settlements.value)} · ${s.original?.memo ?? ''}`;
async function closeSettlement(s: SettlementStatus) {
  const ok = await showConfirmDialog({ message: `${formatWon(s.remaining)}을(를) 안 받고 정산을 끝낼까요?` }).then(() => true, () => false);
  if (ok) await save('settlements', [{ ...s.settlement, closed: true }]);
}

const spent = computed(() => [...thisMonthSpending.value.values()].reduce((a, b) => a + b, 0));
const budget = computed(() =>
  categories.value.filter((c) => c.kind === 'expense' && !c.archived).reduce((sum, c) => sum + (c.monthlyBudget ?? 0), 0),
);
const budgetPercent = computed(() => (budget.value ? Math.min(100, Math.round((spent.value / budget.value) * 100)) : 0));
const recent = computed(() => transactions.value.slice(0, 8));
const visibleCards = computed(() => cards.value.filter((c) => c.dueThisMonth || c.dueNextMonth));

function label(s: Suggestion) {
  if (s.kind === 'card_payment') return `${accountById(s.cardAccountId)?.name} ${formatDate(s.date)} 대금`;
  return `${s.recurring.name} (${formatDate(s.date)})`;
}

function accept(s: Suggestion) {
  if (s.kind === 'card_payment') {
    const draft = emptyDraft({
      type: 'transfer', date: s.date, amount: s.amount, categoryId: null,
      accountId: s.fromAccountId ?? emptyDraft().accountId, toAccountId: s.cardAccountId,
      memo: `${accountById(s.cardAccountId)?.name} 대금`,
    });
    return openNew(draft, '카드 대금 이체');
  }
  const r = s.recurring;
  // 대출 계좌의 정기 항목 = 월급에서 빠지는 원금 상환: 지출이 아니라 남은 원금을 줄이는 잔액 조정
  const loan = accountById(r.accountId)?.type === 'loan';
  const draft = emptyDraft({
    date: s.date, amount: s.amount ?? 0, accountId: r.accountId, instrumentId: loan ? null : r.instrumentId,
    categoryId: loan ? null : r.categoryId, memo: r.memo ?? r.name, recurringId: r.id, ...(loan && { type: 'adjust' as const }),
  });
  if (s.amount === null) return openNew(draft, `${r.name} 금액 입력`);
  return saveTransaction(draft);
}

const skip = (s: Suggestion) =>
  s.kind === 'recurring' && save('recurring', [{ ...s.recurring, skippedMonths: [...s.recurring.skippedMonths, s.month] }]);
</script>

<template>
  <van-notice-bar v-if="store.pending.length" mode="link" color="#d93026" background="#fdecea" @click="retryPending">
    저장 실패 {{ store.pending.length }}건 · 눌러서 재시도
  </van-notice-bar>

  <section class="hero">
    <div class="hero__label">가용 현금</div>
    <div class="hero__value">{{ formatWon(cash) }}</div>
    <div class="hero__sub">입출금 잔액 − 이번·다음 달 카드 결제 예정</div>
  </section>

  <van-cell-group inset title="이번 달 지출">
    <van-cell :title="formatWon(spent)" :value="budget ? `예산 ${formatWon(budget)}` : '통계 보기'" is-link @click="go('stats')" />
    <div v-if="budget" class="progress"><van-progress :percentage="budgetPercent" :show-pivot="false" /></div>
  </van-cell-group>

  <van-cell-group v-if="visibleCards.length" inset title="카드 결제 예정">
    <van-cell v-for="c in visibleCards" :key="c.account.id" :title="c.account.name">
      <template #value>
        <div>이번 달 {{ formatWon(c.dueThisMonth) }}</div>
        <div class="muted">다음 달 {{ formatWon(c.dueNextMonth) }}</div>
      </template>
    </van-cell>
  </van-cell-group>

  <van-cell-group v-if="openSettlements.length" inset :title="`받을 돈 ${openSettlements.length}명 · ${formatWon(owed)}`">
    <van-cell
      v-for="s in openSettlements" :key="s.settlement.id" :title="owedLabel(s)" center
      :label="`${formatDate(s.original!.date)} 결제${s.received ? ` · ${formatWon(s.received)} 받음` : ''}`"
    >
      <template #value>
        <div>{{ formatWon(s.remaining) }}</div>
        <van-button size="mini" plain @click="closeSettlement(s)">끝내기</van-button>
      </template>
    </van-cell>
  </van-cell-group>

  <van-cell-group v-if="suggestions.length" inset title="할 일">
    <van-cell v-for="s in suggestions" :key="s.key" :title="label(s)" :label="s.amount !== null ? formatWon(s.amount) : '금액 입력 필요'" center>
      <template #value>
        <van-button v-if="s.kind === 'recurring'" size="mini" plain @click="skip(s)">건너뛰기</van-button>
        <van-button size="mini" type="primary" @click="accept(s)">등록</van-button>
      </template>
    </van-cell>
  </van-cell-group>

  <div class="section-title">최근 내역</div>
  <TxList :items="recent" swipe @edit="openEdit" @refund="openRefund" @remove="removeTx" />
</template>

<style scoped>
.hero { padding: 20px 16px 8px; }
.hero__label { color: var(--van-text-color-2); font-size: 13px; }
.hero__value { font-size: 28px; font-weight: 700; margin: 4px 0; }
.hero__sub { color: var(--van-text-color-3); font-size: 12px; }
.progress { padding: 0 16px 12px; background: #fff; }
.muted { color: var(--van-text-color-3); font-size: 12px; }
.section-title { padding: 16px 16px 8px; color: var(--van-text-color-2); font-size: 14px; }
</style>
