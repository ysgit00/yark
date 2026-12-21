// 통계: 월별 수입·지출·저축·상환, 카테고리별 지출, 카드별 사용, 월별 추이. 모두 사용일(거래 날짜) 기준.

import { addMonths, monthOf } from './dates';
import { isCard, type Account, type Instrument, type Transaction } from './types';

/** 저축·상환으로 보는 도착 계좌 유형 (입출금 계좌에서 여기로 옮긴 돈) */
const SAVING_TYPES = new Set<Account['type']>(['savings', 'deposit', 'brokerage', 'loan', 'other']);

export interface MonthSummary {
  income: number;
  expense: number;
  /** 입출금 → 적금·증권·대출 등 − 반대 방향. 음수면 저축에서 꺼내 씀 */
  saving: number;
  /** 수입 − 지출 − 저축·상환 */
  left: number;
}

export function monthSummary(transactions: Transaction[], accounts: Account[], month: string): MonthSummary {
  const type = new Map(accounts.map((a) => [a.id, a.type]));
  let income = 0, expense = 0, saving = 0;
  for (const t of transactions) {
    if (monthOf(t.date) !== month) continue;
    if (t.type === 'income') income += t.amount;
    else if (t.type === 'expense') expense += t.amount;
    else if (t.type === 'transfer') {
      const from = type.get(t.accountId), to = type.get(t.toAccountId ?? '');
      if (from === 'bank' && to && SAVING_TYPES.has(to)) saving += t.amount;
      else if (to === 'bank' && from && SAVING_TYPES.has(from)) saving -= t.amount;
    }
  }
  return { income, expense, saving, left: income - expense - saving };
}

export interface CategoryRow {
  categoryId: string | null;
  amount: number;
  previous: number;
  /** 그 달 지출 합계(양수 카테고리만) 대비 비율 0~1 */
  share: number;
}

/** 금액 큰 순. 합계가 0 이하인 카테고리(환급이 더 큰 달)는 맨 아래, 비율 0 */
export function categoryBreakdown(transactions: Transaction[], month: string): CategoryRow[] {
  const prevMonth = addMonths(month, -1);
  const now = new Map<string | null, number>(), prev = new Map<string | null, number>();
  for (const t of transactions) {
    if (t.type !== 'expense') continue;
    const m = monthOf(t.date);
    const into = m === month ? now : m === prevMonth ? prev : null;
    into?.set(t.categoryId, (into.get(t.categoryId) ?? 0) + t.amount);
  }
  const positive = [...now.values()].filter((v) => v > 0).reduce((a, b) => a + b, 0);
  return [...now.entries()]
    .map(([categoryId, amount]) => ({ categoryId, amount, previous: prev.get(categoryId) ?? 0, share: amount > 0 && positive ? amount / positive : 0 }))
    .sort((a, b) => b.amount - a.amount);
}

export interface CardUsage {
  /** 신용카드·후불은 계좌, 체크카드는 결제수단 */
  kind: 'account' | 'instrument';
  id: string;
  name: string;
  amount: number;
  previous: number;
}

/** 카드로 쓴 돈: 신용카드·후불 계좌의 지출 + 체크카드 결제수단의 지출. 환불은 빼고, 정산으로 받은 돈은 카드와 무관 */
export function cardUsage(transactions: Transaction[], accounts: Account[], instruments: Instrument[], month: string): CardUsage[] {
  const prevMonth = addMonths(month, -1);
  const cardAccounts = new Map(accounts.filter(isCard).map((a) => [a.id, a]));
  const checkCards = new Map(instruments.filter((i) => i.kind === 'check_card').map((i) => [i.id, i]));
  const rows = new Map<string, CardUsage>();
  for (const t of transactions) {
    if (t.type !== 'expense' || t.settlementId) continue;
    const m = monthOf(t.date);
    if (m !== month && m !== prevMonth) continue;
    const card = cardAccounts.get(t.accountId);
    const check = card ? undefined : checkCards.get(t.instrumentId ?? '');
    const key = card ? `account:${card.id}` : check ? `instrument:${check.id}` : null;
    if (!key) continue;
    const row = rows.get(key) ?? { kind: card ? 'account' : 'instrument', id: (card ?? check)!.id, name: (card ?? check)!.name, amount: 0, previous: 0 } as CardUsage;
    if (m === month) row.amount += t.amount;
    else row.previous += t.amount;
    rows.set(key, row);
  }
  return [...rows.values()].filter((r) => r.amount || r.previous).sort((a, b) => b.amount - a.amount || b.previous - a.previous);
}

/** month까지 최근 count개월 (시작 달 이전은 뺌), 오래된 달부터 */
export function monthlyTrend(transactions: Transaction[], accounts: Account[], month: string, count: number, startDate: string) {
  const first = monthOf(startDate);
  return Array.from({ length: count }, (_, i) => addMonths(month, i - count + 1))
    .filter((m) => m >= first)
    .map((m) => ({ month: m, ...monthSummary(transactions, accounts, m) }));
}
