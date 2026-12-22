import { describe, expect, it } from 'vitest';
import { buildOnboarding, validateAccounts, type AccountInput } from './onboarding';

const input = (key: string, name: string, type: AccountInput['type'], extra: Partial<AccountInput> = {}): AccountInput => ({
  key, name, type, linkedKey: null, payDay: 14, cutoffMonthOffset: -1, cutoffDay: 'end', ...extra,
});

const counter = () => {
  let n = 0;
  return () => `id${++n}`;
};

describe('첫 실행: 입력 → 저장할 행', () => {
  const inputs = [
    input('a', '적금', 'savings'),
    input('b', '월급통장', 'bank'),
    input('c', '신한카드', 'credit_card', { linkedKey: 'b', payDay: 15 }),
  ];

  it('카드는 결제 계좌가 이어지고 시작월부터 결제일 규칙이 생긴다', () => {
    const r = buildOnboarding('2027-01-01', inputs, [], counter());
    const card = r.accounts.find((a) => a.name === '신한카드')!;
    const bank = r.accounts.find((a) => a.name === '월급통장')!;
    expect(card.linkedAccountId).toBe(bank.id);
    expect(r.card_cycles).toEqual([
      { id: expect.any(String), accountId: card.id, fromBillingMonth: '2027-01', payDay: 15, cutoffMonthOffset: -1, cutoffDay: 'end' },
    ]);
    expect(r.accounts.map((a) => a.sortOrder)).toEqual([1, 2, 3]);
  });

  it('카테고리가 없으면 기본 15개, 설정에 시작일·기본 계좌(첫 입출금)·기본 카테고리(기타)', () => {
    const r = buildOnboarding('2027-01-01', inputs, [], counter());
    expect(r.categories).toHaveLength(15);
    const etc = r.categories.find((c) => c.name === '기타')!;
    const bank = r.accounts.find((a) => a.type === 'bank')!;
    expect(r.settings).toEqual([
      { id: 'startDate', value: '2027-01-01' },
      { id: 'defaultAccountId', value: bank.id },
      { id: 'defaultExpenseCategoryId', value: etc.id },
    ]);
  });

  it('카테고리가 이미 있으면 만들지 않고, 있는 것 중 기타를 기본값으로', () => {
    const existing = [{ id: 'x', kind: 'expense' as const, name: '기타', icon: '', keywords: [], monthlyBudget: null, sortOrder: 1, archived: false }];
    const r = buildOnboarding('2027-01-01', inputs, existing, counter());
    expect(r.categories).toEqual([]);
    expect(r.settings.at(-1)).toEqual({ id: 'defaultExpenseCategoryId', value: 'x' });
  });

  it('입출금 계좌가 없으면 첫 계좌가 기본 계좌, 카드가 아니면 결제 계좌를 무시', () => {
    const r = buildOnboarding('2027-01-01', [input('s', '증권', 'brokerage', { linkedKey: 's' })], [], counter());
    expect(r.settings[1]).toEqual({ id: 'defaultAccountId', value: r.accounts[0]!.id });
    expect(r.accounts[0]!.linkedAccountId).toBeNull();
    expect(r.card_cycles).toEqual([]);
  });
});

describe('입력 검사', () => {
  it('계좌 없음·빈 이름·겹치는 이름·잘못된 결제일', () => {
    expect(validateAccounts([])).toMatch(/하나 이상/);
    expect(validateAccounts([input('a', ' ', 'bank')])).toMatch(/빈/);
    expect(validateAccounts([input('a', 'A', 'bank'), input('b', 'A ', 'bank')])).toMatch(/겹쳐요/);
    expect(validateAccounts([input('a', 'C', 'credit_card', { payDay: 0 })])).toMatch(/결제일/);
    expect(validateAccounts([input('a', 'C', 'credit_card', { cutoffDay: 32 })])).toMatch(/마감일/);
    expect(validateAccounts([input('a', 'A', 'bank'), input('c', 'C', 'credit_card')])).toBeNull();
  });
});
