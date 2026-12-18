import { describe, expect, it } from 'vitest';
import { accounts, cycles, recurring, tx } from './fixtures';
import { cardPaymentSuggestions, recurringSuggestions } from './suggestions';
import { availableCash, cardStatuses, spendingByCategory } from './summary';

const txs = [
  tx({ type: 'opening', amount: 1_000_000, accountId: 'bankA' }),
  tx({ type: 'opening', amount: 50_000, accountId: 'naverMoney' }),
  tx({ type: 'opening', amount: -300_000, accountId: 'cardC', billingMonth: '2027-01' }),
  tx({ type: 'expense', amount: 20_000, accountId: 'cardC', date: '2027-01-03', categoryId: 'food' }),
  tx({ type: 'expense', amount: 4_000, accountId: 'naverMoney', date: '2027-01-04', categoryId: 'cafe' }),
  tx({ type: 'expense', amount: -1_000, accountId: 'cardC', date: '2027-01-05', categoryId: 'food' }),
];

describe('홈 숫자', () => {
  it('카드별 이번 달·다음 달 결제 예정', () => {
    const cardC = cardStatuses(accounts, cycles, txs, '2027-01-10').find((c) => c.account.id === 'cardC')!;
    expect(cardC.dueThisMonth).toBe(300_000);
    expect(cardC.dueNextMonth).toBe(19_000);
  });

  it('가용 현금 = 입출금(페이머니 포함) − 이번·다음 달 카드 미결제', () => {
    const today = '2027-01-10';
    const cards = cardStatuses(accounts, cycles, txs, today);
    expect(availableCash(accounts, cards, txs, today)).toBe(1_000_000 + 46_000 - 300_000 - 19_000);
  });

  it('카테고리별 지출은 사용일 기준, 환불 차감', () => {
    const s = spendingByCategory(txs, '2027-01');
    expect(s.get('food')).toBe(19_000);
    expect(s.get('cafe')).toBe(4_000);
  });
});

describe('제안 카드', () => {
  it('결제일이 지났고 남은 청구액이 있으면 카드 대금 제안', () => {
    const before = cardPaymentSuggestions(cardStatuses(accounts, cycles, txs, '2027-01-14'), '2027-01-14');
    expect(before).toEqual([]);
    const after = cardPaymentSuggestions(cardStatuses(accounts, cycles, txs, '2027-01-15'), '2027-01-15');
    expect(after).toMatchObject([
      { kind: 'card_payment', cardAccountId: 'cardC', fromAccountId: 'bankA', month: '2027-01', date: '2027-01-15', amount: 300_000 },
    ]);
  });

  it('대금을 이체하면 제안이 사라진다', () => {
    const paid = [...txs, tx({ type: 'transfer', amount: 300_000, accountId: 'bankA', toAccountId: 'cardC', date: '2027-01-15' })];
    expect(cardPaymentSuggestions(cardStatuses(accounts, cycles, paid, '2027-01-15'), '2027-01-15')).toEqual([]);
  });

  it('정기 지출: 말일 규칙은 다음 달 초에 열어도 지난달 건을 제안, 날짜는 예정일', () => {
    const s = recurringSuggestions([recurring()], [], '2027-02-03', '2027-01-01');
    expect(s).toMatchObject([{ kind: 'recurring', month: '2027-01', date: '2027-01-31', amount: null }]);
  });

  it('정기 지출: 등록했거나 건너뛰었거나 시작일 이전이면 제안 안 함', () => {
    const rule = recurring();
    const registered = [tx({ type: 'expense', amount: 45_000, accountId: 'transit', date: '2027-01-31', recurringId: rule.id })];
    expect(recurringSuggestions([rule], registered, '2027-02-03', '2027-01-01')).toEqual([]);
    expect(recurringSuggestions([recurring({ skippedMonths: ['2027-01'] })], [], '2027-02-03', '2027-01-01')).toEqual([]);
    expect(recurringSuggestions([rule], [], '2027-01-05', '2027-01-01')).toEqual([]); // 12월 말은 시작일 이전, 1월 말은 아직
    expect(recurringSuggestions([recurring({ active: false })], [], '2027-02-03', '2027-01-01')).toEqual([]);
  });

  it('후불교통: 교통비 등록 → 2/7에 카드 대금 제안 (규칙 두 개로 처리)', () => {
    const rule = recurring();
    const withTransit = [tx({ type: 'expense', amount: 45_000, accountId: 'transit', date: '2027-01-31', recurringId: rule.id })];
    const today = '2027-02-07';
    expect(cardPaymentSuggestions(cardStatuses(accounts, cycles, withTransit, today), today)).toMatchObject([
      { cardAccountId: 'transit', fromAccountId: 'bankB', month: '2027-02', date: '2027-02-07', amount: 45_000 },
    ]);
  });
});
