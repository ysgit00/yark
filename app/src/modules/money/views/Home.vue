<script setup lang="ts">
import { closeOnBack, confirmDialog } from '../../../core/backLayer';
import { computed, ref } from 'vue';
import { save, store, retryPending } from '../../../core/store';
import { go } from '../../../core/router';
import { settlementLabel, type SettlementStatus } from '../domain/settlement';
import { monthSummary } from '../domain/stats';
import type { Suggestion } from '../domain/suggestions';
import { CASH_USD } from '../domain/holdings';
import { openEdit, openNew, openRefund, openSettlementEdit, removeTx } from '../editor';
import { formatDate, formatWon } from '../format';
import HomeHero from '../components/HomeHero.vue';
import PixelIcon from '../../../core/pixel/PixelIcon.vue';
import TxList from '../components/TxList.vue';
import {
  accountById, accounts, budget, cards, emptyDraft, holdings, newCyclePath, openSettlements, saveTransaction, settlements, suggestions, today, transactions,
} from '../useMoney';

// 받을 돈: 정산 대기 중인 사람별 남은 금액
const owed = computed(() => openSettlements.value.reduce((sum, s) => sum + s.remaining, 0));
const owedLabel = (s: SettlementStatus) =>
  `${settlementLabel(s.settlement, settlements.value)} · ${s.original?.memo ?? ''}`;
/** 받음: 남은 금액·정산 연결이 채워진 수입 입력 창 (금액·계좌는 실제 받은 대로 고쳐서 저장) */
function receiveSettlement(s: SettlementStatus) {
  const name = settlementLabel(s.settlement, settlements.value);
  openNew(emptyDraft({ type: 'income', amount: s.remaining, categoryId: null, memo: owedLabel(s), settlementId: s.settlement.id }), `${name}에게 받은 돈`);
}
async function closeSettlement(s: SettlementStatus) {
  const ok = await confirmDialog({ message: `${formatWon(s.remaining)}을(를) 안 받고 정산을 끝낼까요?` });
  if (ok) await save('settlements', [{ ...s.settlement, closed: true }]);
}

const spent = computed(() => monthSummary(transactions.value, accounts.value, today.value.slice(0, 7)).expense);
const recent = computed(() => transactions.value.slice(0, 5));
/** 결제일을 몰라 카드값에 못 넣는 카드 */
const noCycleCards = computed(() => cards.value.filter((c) => c.unscheduled));
const visibleCards = computed(() => cards.value.filter((c) => c.dueThisMonth || c.dueNextMonth));
const cardsThisMonth = computed(() => visibleCards.value.reduce((s, c) => s + c.dueThisMonth, 0));
const cardsNextMonth = computed(() => visibleCards.value.reduce((s, c) => s + c.dueNextMonth, 0));
const cardsOpen = ref(false);
const owedOpen = ref(false);
const owedSummary = computed(() => {
  const [first, ...rest] = openSettlements.value;
  return first ? `${owedLabel(first)}${rest.length ? ` 외 ${rest.length}명` : ''}` : '';
});

function label(s: Suggestion) {
  if (s.kind === 'card_payment') return `${accountById(s.cardAccountId)?.name} ${formatDate(s.date)} 대금`;
  if (s.kind === 'valuation') return `${accountById(s.holding.accountId)?.name} · ${s.holding.name} ${isUsd(s) ? '달러 예수금' : '평가금액'} 맞추기`;
  return `${s.recurring.name} (${formatDate(s.date)})`;
}
const isUsd = (s: Suggestion) => s.kind === 'valuation' && s.holding.symbol === CASH_USD;
function sub(s: Suggestion) {
  if (s.kind === 'valuation') return s.amount === null ? '평가금액 없음' : `지금 ${isUsd(s) ? `$${s.amount}` : formatWon(s.amount)}`;
  return s.amount !== null ? formatWon(s.amount) : '금액 입력 필요';
}

// 평가금액 맞추기: 입력한 값이 되도록 스냅샷(시트의 holdings 행)을 그 차이만큼 고친다 (매매 기록은 그대로)
const valuing = ref<Extract<Suggestion, { kind: 'valuation' }> | null>(null);
const actual = ref('');
async function saveValuation() {
  const s = valuing.value;
  const raw = s && holdings.value.find((h) => h.id === s.holding.id);
  const v = Number(actual.value);
  valuing.value = null;
  actual.value = '';
  if (!s || !raw || !Number.isFinite(v)) return;
  const patch = isUsd(s)
    ? { quantity: raw.quantity + v - s.holding.quantity }
    : { manualValue: (raw.manualValue ?? 0) + Math.round(v) - (s.holding.manualValue ?? 0) };
  await save('holdings', [{ ...raw, ...patch, valuedAt: today.value }]);
}

function accept(s: Suggestion) {
  if (s.kind === 'valuation') {
    actual.value = s.amount === null ? '' : String(s.amount);
    valuing.value = s;
    return;
  }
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

function skip(s: Suggestion) {
  if (s.kind === 'recurring') return save('recurring', [{ ...s.recurring, skippedMonths: [...s.recurring.skippedMonths, s.month] }]);
  // 평가금액이 그대로면: 이번 달은 맞춘 것으로
  if (s.kind === 'valuation') return save('holdings', [{ ...holdings.value.find((h) => h.id === s.holding.id)!, valuedAt: today.value }]);
}

// 모바일 뒤로 가기 = 대화상자 닫기 (취소와 같음)
closeOnBack(() => valuing.value !== null, () => (valuing.value = null));
</script>

<template>
  <van-notice-bar v-if="store.pending.length" mode="link" color="#d93026" background="#fdecea" @click="retryPending">
    저장 실패 {{ store.pending.length }}건 · 눌러서 재시도
  </van-notice-bar>

  <HomeHero />

  <van-cell-group v-if="suggestions.length || noCycleCards.length" inset title="할 일">
    <van-cell
      v-for="c in noCycleCards" :key="c.account.id" :title="`${c.account.name} 결제일 규칙 추가`" is-link center
      :label="`갚을 금액 ${formatWon(c.unscheduled!)}이 카드값에 안 나와요`" @click="go(newCyclePath(c.account.id))"
    />
    <van-cell v-for="s in suggestions" :key="s.key" :title="label(s)" :label="sub(s)" center>
      <template #value>
        <van-button v-if="s.kind === 'recurring'" size="mini" plain @click="skip(s)">건너뛰기</van-button>
        <van-button v-if="s.kind === 'valuation'" size="mini" plain @click="skip(s)">그대로</van-button>
        <van-button size="mini" type="primary" @click="accept(s)">{{ s.kind === 'valuation' ? '입력' : '등록' }}</van-button>
      </template>
    </van-cell>
  </van-cell-group>

  <van-cell-group inset title="이번 달 지출">
    <van-cell v-if="!budget" :title="formatWon(spent)" value="통계 보기" is-link @click="go('stats')" />
    <van-cell v-else clickable class="budget" @click="go('stats')">
      <template #title>
        <div class="budget__bar"><div class="budget__fill" :class="{ over: budget.rate > 1 }" :style="{ width: `${Math.min(1, budget.rate) * 100}%` }" /></div>
        <div class="budget__row"><span>{{ formatWon(budget.spent) }} / 예산 {{ formatWon(budget.total) }}</span><span>{{ Math.round(budget.rate * 100) }}%</span></div>
        <div class="muted">
          <template v-if="budget.remaining >= 0">남은 돈 {{ formatWon(budget.remaining) }} · 하루 {{ formatWon(budget.perDay) }}</template>
          <template v-else>{{ formatWon(-budget.remaining) }} 넘었어요</template>
        </div>
        <div v-if="budget.warnings.length" class="budget__warn">
          ⚠ {{ budget.warnings.map((w) => `${w.category.name} ${Math.round(w.rate * 100)}%`).join(' · ') }}
        </div>
      </template>
    </van-cell>
  </van-cell-group>

  <van-cell-group v-if="visibleCards.length" inset title="카드값">
    <van-cell is-link :arrow-direction="cardsOpen ? 'up' : 'down'" :label="cardsOpen ? undefined : visibleCards.map((c) => c.account.name).join(' · ')" @click="cardsOpen = !cardsOpen">
      <template #title>이번 달 {{ formatWon(cardsThisMonth) }}</template>
      <template #value>다음 달 {{ formatWon(cardsNextMonth) }}</template>
    </van-cell>
    <template v-if="cardsOpen">
      <van-cell v-for="c in visibleCards" :key="c.account.id" :title="c.account.name" class="card-row">
        <template #value>{{ formatWon(c.dueThisMonth) }} · {{ formatWon(c.dueNextMonth) }}</template>
      </van-cell>
    </template>
  </van-cell-group>

  <van-cell-group v-if="openSettlements.length" inset title="받을 돈">
    <van-cell
      :title="`${openSettlements.length}명 · ${formatWon(owed)}`" is-link :arrow-direction="owedOpen ? 'up' : 'down'"
      :label="owedOpen ? undefined : owedSummary" @click="owedOpen = !owedOpen"
    />
    <van-cell
      v-for="s in owedOpen ? openSettlements : []" :key="s.settlement.id" :title="owedLabel(s)" center clickable
      :label="`${formatDate(s.original!.date)} 결제${s.received ? ` · ${formatWon(s.received)} 받음` : ''}`"
      @click="openSettlementEdit(s.original!)"
    >
      <template #value>
        <div>{{ formatWon(s.remaining) }}</div>
        <span class="owed-btns" @click.stop>
          <van-button size="mini" plain aria-label="받음" title="받음" @click="receiveSettlement(s)"><PixelIcon name="check" :size="14" /></van-button>
          <van-button size="mini" plain aria-label="안 받기" title="안 받기" @click="closeSettlement(s)"><PixelIcon name="ban" :size="14" /></van-button>
        </span>
      </template>
    </van-cell>
  </van-cell-group>

  <van-dialog
    :show="valuing !== null" :title="valuing ? label(valuing) : ''" show-cancel-button confirm-button-text="맞추기"
    @confirm="saveValuation" @cancel="valuing = null"
  >
    <van-field v-model="actual" type="number" :label="valuing && isUsd(valuing) ? '달러' : '평가금액'" placeholder="증권 앱에 보이는 값" />
  </van-dialog>

  <div class="section-title">최근 내역</div>
  <TxList :items="recent" swipe @edit="openEdit" @refund="openRefund" @remove="removeTx" />
</template>

<style scoped>
.muted { color: var(--van-text-color-3); font-size: 12px; }
.owed-btns { display: inline-flex; gap: 4px; }
.budget__bar { height: 10px; background: #efe6ff; box-shadow: inset 0 0 0 2px var(--ink); overflow: hidden; }
.budget__fill { height: 100%; background: repeating-linear-gradient(90deg, var(--mint) 0 6px, #a8f0e4 6px 8px); }
.budget__fill.over { background: repeating-linear-gradient(90deg, var(--pink) 0 6px, #ff8cc0 6px 8px); }
.budget__row { display: flex; justify-content: space-between; margin-top: 6px; }
.budget__warn { margin-top: 4px; font-size: 12px; color: var(--pink-dark); }
.card-row { font-size: 12px; }
.section-title { padding: 16px 16px 8px; color: var(--ink); font-size: 12px; }
</style>
