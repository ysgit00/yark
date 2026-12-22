import { describe, expect, it } from 'vitest';
import { billingMonthOf, cardSummary, cutoffDate, openingMonths, payDate, ruleFor, unpaidUpTo } from './billing';
import { cycle, tx } from './fixtures';

const cardC = [cycle('cardC', 15)];

describe('청구월', () => {
  it('결제일 15일, 마감 전월 말일: 1월 사용분은 2/15 청구', () => {
    expect(billingMonthOf(cardC, '2027-01-01')).toBe('2027-02');
    expect(billingMonthOf(cardC, '2027-01-31')).toBe('2027-02');
    expect(billingMonthOf(cardC, '2027-02-01')).toBe('2027-03');
    expect(payDate(cardC, '2027-02')).toBe('2027-02-15');
  });

  it('첫 규칙 이전 달은 첫 규칙으로 계산', () => {
    expect(ruleFor(cardC, '2026-06').payDay).toBe(15);
    expect(billingMonthOf(cardC, '2026-12-20')).toBe('2027-01');
  });

  it('결제일 변경 첫 달: 이용기간이 늘거나 줄어도 빈틈·겹침 없이 배정', () => {
    // 예전: 27일 결제, 마감 전월 10일 → 2027-03부터 15일 결제, 마감 전월 말일
    const cycles = [cycle('c', 27, '2026-01', -1, 10), cycle('c', 15, '2027-03')];
    expect(cutoffDate(cycles, '2027-02')).toBe('2027-01-10');
    expect(cutoffDate(cycles, '2027-03')).toBe('2027-02-28');
    expect(billingMonthOf(cycles, '2027-01-10')).toBe('2027-02');
    expect(billingMonthOf(cycles, '2027-01-11')).toBe('2027-03'); // 1/11~2/28이 변경 첫 달(3월) 청구분
    expect(billingMonthOf(cycles, '2027-02-28')).toBe('2027-03');
    expect(billingMonthOf(cycles, '2027-03-01')).toBe('2027-04');
    expect(payDate(cycles, '2027-02')).toBe('2027-02-27');
    expect(payDate(cycles, '2027-03')).toBe('2027-03-15');
  });

  it('마감이 같은 달인 규칙 (결제 20일, 마감 당월 10일)', () => {
    const cycles = [cycle('c', 20, '2027-01', 0, 10)];
    expect(billingMonthOf(cycles, '2027-01-10')).toBe('2027-01');
    expect(billingMonthOf(cycles, '2027-01-11')).toBe('2027-02');
  });
});

describe('cardSummary', () => {
  it('청구월별 청구액, 개시 잔액은 billingMonth로 지정', () => {
    const { statements } = cardSummary('cardC', cardC, [
      tx({ type: 'opening', amount: -300_000, accountId: 'cardC', billingMonth: '2027-01' }),
      tx({ type: 'expense', amount: 12_000, accountId: 'cardC', date: '2027-01-03' }),
      tx({ type: 'expense', amount: 8_000, accountId: 'cardC', date: '2027-01-20' }),
      tx({ type: 'expense', amount: 5_000, accountId: 'cardC', date: '2027-02-02' }),
      tx({ type: 'expense', amount: 99_999, accountId: 'cardD', date: '2027-01-03' }), // 다른 카드
    ]);
    expect(statements.map((s) => [s.month, s.charged, s.unpaid])).toEqual([
      ['2027-01', 300_000, 300_000],
      ['2027-02', 20_000, 20_000],
      ['2027-03', 5_000, 5_000],
    ]);
  });

  it('결제는 오래된 청구월부터 차감, 부분 즉시결제 포함', () => {
    const summary = cardSummary('cardC', cardC, [
      tx({ type: 'opening', amount: -300_000, accountId: 'cardC', billingMonth: '2027-01' }),
      tx({ type: 'expense', amount: 20_000, accountId: 'cardC', date: '2027-01-03' }),
      tx({ type: 'transfer', amount: 300_000, accountId: 'bankA', toAccountId: 'cardC', date: '2027-01-14' }),
      tx({ type: 'transfer', amount: 5_000, accountId: 'bankA', toAccountId: 'cardC', date: '2027-01-20' }), // 즉시결제
    ]);
    expect(summary.statements.map((s) => [s.month, s.paid, s.unpaid])).toEqual([
      ['2027-01', 300_000, 0],
      ['2027-02', 5_000, 15_000],
    ]);
    expect(unpaidUpTo(summary, '2027-01')).toBe(0);
    expect(unpaidUpTo(summary, '2027-02')).toBe(15_000);
  });

  it('환불은 그 청구월 청구액을 줄이고, 청구액보다 큰 환불·초과 결제는 크레딧', () => {
    const summary = cardSummary('cardC', cardC, [
      tx({ type: 'expense', amount: 10_000, accountId: 'cardC', date: '2027-01-03' }),
      tx({ type: 'expense', amount: -3_000, accountId: 'cardC', date: '2027-01-05' }),
      tx({ type: 'expense', amount: -1_000, accountId: 'cardC', date: '2027-02-05' }), // 3월분이 음수
      tx({ type: 'transfer', amount: 7_000, accountId: 'bankA', toAccountId: 'cardC', date: '2027-02-14' }),
    ]);
    expect(summary.statements.map((s) => [s.month, s.charged, s.unpaid])).toEqual([
      ['2027-02', 7_000, 0],
      ['2027-03', -1_000, 0],
    ]);
  });
});

describe('시작 달에만 예전 규칙 (당월 11일 마감·25일 결제 → 다음 달부터 전월 1일~말일·15일 결제)', () => {
  const rules = [cycle('cardC', 25, '2026-12', 0, 11), cycle('cardC', 15, '2027-01')];
  it('11/12~12/11 사용은 12월 청구, 12/12부터는 1월 청구', () => {
    expect(billingMonthOf(rules, '2026-11-12')).toBe('2026-12');
    expect(billingMonthOf(rules, '2026-12-11')).toBe('2026-12');
    expect(billingMonthOf(rules, '2026-12-12')).toBe('2027-01');
    expect(billingMonthOf(rules, '2026-12-31')).toBe('2027-01');
    expect(billingMonthOf(rules, '2027-01-01')).toBe('2027-02');
  });
  it('결제일: 12월 25일, 1월 15일', () => {
    expect(payDate(rules, '2026-12')).toBe('2026-12-25');
    expect(payDate(rules, '2027-01')).toBe('2027-01-15');
  });
});

describe('openingMonths: 시작일에 남아 있는 청구월', () => {
  it('결제 15일·전월 말 마감: 1/1 시작이면 1월분만, 1/20 시작이면 2월분만', () => {
    expect(openingMonths(cardC, '2027-01-01')).toEqual(['2027-01']);
    expect(openingMonths(cardC, '2027-01-20')).toEqual(['2027-02']);
  });

  it('마감이 결제일보다 늦어 두 달이 겹치면 두 달 다 (결제 14일·전월 30일 마감, 1/5 시작)', () => {
    const cycles = [cycle('c', 14, '2027-01', -1, 30)];
    // 12/1~12/30 사용분 → 1/14 결제, 12/31~1/4 사용분 → 2/14 결제
    expect(openingMonths(cycles, '2027-01-05')).toEqual(['2027-01', '2027-02']);
  });

  it('규칙이 없으면 시작월', () => {
    expect(openingMonths([], '2027-03-10')).toEqual(['2027-03']);
  });
});
