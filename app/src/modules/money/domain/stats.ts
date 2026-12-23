// 통계: 월·연 단위 수입·지출·저축·상환, 카테고리별 지출, 카드별 사용, 월별 추이. 모두 사용일(거래 날짜) 기준.

import { addMonths, monthOf } from './dates';
import { isCard, type Account, type Instrument, type Transaction } from './types';

/** 저축·상환으로 보는 도착 계좌 유형 (입출금 계좌에서 여기로 옮긴 돈) */
const SAVING_TYPES = new Set<Account['type']>(['savings', 'deposit', 'brokerage', 'loan', 'other']);

/** 집계할 기간: 이 날짜를 넣을지 */
export type Period = (date: string) => boolean;
export const inMonth = (month: string): Period => (date) => monthOf(date) === month;
const never: Period = () => false;

export interface MonthSummary {
  income: number;
  expense: number;
  /** 입출금 → 적금·증권·대출 등 − 반대 방향. 음수면 저축에서 꺼내 씀 */
  saving: number;
  /** 수입 − 지출 − 저축·상환 */
  left: number;
}

/** 저축·상환 계산에 쓰는 이체의 부호: 입출금 → 저축 +1, 저축 → 입출금 −1, 그 밖은 0 */
export function savingSign(t: Transaction, typeOf: Map<string, Account['type']>): 1 | -1 | 0 {
  if (t.type !== 'transfer') return 0;
  const from = typeOf.get(t.accountId), to = typeOf.get(t.toAccountId ?? '');
  if (from === 'bank' && to && SAVING_TYPES.has(to)) return 1;
  if (to === 'bank' && from && SAVING_TYPES.has(from)) return -1;
  return 0;
}

export const monthSummary = (transactions: Transaction[], accounts: Account[], month: string) =>
  summarize(transactions, accounts, inMonth(month));

export function summarize(transactions: Transaction[], accounts: Account[], period: Period): MonthSummary {
  const type = new Map(accounts.map((a) => [a.id, a.type]));
  let income = 0, expense = 0, saving = 0;
  for (const t of transactions) {
    if (!period(t.date)) continue;
    if (t.type === 'income') income += t.amount;
    else if (t.type === 'expense') expense += t.amount;
    else saving += savingSign(t, type) * t.amount;
  }
  return { income, expense, saving, left: income - expense - saving };
}

export interface CategoryRow {
  categoryId: string | null;
  amount: number;
  previous: number;
  /** 그 기간 지출 합계(양수 카테고리만) 대비 비율 0~1 */
  share: number;
}

/** 금액 큰 순. 합계가 0 이하인 카테고리(환급이 더 큰 기간)는 맨 아래, 비율 0 */
export function categoryBreakdown(transactions: Transaction[], period: Period, before: Period = never): CategoryRow[] {
  const now = new Map<string | null, number>(), prev = new Map<string | null, number>();
  for (const t of transactions) {
    if (t.type !== 'expense') continue;
    const into = period(t.date) ? now : before(t.date) ? prev : null;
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
export function cardUsage(transactions: Transaction[], accounts: Account[], instruments: Instrument[], period: Period, before: Period = never): CardUsage[] {
  const cardAccounts = new Map(accounts.filter(isCard).map((a) => [a.id, a]));
  const checkCards = new Map(instruments.filter((i) => i.kind === 'check_card').map((i) => [i.id, i]));
  const rows = new Map<string, CardUsage>();
  for (const t of transactions) {
    if (t.type !== 'expense' || t.settlementId) continue;
    const now = period(t.date);
    if (!now && !before(t.date)) continue;
    const card = cardAccounts.get(t.accountId);
    const check = card ? undefined : checkCards.get(t.instrumentId ?? '');
    const key = card ? `account:${card.id}` : check ? `instrument:${check.id}` : null;
    if (!key) continue;
    const row = rows.get(key) ?? { kind: card ? 'account' : 'instrument', id: (card ?? check)!.id, name: (card ?? check)!.name, amount: 0, previous: 0 } as CardUsage;
    if (now) row.amount += t.amount;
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

export interface YearRange {
  period: Period;
  /** 작년 같은 기간 (올해면 오늘 날짜까지). 작년 1월 1일부터 기록이 있을 때만 */
  previous: Period | null;
  /** 월평균에 쓰는 달: 처음부터 끝까지 기록한 달만 (진행 중인 달, 중간에 시작한 달은 뺀다) */
  fullMonths: string[];
}

export function yearRange(year: string, today: string, startDate: string): YearRange {
  const lastYear = String(Number(year) - 1);
  const until = year === today.slice(0, 4) ? `${lastYear}${today.slice(4)}` : `${lastYear}-12-31`;
  return {
    period: (date) => date.startsWith(`${year}-`),
    previous: startDate <= `${lastYear}-01-01` ? (date) => date.startsWith(`${lastYear}-`) && date <= until : null,
    fullMonths: monthsOf(year).filter((m) => `${m}-01` >= startDate && m < monthOf(today)),
  };
}

const monthsOf = (year: string) => Array.from({ length: 12 }, (_, i) => addMonths(`${year}-01`, i));

/** 다 기록한 달들의 한 달 평균 지출: 전체와 카테고리별. 그런 달이 없으면 null */
export function averageExpense(transactions: Transaction[], fullMonths: string[]) {
  if (!fullMonths.length) return null;
  const months = new Set(fullMonths);
  const rows = categoryBreakdown(transactions, (date) => months.has(monthOf(date)));
  const avg = (v: number) => Math.round(v / fullMonths.length);
  return { total: avg(rows.reduce((sum, r) => sum + r.amount, 0)), byCategory: new Map(rows.map((r) => [r.categoryId, avg(r.amount)])) };
}

/** 그 해 1~12월. 기록이 없는 달도 0으로 자리를 지킨다 */
export const yearTrend = (transactions: Transaction[], accounts: Account[], year: string) =>
  monthsOf(year).map((month) => ({ month, ...monthSummary(transactions, accounts, month) }));
