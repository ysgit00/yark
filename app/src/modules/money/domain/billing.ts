// 카드 청구월, 청구액, 결제 여부(이체 누계를 오래된 청구월부터 차감) 계산

import { addDays, addMonths, dayOf, monthOf } from './dates';
import { effects } from './balance';
import type { CardCycle, Transaction } from './types';

/** 규칙이 하나는 있어야 한다 (없는 카드는 cardStatuses가 미리 거른다). 청구월에 적용되는 규칙: fromBillingMonth ≤ 청구월인 것 중 가장 최근. 첫 규칙 이전 달은 첫 규칙을 쓴다 */
export function ruleFor(cycles: CardCycle[], billingMonth: string): CardCycle {
  const sorted = [...cycles].sort((a, b) => a.fromBillingMonth.localeCompare(b.fromBillingMonth));
  if (sorted.length === 0) throw new Error('결제일 규칙이 없습니다');
  let rule = sorted[0]!;
  for (const c of sorted) if (c.fromBillingMonth <= billingMonth) rule = c;
  return rule;
}

export function cutoffDate(cycles: CardCycle[], billingMonth: string): string {
  const rule = ruleFor(cycles, billingMonth);
  return dayOf(addMonths(billingMonth, rule.cutoffMonthOffset), rule.cutoffDay);
}

export function payDate(cycles: CardCycle[], billingMonth: string): string {
  return dayOf(billingMonth, ruleFor(cycles, billingMonth).payDay);
}

/**
 * 사용일이 속하는 청구월 = 사용일 이후 첫 마감일의 청구월. 결제일이 바뀐 첫 달도 그대로 처리된다.
 * cutoff: 청구월 → 마감일 (여러 날짜를 계산할 때 기억해 둔 것을 넘긴다)
 */
export function billingMonthOf(cycles: CardCycle[], date: string, cutoff = (m: string) => cutoffDate(cycles, m)): string {
  let month = addMonths(monthOf(date), -1);
  for (let i = 0; i < 24; i++, month = addMonths(month, 1)) {
    if (cutoff(month) >= date) return month;
  }
  throw new Error(`청구월을 찾지 못했습니다: ${date}`);
}

/**
 * 시작일에 아직 결제되지 않은 청구월들: 결제일이 시작일 이후이고, 시작일 전에 쓴 돈이 들어가는 달.
 * 보통 한두 달 (결제 15일·전월 말 마감, 시작 1/1 → 1월분 / 시작 1/20 → 2월분).
 * 규칙이 없으면 시작월 하나
 */
export function openingMonths(cycles: CardCycle[], startDate: string): string[] {
  if (cycles.length === 0) return [monthOf(startDate)];
  const last = billingMonthOf(cycles, addDays(startDate, -1));
  const months: string[] = [];
  for (let m = addMonths(last, -3); m <= last; m = addMonths(m, 1)) if (payDate(cycles, m) >= startDate) months.push(m);
  return months.length ? months : [last];
}

export interface Statement {
  month: string;
  payDate: string;
  /** 이 청구월에 청구된 금액 (환불 차감 후) */
  charged: number;
  paid: number;
  unpaid: number;
}

export interface CardSummary {
  statements: Statement[];
}

/**
 * 카드 계좌 하나의 청구월별 청구액과 결제 상태.
 * - 카드로 들어온 이체 = 결제 (자동결제·즉시결제 모두)
 * - 그 밖의 거래는 잔액을 줄인 만큼 청구 (지출, 음수 opening, 환불은 음수 청구)
 * - 결제 누계와 음수 청구를 오래된 청구월부터 차감
 */
export function cardSummary(accountId: string, cycles: CardCycle[], transactions: Transaction[]): CardSummary {
  const charges = new Map<string, number>();
  let pool = 0;
  // 마감일은 청구월마다 하나: 거래마다 다시 계산하지 않게 기억한다
  const cutoffs = new Map<string, string>();
  const cutoff = (m: string) => {
    let d = cutoffs.get(m);
    if (d === undefined) cutoffs.set(m, (d = cutoffDate(cycles, m)));
    return d;
  };

  for (const tx of transactions) {
    for (const [id, delta] of effects(tx)) {
      if (id !== accountId) continue;
      if (tx.type === 'transfer' && tx.toAccountId === accountId) {
        pool += delta;
        continue;
      }
      const month = tx.billingMonth ?? billingMonthOf(cycles, tx.date, cutoff);
      charges.set(month, (charges.get(month) ?? 0) - delta);
    }
  }

  const months = [...charges.keys()].sort();
  for (const m of months) {
    const c = charges.get(m)!;
    if (c < 0) pool -= c;
  }

  const statements = months.map((month) => {
    const charged = charges.get(month)!;
    const paid = charged > 0 ? Math.min(pool, charged) : 0;
    pool -= paid;
    return { month, payDate: payDate(cycles, month), charged, paid, unpaid: Math.max(0, charged - paid) };
  });

  return { statements };
}

/** 아직 결제 안 된 금액 중 청구월이 upToMonth 이하인 것의 합 */
export const unpaidUpTo = (summary: CardSummary, upToMonth: string) =>
  summary.statements.filter((s) => s.month <= upToMonth).reduce((sum, s) => sum + s.unpaid, 0);
