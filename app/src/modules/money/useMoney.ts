// 화면에서 쓰는 파생 데이터. 계산은 모두 domain/에 있고 여기서는 store와 연결만 한다.

import { computed, ref } from 'vue';
import { remove, rows, save, uuid } from '../../core/store';
import { today } from '../../core/today';
import { balances } from './domain/balance';
import { addMonths } from './domain/dates';
import type { ParseContext, Draft } from './domain/parser';
import { nameFromDesc, settlementStatuses } from './domain/settlement';
import { cardPaymentSuggestions, recurringSuggestions, valuationSuggestions } from './domain/suggestions';
import { applyTrades, holdingsByAccount, staleHoldings, type Holding, type Price } from './domain/holdings';
import { planetState } from './domain/planet';
import { budgetFor, budgetStatus, withMonthBudgets } from './domain/budget';
import { availableCash, cardStatuses } from './domain/summary';
import { isCard, isDebt, type Account, type CardCycle, type Category, type Instrument, type Recurring, type Settlement, type Transaction } from './domain/types';

export { today };
/** 내역 탭에서 검색 중인가 (검색 중에는 아래 채팅 입력창을 숨긴다) */
export const searching = ref(false);

const byOrder = <T extends { sortOrder: number }>(list: T[]) => [...list].sort((a, b) => a.sortOrder - b.sortOrder);

export const accounts = computed(() => byOrder(rows<Account>('accounts')));
export const instruments = computed(() => byOrder(rows<Instrument>('instruments')));
export const categories = computed(() => byOrder(rows<Category>('categories')));
export const cycles = computed(() => rows<CardCycle>('card_cycles'));
export const recurringRules = computed(() => rows<Recurring>('recurring'));
export const transactions = computed(() =>
  [...rows<Transaction>('transactions')].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
);
export const settlements = computed(() => rows<Settlement>('settlements'));
export const settlementStatusList = computed(() => settlementStatuses(settlements.value, transactions.value));
export const openSettlements = computed(() => settlementStatusList.value.filter((s) => !s.done && s.original));
export const settings = computed(() =>
  Object.fromEntries(rows<{ id: string; value: string }>('settings').map((r) => [r.id, r.value])),
);

export const accountById = (id: string | null) => accounts.value.find((a) => a.id === id);
export const categoryById = (id: string | null) => categories.value.find((c) => c.id === id);
export const instrumentById = (id: string | null) => instruments.value.find((i) => i.id === id);

export const balanceMap = computed(() => balances(transactions.value, today.value));
export const holdings = computed(() => byOrder(rows<Holding>('holdings')));
export const priceMap = computed(() => new Map(rows<Price>('prices').map((p) => [p.id, p])));
/** 매매를 반영한 오늘의 보유 종목 (종목·실현 손익) */
export const positions = computed(() => applyTrades(holdings.value, transactions.value, today.value));
export const heldNow = computed(() => positions.value.map((p) => p.holding));
const holdingsAt = (asOf: string) =>
  holdingsByAccount(asOf === today.value ? heldNow.value : applyTrades(holdings.value, transactions.value, asOf).map((p) => p.holding), priceMap.value, asOf, today.value);
/** 계좌별 보유 종목 평가 (오늘) */
export const holdingMap = computed(() => holdingsAt(today.value));
export const staleList = computed(() => staleHoldings(holdings.value, priceMap.value, today.value));
export const cards = computed(() => cardStatuses(accounts.value, cycles.value, transactions.value, today.value));
/** 결제일을 몰라 카드값에 못 넣는 카드 */
export const noCycleCards = computed(() => cards.value.filter((c) => c.unscheduled));
/** 결제일 규칙 추가 화면. 다음 달부터로 채운다: 첫 규칙은 이전 달에도 쓰이고, 다음 달까지는 고칠 수 있다 */
export const newCyclePath = (accountId: string) =>
  `settings/card_cycles/new?accountId=${encodeURIComponent(accountId)}&fromBillingMonth=${addMonths(today.value.slice(0, 7), 1)}`;
export const cash = computed(() => availableCash(accounts.value, cards.value, transactions.value, today.value));

/** 이번 달 예산 (월별 설정, 없으면 이전 달 값·기본값) */
export const monthBudget = computed(() => budgetFor(settings.value, categories.value, today.value.slice(0, 7)));
export const totalBudget = computed(() => monthBudget.value.total);
export const budget = computed(() => budgetStatus(transactions.value, withMonthBudgets(categories.value, monthBudget.value), totalBudget.value, today.value));
export const planet = computed(() => planetState(accounts.value, categories.value, transactions.value, today.value, holdingsAt, totalBudget.value));
export const suggestions = computed(() => [
  ...cardPaymentSuggestions(cards.value, today.value),
  ...recurringSuggestions(recurringRules.value, transactions.value, today.value, settings.value.startDate ?? '0000-00-00'),
  ...valuationSuggestions(heldNow.value, today.value),
]);

export const parseContext = computed<ParseContext>(() => ({
  accounts: accounts.value,
  instruments: instruments.value,
  categories: categories.value,
  defaultAccountId: settings.value.defaultAccountId ?? accounts.value[0]?.id ?? '',
  defaultExpenseCategoryId: settings.value.defaultExpenseCategoryId ?? null,
  today: today.value,
  holdings: holdings.value,
}));

export function emptyDraft(partial: Partial<Draft> = {}): Draft {
  return {
    date: today.value,
    type: 'expense',
    amount: 0,
    categoryId: settings.value.defaultExpenseCategoryId ?? null,
    accountId: parseContext.value.defaultAccountId,
    toAccountId: null,
    instrumentId: null,
    memo: null,
    billingMonth: null,
    originalId: null,
    recurringId: null,
    ...partial,
  };
}

/** 거래를 저장할 때마다 늘어난다 (홈의 저장 연출) */
export const savedCount = ref(0);

export function saveTransaction(draft: Draft, id?: string) {
  savedCount.value++;
  const existing = id ? transactions.value.find((t) => t.id === id) : undefined;
  const tx = { ...draft, id: id ?? uuid(), createdAt: existing?.createdAt ?? new Date().toISOString() };
  return save('transactions', [tx]);
}

/** 폼의 정산 칸: 나를 뺀 사람들 몫. id가 있으면 기존 정산 대상 */
export interface SplitRow {
  id?: string;
  name: string | null;
  amount: number;
}

/**
 * 거래 저장 + 정산.
 * split: undefined = 정산 칸을 건드리지 않음, null = 정산 없음, 배열 = 이 결제를 나눠 낼 사람들.
 * 받은 돈이 이미 연결된 사람은 목록에서 빠져도 지우지 않고 끝냄으로 둔다.
 * 받은 돈을 이름 없는 사람에게 연결하면 메모(입금 내역)의 이름으로 채운다.
 */
export async function commitTransaction(draft: Draft, id?: string, split?: SplitRow[] | null) {
  const txId = id ?? uuid();
  await saveTransaction(draft, txId);
  const now = settlements.value;
  if (split !== undefined) {
    const keep = (split ?? []).filter((r) => r.amount > 0);
    const rows: Settlement[] = keep.map((r) => ({ id: r.id ?? uuid(), txId, name: r.name?.trim() || null, amount: r.amount, closed: false }));
    const kept = new Set(rows.map((r) => r.id));
    const gone = now.filter((s) => s.txId === txId && !kept.has(s.id));
    const paid = new Set(transactions.value.filter((t) => t.settlementId).map((t) => t.settlementId));
    rows.push(...gone.filter((s) => paid.has(s.id)).map((s) => ({ ...s, closed: true })));
    if (rows.length) await save('settlements', rows);
    const drop = gone.filter((s) => !paid.has(s.id)).map((s) => s.id);
    if (drop.length) await remove('settlements', drop);
  }
  const target = draft.settlementId ? now.find((s) => s.id === draft.settlementId) : undefined;
  const name = target && !target.name ? nameFromDesc(draft.memo) : null;
  if (target && name) await save('settlements', [{ ...target, name }]);
  return txId;
}

/** 직접 입력의 기본 계좌·결제수단: 마지막으로 쓴 것 */
const LAST_KEY = 'yark:lastUsed';
export function lastUsed(): { accountId: string | null; instrumentId: string | null } {
  const v = JSON.parse(localStorage.getItem(LAST_KEY) ?? '{}');
  return {
    accountId: accountById(v.accountId ?? null) ? v.accountId : null,
    instrumentId: instrumentById(v.instrumentId ?? null) ? v.instrumentId : null,
  };
}
export const rememberUsed = (d: Draft) =>
  d.type === 'expense' && localStorage.setItem(LAST_KEY, JSON.stringify({ accountId: d.accountId, instrumentId: d.instrumentId }));

export const isCardAccount = (id: string | null) => {
  const a = accountById(id);
  return !!a && isCard(a);
};
/** 카드·후불·대출: 개시 잔액을 갚을 금액(양수)으로 입력받는다 */
export const isDebtAccount = (id: string | null) => {
  const a = accountById(id);
  return !!a && isDebt(a);
};

/** 요약 탭 '할 일' 개수 (홈의 행성창에 보인다) */
export const todoCount = computed(() => suggestions.value.length + noCycleCards.value.length);
