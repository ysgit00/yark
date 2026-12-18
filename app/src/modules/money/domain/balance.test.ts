import { describe, expect, it } from 'vitest';
import { adjustmentFor, balances } from './balance';
import { tx } from './fixtures';

describe('balances', () => {
  const txs = [
    tx({ type: 'opening', amount: 1_000_000, accountId: 'bankA' }),
    tx({ type: 'opening', amount: -300_000, accountId: 'cardC', billingMonth: '2027-01' }),
    tx({ type: 'expense', amount: 12_000, accountId: 'cardC', date: '2027-01-03' }),
    tx({ type: 'expense', amount: -2_000, accountId: 'cardC', date: '2027-01-04' }), // 환불
    tx({ type: 'income', amount: 3_000_000, accountId: 'bankB', date: '2027-01-10' }),
    tx({ type: 'transfer', amount: 300_000, accountId: 'bankA', toAccountId: 'cardC', date: '2027-01-14' }),
    tx({ type: 'adjust', amount: -500, accountId: 'bankA', date: '2027-01-20' }),
  ];

  it('거래 유형별로 잔액에 반영', () => {
    const b = balances(txs);
    expect(b.get('bankA')).toBe(1_000_000 - 300_000 - 500);
    expect(b.get('cardC')).toBe(-300_000 - 12_000 + 2_000 + 300_000);
    expect(b.get('bankB')).toBe(3_000_000);
  });

  it('asOf 이후 거래는 제외', () => {
    expect(balances(txs, '2027-01-13').get('bankA')).toBe(1_000_000);
  });

  it('실제 잔액과의 차이', () => {
    expect(adjustmentFor(699_500, 700_000)).toBe(500);
  });
});
