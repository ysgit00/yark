// 개시 잔액을 한 화면에서: 계좌마다 칸 하나, 카드·후불은 시작일에 남은 청구월마다 칸 하나

import { openingMonths, payDate } from './billing';
import { isCard, isDebt, type Account, type CardCycle, type Transaction } from './types';

export interface OpeningSlot {
  key: string;
  account: Account;
  /** 카드·후불만 */
  billingMonth: string | null;
  /** 카드 칸의 결제일 (안내용) */
  payDate: string | null;
  /** 카드·후불·대출: 갚을 돈을 양수로 입력받아 음수로 저장 */
  debt: boolean;
  /** 이 칸에 이미 있는 개시 거래 */
  existing: Transaction[];
}

const slotKey = (accountId: string, billingMonth: string | null) => `${accountId}:${billingMonth ?? ''}`;

export function openingSlots(accounts: Account[], cycles: CardCycle[], transactions: Transaction[], startDate: string): OpeningSlot[] {
  const openings = transactions.filter((t) => t.type === 'opening');
  const slots: OpeningSlot[] = [];
  for (const account of accounts.filter((a) => !a.archived)) {
    const mine = openings.filter((t) => t.accountId === account.id);
    if (!isCard(account)) {
      slots.push({ key: slotKey(account.id, null), account, billingMonth: null, payDate: null, debt: isDebt(account), existing: mine });
      continue;
    }
    const own = cycles.filter((c) => c.accountId === account.id);
    // 계산한 청구월 + 이미 입력해 둔 다른 청구월(고칠 수 있게)
    const months = [...new Set([...openingMonths(own, startDate), ...mine.map((t) => t.billingMonth ?? startDate.slice(0, 7))])].sort();
    for (const m of months) {
      slots.push({
        key: slotKey(account.id, m),
        account,
        billingMonth: m,
        payDate: own.length ? payDate(own, m) : null,
        debt: true,
        existing: mine.filter((t) => (t.billingMonth ?? startDate.slice(0, 7)) === m),
      });
    }
  }
  return slots;
}

/** 칸에 처음 보여 줄 값 (입력은 언제나 양수 기준). 여러 건이면 합계 */
export const shownValue = (slot: OpeningSlot): number | null => {
  if (slot.existing.length === 0) return null;
  const sum = slot.existing.reduce((s, t) => s + t.amount, 0);
  return slot.debt ? -sum : sum;
};

/** 여러 건이 있는 칸은 어느 것을 고칠지 모호해서 여기서는 못 고친다 (내역에서) */
export const editable = (slot: OpeningSlot) => slot.existing.length <= 1;

/**
 * 입력값(칸 key → 숫자, 비우면 null) → 저장·삭제할 거래.
 * 바뀌지 않은 칸은 건드리지 않는다. 비우거나 0이면 기존 개시 거래를 지운다.
 */
export function openingChanges(
  slots: OpeningSlot[],
  values: Record<string, number | null>,
  startDate: string,
  uuid: () => string,
  now: string,
): { save: Transaction[]; remove: string[] } {
  const save: Transaction[] = [];
  const remove: string[] = [];
  for (const slot of slots) {
    if (!editable(slot) || !(slot.key in values)) continue;
    const value = values[slot.key] ?? null;
    if (value === shownValue(slot)) continue;
    const old = slot.existing[0];
    if (value === null || value === 0) {
      if (old) remove.push(old.id);
      continue;
    }
    const amount = slot.debt ? -Math.abs(value) : value;
    save.push(
      old
        ? { ...old, amount }
        : {
            id: uuid(),
            date: startDate,
            type: 'opening',
            amount,
            categoryId: null,
            accountId: slot.account.id,
            toAccountId: null,
            instrumentId: null,
            memo: null,
            billingMonth: slot.billingMonth,
            originalId: null,
            recurringId: null,
            createdAt: now,
          },
    );
  }
  return { save, remove };
}
