// 테스트용 가짜 계좌 구성 (scripts/seed.data.example.json과 비슷함)
import type { Draft } from './parser';
import type { Account, CardCycle, Category, Instrument, Recurring, Transaction } from './types';

const account = (id: string, name: string, type: Account['type'], aliases: string[], linked: string | null = null): Account => ({
  id, name, type, aliases, number: null, linkedAccountId: linked, maturityDate: null, sortOrder: 0, archived: false,
});

export const accounts: Account[] = [
  account('bankA', 'A은행', 'bank', ['A']),
  account('bankB', 'B은행', 'bank', ['B']),
  account('transit', '후불교통', 'postpaid', ['교통', '후불'], 'bankB'),
  account('cardC', 'C카드', 'credit_card', ['C'], 'bankA'),
  account('cardD', 'D카드', 'credit_card', ['D'], 'bankA'),
  account('naverMoney', '네이버페이 머니', 'bank', ['네페머니'], 'bankA'),
];

export const instruments: Instrument[] = [
  { id: 'checkA', name: 'A 체크카드', kind: 'check_card', accountId: 'bankA', aliases: ['A체크', '체크'], sortOrder: 0, archived: false },
  { id: 'naverpay', name: '네이버페이', kind: 'easy_pay', accountId: 'naverMoney', aliases: ['네페', '네이버'], sortOrder: 0, archived: false },
];

export const cycle = (accountId: string, payDay: number, fromBillingMonth = '2027-01', cutoffMonthOffset = -1, cutoffDay: CardCycle['cutoffDay'] = 'end'): CardCycle => ({
  id: `${accountId}-${fromBillingMonth}`, accountId, fromBillingMonth, payDay, cutoffMonthOffset, cutoffDay,
});

export const cycles: CardCycle[] = [cycle('transit', 7), cycle('cardC', 15), cycle('cardD', 12)];

const category = (id: string, kind: Category['kind'], name: string, keywords: string[]): Category => ({
  id, kind, name, icon: '', keywords, monthlyBudget: null, sortOrder: 0, archived: false,
});

export const categories: Category[] = [
  category('food', 'expense', '식비', ['점심', '저녁', '배달']),
  category('cafe', 'expense', '카페·간식', ['커피', '카페', '배달커피']),
  category('transport', 'expense', '교통', ['택시', '카카오T']),
  category('etc', 'expense', '기타', []),
  category('salary', 'income', '급여', ['월급']),
  category('etcIncome', 'income', '기타수입', ['환급']),
];

let seq = 0;
export function tx(partial: Partial<Transaction> & Pick<Transaction, 'type' | 'amount' | 'accountId'>): Transaction {
  return {
    id: `t${++seq}`, date: '2027-01-01', categoryId: null, toAccountId: null, instrumentId: null, memo: null,
    billingMonth: null, originalId: null, recurringId: null, createdAt: '', ...partial,
  };
}

export function recurring(partial: Partial<Recurring> = {}): Recurring {
  return {
    id: 'rTransit', name: '교통비', amount: null, dayOfMonth: 'end', accountId: 'transit', instrumentId: null,
    categoryId: 'transport', memo: null, active: true, skippedMonths: [], ...partial,
  };
}

export function emptyDraftFixture(partial: Partial<Draft> = {}): Draft {
  return {
    date: '2027-01-10', type: 'expense', amount: 0, categoryId: null, accountId: 'bankA', toAccountId: null, instrumentId: null,
    memo: null, billingMonth: null, originalId: null, recurringId: null, ...partial,
  };
}
