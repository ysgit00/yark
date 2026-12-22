import { describe, expect, it } from 'vitest';
import { accounts, cycles } from './fixtures';
import { editable, openingChanges, openingSlots, shownValue } from './opening';
import type { Transaction } from './types';

const opening = (id: string, accountId: string, amount: number, billingMonth: string | null = null): Transaction => ({
  id, date: '2027-01-01', type: 'opening', amount, categoryId: null, accountId, toAccountId: null, instrumentId: null,
  memo: null, billingMonth, originalId: null, recurringId: null, createdAt: '',
});

describe('개시 잔액 칸', () => {
  it('일반 계좌는 하나, 카드는 시작일에 남은 청구월마다 (결제일 함께)', () => {
    const slots = openingSlots(accounts, cycles, [], '2027-01-01');
    expect(slots.filter((s) => s.account.id === 'bankA').map((s) => s.billingMonth)).toEqual([null]);
    const card = slots.filter((s) => s.account.id === 'cardC');
    expect(card.map((s) => [s.billingMonth, s.payDate, s.debt])).toEqual([['2027-01', '2027-01-15', true]]);
  });

  it('이미 입력한 다른 청구월도 칸으로 보여 주고 값은 양수로', () => {
    const txs = [opening('o1', 'cardC', -50000, '2027-02'), opening('o2', 'bankA', 1000)];
    const slots = openingSlots(accounts, cycles, txs, '2027-01-01');
    const card = slots.filter((s) => s.account.id === 'cardC');
    expect(card.map((s) => s.billingMonth)).toEqual(['2027-01', '2027-02']);
    expect(shownValue(card[1]!)).toBe(50000);
    expect(shownValue(slots.find((s) => s.account.id === 'bankA')!)).toBe(1000);
  });

  it('보관한 계좌는 빼고, 같은 칸에 여러 건이면 고칠 수 없다', () => {
    const archived = accounts.map((a) => (a.id === 'bankB' ? { ...a, archived: true } : a));
    const txs = [opening('o1', 'bankA', 1), opening('o2', 'bankA', 2)];
    const slots = openingSlots(archived, cycles, txs, '2027-01-01');
    expect(slots.some((s) => s.account.id === 'bankB')).toBe(false);
    const a = slots.find((s) => s.account.id === 'bankA')!;
    expect(editable(a)).toBe(false);
    expect(shownValue(a)).toBe(3);
  });
});

describe('저장할 변경', () => {
  const ids = () => {
    let n = 0;
    return () => `n${++n}`;
  };

  it('새 값은 시작일 개시 거래로, 카드는 음수 + 청구월', () => {
    const slots = openingSlots(accounts, cycles, [], '2027-01-01');
    const r = openingChanges(slots, { 'bankA:': 1200000, 'cardC:2027-01': 350000 }, '2027-01-01', ids(), 'now');
    expect(r.remove).toEqual([]);
    expect(r.save.map((t) => [t.accountId, t.amount, t.billingMonth, t.date, t.type])).toEqual([
      ['bankA', 1200000, null, '2027-01-01', 'opening'],
      ['cardC', -350000, '2027-01', '2027-01-01', 'opening'],
    ]);
  });

  it('기존 거래는 금액만 고치고, 비우거나 0이면 지우고, 그대로면 건드리지 않는다', () => {
    const txs = [opening('o1', 'bankA', 1000), opening('o2', 'bankB', 500), opening('o3', 'naverMoney', 7)];
    const slots = openingSlots(accounts, cycles, txs, '2027-01-01');
    const r = openingChanges(slots, { 'bankA:': 2000, 'bankB:': null, 'naverMoney:': 7, 'transit:2027-01': 0 }, '2027-01-01', ids(), 'now');
    expect(r.save).toEqual([{ ...txs[0], amount: 2000 }]);
    expect(r.remove).toEqual(['o2']);
  });
});
