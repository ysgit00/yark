// 홈 화면 숫자: 가용 현금, 카드별 결제 예정

import { balances } from './balance';
import { cardSummary, unpaidUpTo, type CardSummary } from './billing';
import { addMonths, monthOf } from './dates';
import { isCard, type Account, type CardCycle, type Transaction } from './types';

export interface CardStatus {
  account: Account;
  summary: CardSummary;
  /** 이번 달 청구분까지 남은 금액 (밀린 것 포함) */
  dueThisMonth: number;
  /** 다음 달 청구분 남은 금액 */
  dueNextMonth: number;
  /** 결제일 규칙이 없어 청구월을 모르는 카드의 갚을 금액. 규칙이 있으면 null */
  unscheduled: number | null;
}

export function cardStatuses(
  accounts: Account[],
  cycles: CardCycle[],
  transactions: Transaction[],
  today: string,
): CardStatus[] {
  const thisMonth = monthOf(today);
  const nextMonth = addMonths(thisMonth, 1);
  const bal = balances(transactions, today);
  return accounts
    .filter((a) => isCard(a) && !a.archived)
    .map((account) => {
      const own = cycles.filter((c) => c.accountId === account.id);
      if (!own.length) {
        const unscheduled = Math.max(0, -(bal.get(account.id) ?? 0));
        return { account, summary: { statements: [] }, dueThisMonth: 0, dueNextMonth: 0, unscheduled };
      }
      const summary = cardSummary(account.id, own, transactions);
      const dueThisMonth = unpaidUpTo(summary, thisMonth);
      return { account, summary, dueThisMonth, dueNextMonth: unpaidUpTo(summary, nextMonth) - dueThisMonth, unscheduled: null };
    });
}

/** 가용 현금 = 입출금 계좌 잔액 합계 − 결제 안 된 카드 청구액(이번 달 + 다음 달, 결제일을 모르는 카드는 갚을 금액 전부) */
export function availableCash(accounts: Account[], cards: CardStatus[], transactions: Transaction[], today: string) {
  const bal = balances(transactions, today);
  const cash = accounts.filter((a) => a.type === 'bank').reduce((sum, a) => sum + (bal.get(a.id) ?? 0), 0);
  const due = cards.reduce((sum, c) => sum + c.dueThisMonth + c.dueNextMonth + (c.unscheduled ?? 0), 0);
  return cash - due;
}
