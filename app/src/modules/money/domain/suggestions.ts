// 홈 제안 카드: ① 카드 대금 이체 ② 정기 지출 등록 ③ 평가금액 맞추기

import { addMonths, dayOf, monthOf } from './dates';
import { needsValuation, type Holding } from './holdings';
import type { CardStatus } from './summary';
import type { Recurring, Transaction } from './types';

export type Suggestion =
  | {
      kind: 'card_payment';
      key: string;
      cardAccountId: string;
      fromAccountId: string | null;
      month: string;
      date: string;
      amount: number;
    }
  | {
      kind: 'recurring';
      key: string;
      recurring: Recurring;
      month: string;
      /** 등록될 거래의 날짜 = 규칙의 예정일 */
      date: string;
      /** null이면 금액을 물어본다 */
      amount: number | null;
    }
  | {
      kind: 'valuation';
      key: string;
      /** 매매를 반영한 종목 */
      holding: Holding;
      month: string;
      date: string;
      /** 지금 앱이 아는 값: 평가금액(원) 또는 달러 예수금(달러) */
      amount: number | null;
    };

/** 이번 달에 아직 안 맞춘 시세 없는 종목·달러 예수금 */
export function valuationSuggestions(holdings: Holding[], today: string): Suggestion[] {
  const month = monthOf(today);
  return holdings
    .filter((h) => needsValuation(h) && monthOf(h.valuedAt || h.since) < month)
    .map((h) => ({
      kind: 'valuation' as const,
      key: `valuation:${h.id}:${month}`,
      holding: h,
      month,
      date: today,
      amount: h.symbol ? h.quantity : h.manualValue,
    }));
}

/** 결제일이 지났는데 다 차감되지 않은 청구월 */
export function cardPaymentSuggestions(cards: CardStatus[], today: string): Suggestion[] {
  return cards.flatMap(({ account, summary }) =>
    summary.statements
      .filter((s) => s.payDate <= today && s.unpaid > 0)
      .map((s) => ({
        kind: 'card_payment' as const,
        key: `card:${account.id}:${s.month}`,
        cardAccountId: account.id,
        fromAccountId: account.linkedAccountId,
        month: s.month,
        date: s.payDate,
        amount: s.unpaid,
      })),
  );
}

/**
 * 지난달과 이번 달 중 예정일이 지났고, 그 달에 해당 규칙의 거래가 없고, 건너뛰지 않은 것.
 * 지난달까지 보는 이유: 말일 예정 규칙을 다음 달 초에 열어도 놓치지 않게.
 */
export function recurringSuggestions(
  rules: Recurring[],
  transactions: Transaction[],
  today: string,
  startDate: string,
): Suggestion[] {
  const thisMonth = monthOf(today);
  const done = new Set(
    transactions.filter((t) => t.recurringId).map((t) => `${t.recurringId}:${monthOf(t.date)}`),
  );
  const result: Suggestion[] = [];
  for (const rule of rules) {
    if (!rule.active) continue;
    for (const month of [addMonths(thisMonth, -1), thisMonth]) {
      const date = dayOf(month, rule.dayOfMonth);
      if (date > today || date < startDate) continue;
      if (rule.skippedMonths.includes(month) || done.has(`${rule.id}:${month}`)) continue;
      result.push({ kind: 'recurring', key: `rec:${rule.id}:${month}`, recurring: rule, month, date, amount: rule.amount });
    }
  }
  return result;
}
