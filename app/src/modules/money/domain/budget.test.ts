import { describe, expect, it } from 'vitest';
import { budgetStatus, suggestBudgets, variableSpent } from './budget';
import { categories as base, tx } from './fixtures';

const categories = [
  ...base.map((c) => (c.id === 'food' ? { ...c, monthlyBudget: 100_000 } : c.id === 'cafe' ? { ...c, monthlyBudget: 50_000 } : c)),
  { ...base[0]!, id: 'phone', name: '통신', fixed: true },
];
const spend = (amount: number, categoryId: string | null, date = '2027-01-05') => tx({ type: 'expense', amount, accountId: 'bankA', date, categoryId });

describe('variableSpent', () => {
  it('고정비 카테고리는 빼고, 환불은 차감, 카테고리 없는 지출은 넣는다', () => {
    const txs = [spend(30_000, 'food'), spend(-5_000, 'food'), spend(60_000, 'phone'), spend(1_000, null), spend(9, 'food', '2026-12-31')];
    expect(variableSpent(txs, categories, '2027-01')).toBe(26_000);
  });
});

describe('budgetStatus', () => {
  const txs = [spend(85_000, 'food'), spend(55_000, 'cafe'), spend(10_000, 'transport'), spend(70_000, 'phone'), spend(1, 'food', '2027-01-20')];
  it('총예산이 없으면 null', () => expect(budgetStatus(txs, categories, null, '2027-01-11')).toBeNull());
  it('남은 돈, 하루 금액(오늘 포함), 80% 넘은 카테고리', () => {
    const s = budgetStatus(txs, categories, 400_000, '2027-01-11')!;
    expect(s.spent).toBe(150_000);
    expect(s.remaining).toBe(250_000);
    expect(s.perDay).toBe(11_904); // 21일 남음
    expect(s.warnings.map((w) => [w.category.id, w.rate])).toEqual([['cafe', 1.1], ['food', 0.85]]);
  });
  it('넘으면 하루 금액은 0', () => expect(budgetStatus(txs, categories, 100_000, '2027-01-11')!.perDay).toBe(0));
});

describe('suggestBudgets', () => {
  it('지난달 지출을 만 원 단위로 올려 채운다 (고정비 제외)', () => {
    const txs = [spend(123_400, 'food', '2026-12-10'), spend(8_000, 'cafe', '2026-12-11'), spend(55_000, 'phone', '2026-12-12'), spend(5, 'food')];
    const s = suggestBudgets(txs, categories, '2027-01-11');
    expect(s.total).toBe(140_000);
    expect(Object.fromEntries(s.byCategory)).toEqual({ food: 130_000, cafe: 10_000 });
  });
});
