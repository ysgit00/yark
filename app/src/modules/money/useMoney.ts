// 화면에서 쓰는 파생 데이터. 계산은 모두 domain/에 있고 여기서는 store와 연결만 한다.

import { computed, ref } from 'vue';
import { rows, save, uuid } from '../../core/store';
import { balances } from './domain/balance';
import { todayKST } from './domain/dates';
import type { ParseContext, Draft } from './domain/parser';
import { cardPaymentSuggestions, recurringSuggestions } from './domain/suggestions';
import { availableCash, cardStatuses, spendingByCategory } from './domain/summary';
import type { Account, CardCycle, Category, Instrument, Recurring, Transaction } from './domain/types';

/** 날짜가 바뀌어도 화면이 따라가도록 1분마다 갱신 */
export const today = ref(todayKST());
setInterval(() => (today.value = todayKST()), 60_000);

const byOrder = <T extends { sortOrder: number }>(list: T[]) => [...list].sort((a, b) => a.sortOrder - b.sortOrder);

export const accounts = computed(() => byOrder(rows<Account>('accounts')));
export const instruments = computed(() => byOrder(rows<Instrument>('instruments')));
export const categories = computed(() => byOrder(rows<Category>('categories')));
export const cycles = computed(() => rows<CardCycle>('card_cycles'));
export const recurringRules = computed(() => rows<Recurring>('recurring'));
export const transactions = computed(() =>
  [...rows<Transaction>('transactions')].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
);
export const settings = computed(() =>
  Object.fromEntries(rows<{ id: string; value: string }>('settings').map((r) => [r.id, r.value])),
);

export const accountById = (id: string | null) => accounts.value.find((a) => a.id === id);
export const categoryById = (id: string | null) => categories.value.find((c) => c.id === id);
export const instrumentById = (id: string | null) => instruments.value.find((i) => i.id === id);

export const balanceMap = computed(() => balances(transactions.value, today.value));
export const cards = computed(() => cardStatuses(accounts.value, cycles.value, transactions.value, today.value));
export const cash = computed(() => availableCash(accounts.value, cards.value, transactions.value, today.value));
export const thisMonthSpending = computed(() => spendingByCategory(transactions.value, today.value.slice(0, 7)));

export const suggestions = computed(() => [
  ...cardPaymentSuggestions(cards.value, today.value),
  ...recurringSuggestions(recurringRules.value, transactions.value, today.value, settings.value.startDate ?? '0000-00-00'),
]);

export const parseContext = computed<ParseContext>(() => ({
  accounts: accounts.value,
  instruments: instruments.value,
  categories: categories.value,
  defaultAccountId: settings.value.defaultAccountId ?? accounts.value[0]?.id ?? '',
  defaultExpenseCategoryId: settings.value.defaultExpenseCategoryId ?? null,
  today: today.value,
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

export function saveTransaction(draft: Draft, id?: string) {
  const existing = id ? transactions.value.find((t) => t.id === id) : undefined;
  const tx = { ...draft, id: id ?? uuid(), createdAt: existing?.createdAt ?? new Date().toISOString() };
  return save('transactions', [tx]);
}

export const isCardAccount = (id: string | null) => {
  const t = accountById(id)?.type;
  return t === 'credit_card' || t === 'postpaid';
};
/** 카드·후불·대출: 개시 잔액을 갚을 금액(양수)으로 입력받는다 */
export const isDebtAccount = (id: string | null) => isCardAccount(id) || accountById(id)?.type === 'loan';
