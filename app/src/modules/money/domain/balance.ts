import type { Transaction } from './types';

/** 거래 하나가 각 계좌 잔액에 주는 영향 */
export function effects(tx: Pick<Transaction, 'type' | 'amount' | 'accountId' | 'toAccountId'>): [string, number][] {
  switch (tx.type) {
    case 'expense':
    case 'buy':
      return [[tx.accountId, -tx.amount]];
    case 'transfer':
      return tx.toAccountId ? [[tx.accountId, -tx.amount], [tx.toAccountId, tx.amount]] : [[tx.accountId, -tx.amount]];
    default: // income, opening, adjust, sell
      return [[tx.accountId, tx.amount]];
  }
}

/** 계좌별 잔액. asOf를 주면 그 날짜까지의 거래만 반영 */
export function balances(transactions: Transaction[], asOf?: string): Map<string, number> {
  const result = new Map<string, number>();
  for (const tx of transactions) {
    if (asOf && tx.date > asOf) continue;
    for (const [accountId, delta] of effects(tx)) {
      result.set(accountId, (result.get(accountId) ?? 0) + delta);
    }
  }
  return result;
}

/** 실제 잔액에 맞추기 위한 adjust 금액 (0이면 맞춤 불필요) */
export const adjustmentFor = (current: number, actual: number) => actual - current;
