// 홈 화면 숫자: 가용 현금, 카드별 결제 예정, 이번 달 지출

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
}

export function cardStatuses(
  accounts: Account[],
  cycles: CardCycle[],
  transactions: Transaction[],
  today: string,
): CardStatus[] {
  const thisMonth = monthOf(today);
  const nextMonth = addMonths(thisMonth, 1);
  return accounts
    .filter((a) => isCard(a) && !a.archived)
    .map((account) => {
      const own = cycles.filter((c) => c.accountId === account.id);
      const summary = cardSummary(account.id, own, transactions);
      const dueThisMonth = unpaidUpTo(summary, thisMonth);
      return { account, summary, dueThisMonth, dueNextMonth: unpaidUpTo(summary, nextMonth) - dueThisMonth };
    });
}

/** 가용 현금 = 입출금 계좌 잔액 합계 − 결제 안 된 카드 청구액(이번 달 + 다음 달) */
export function availableCash(accounts: Account[], cards: CardStatus[], transactions: Transaction[], today: string) {
  const bal = balances(transactions, today);
  const cash = accounts.filter((a) => a.type === 'bank').reduce((sum, a) => sum + (bal.get(a.id) ?? 0), 0);
  const due = cards.reduce((sum, c) => sum + c.dueThisMonth + c.dueNextMonth, 0);
  return cash - due;
}

/** 그 달의 카테고리별 지출 (환불 차감, 소비 기준) */
export function spendingByCategory(transactions: Transaction[], month: string): Map<string | null, number> {
  const result = new Map<string | null, number>();
  for (const tx of transactions) {
    if (tx.type !== 'expense' || monthOf(tx.date) !== month) continue;
    result.set(tx.categoryId, (result.get(tx.categoryId) ?? 0) + tx.amount);
  }
  return result;
}
