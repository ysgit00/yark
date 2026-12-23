import { describe, expect, it } from 'vitest';
import { accounts as base, instruments, tx } from './fixtures';
import { averageExpense, cardUsage, categoryBreakdown, inMonth, monthlyTrend, monthSummary, summarize, yearRange, yearTrend } from './stats';
import type { Account } from './types';

const accounts: Account[] = [
  ...base,
  { id: 'savings', name: '적금', type: 'savings', aliases: [], number: null, linkedAccountId: null, maturityDate: null, sortOrder: 0, archived: false },
  { id: 'cma', name: 'CMA', type: 'brokerage', aliases: [], number: null, linkedAccountId: null, maturityDate: null, sortOrder: 0, archived: false },
  { id: 'pension', name: '연금', type: 'brokerage', aliases: [], number: null, linkedAccountId: null, maturityDate: null, sortOrder: 0, archived: false },
  { id: 'loan', name: '대출', type: 'loan', aliases: [], number: null, linkedAccountId: null, maturityDate: null, sortOrder: 0, archived: false },
];
const d = (day: string, month = '2027-02') => `${month}-${day}`;

const txs = [
  tx({ type: 'opening', amount: 1_000_000, accountId: 'bankA', date: d('01') }),
  tx({ type: 'income', amount: 3_000_000, accountId: 'bankA', date: d('25'), categoryId: 'salary' }),
  tx({ type: 'expense', amount: 30_000, accountId: 'cardC', date: d('03'), categoryId: 'food' }),
  tx({ type: 'expense', amount: 4_500, accountId: 'bankA', instrumentId: 'checkA', date: d('04'), categoryId: 'cafe' }),
  tx({ type: 'expense', amount: -15_000, accountId: 'naverMoney', date: d('05'), categoryId: 'food', settlementId: 's1' }),
  tx({ type: 'expense', amount: -3_000, accountId: 'transit', date: d('06'), categoryId: 'transport' }),
  tx({ type: 'transfer', amount: 500_000, accountId: 'bankA', toAccountId: 'savings', date: d('25') }),
  tx({ type: 'transfer', amount: 200_000, accountId: 'cma', toAccountId: 'bankB', date: d('10') }),
  tx({ type: 'transfer', amount: 300_000, accountId: 'cma', toAccountId: 'pension', date: d('11') }),
  tx({ type: 'transfer', amount: 30_000, accountId: 'bankA', toAccountId: 'cardC', date: d('15') }),
  tx({ type: 'transfer', amount: 50_000, accountId: 'bankA', toAccountId: 'naverMoney', date: d('16') }),
  tx({ type: 'adjust', amount: 833_334, accountId: 'loan', date: d('25') }),
  tx({ type: 'expense', amount: 20_000, accountId: 'cardC', date: d('20', '2027-01'), categoryId: 'food' }),
  tx({ type: 'expense', amount: 9_000, accountId: 'bankA', instrumentId: 'checkA', date: d('21', '2027-01'), categoryId: 'cafe' }),
];

describe('통계', () => {
  it('요약: 저축·상환은 입출금 → 적금·증권·대출만, 증권끼리·카드 대금·페이 충전·adjust·opening은 제외', () => {
    expect(monthSummary(txs, accounts, '2027-02')).toEqual({
      income: 3_000_000,
      expense: 30_000 + 4_500 - 15_000 - 3_000,
      saving: 500_000 - 200_000,
      left: 3_000_000 - 16_500 - 300_000,
    });
  });

  it('카테고리별: 금액 큰 순, 지난달 금액, 비율은 양수 카테고리 합계 기준, 환급이 더 큰 카테고리는 맨 아래', () => {
    const rows = categoryBreakdown(txs, inMonth('2027-02'), inMonth('2027-01'));
    expect(rows.map((r) => [r.categoryId, r.amount, r.previous])).toEqual([
      ['food', 15_000, 20_000],
      ['cafe', 4_500, 9_000],
      ['transport', -3_000, 0],
    ]);
    expect(rows[0]!.share).toBeCloseTo(15_000 / 19_500);
    expect(rows[2]!.share).toBe(0);
  });

  it('카드별: 신용카드·후불은 계좌, 체크카드는 결제수단. 정산으로 받은 돈은 빼고 환불은 차감', () => {
    expect(cardUsage(txs, accounts, instruments, inMonth('2027-02'), inMonth('2027-01')).map((r) => [r.kind, r.id, r.amount, r.previous])).toEqual([
      ['account', 'cardC', 30_000, 20_000],
      ['instrument', 'checkA', 4_500, 9_000],
      ['account', 'transit', -3_000, 0],
    ]);
  });

  it('월별 추이: 최근 N개월, 시작 달 이전은 뺀다', () => {
    const trend = monthlyTrend(txs, accounts, '2027-02', 6, '2027-01-01');
    expect(trend.map((t) => [t.month, t.expense])).toEqual([['2027-01', 29_000], ['2027-02', 16_500]]);
  });
});

describe('연간 통계', () => {
  it('그 해의 달을 모두 더하고, 추이는 빈 달까지 12칸', () => {
    const { period } = yearRange('2027', '2027-03-10', '2027-01-01');
    expect(summarize([...txs, tx({ type: 'expense', amount: 7, accountId: 'bankA', date: '2026-12-31' })], accounts, period))
      .toEqual({ income: 3_000_000, expense: 45_500, saving: 300_000, left: 2_654_500 });
    const trend = yearTrend(txs, accounts, '2027');
    expect(trend).toHaveLength(12);
    expect(trend.slice(0, 3).map((t) => [t.month, t.expense])).toEqual([['2027-01', 29_000], ['2027-02', 16_500], ['2027-03', 0]]);
  });

  it('월평균은 다 기록한 달만: 진행 중인 달과 중간에 시작한 달은 뺀다', () => {
    expect(yearRange('2027', '2027-03-10', '2027-01-01').fullMonths).toEqual(['2027-01', '2027-02']);
    expect(yearRange('2027', '2027-03-10', '2027-01-15').fullMonths).toEqual(['2027-02']);
    expect(yearRange('2027', '2029-03-10', '2020-01-01').fullMonths).toHaveLength(12);
    const march = tx({ type: 'expense', amount: 999_999, accountId: 'bankA', date: '2027-03-02', categoryId: 'food' });
    const avg = averageExpense([...txs, march], ['2027-01', '2027-02'])!;
    expect(avg.total).toBe(22_750);
    expect(avg.byCategory.get('food')).toBe(17_500); // (20,000 + 15,000) / 2
    expect(averageExpense(txs, [])).toBeNull();
  });

  it('작년 비교는 같은 날짜까지, 작년 1월 1일부터 기록했을 때만', () => {
    const now = yearRange('2027', '2027-03-10', '2026-01-01').previous!;
    expect(['2026-01-01', '2026-03-10', '2026-03-11', '2025-12-31'].map(now)).toEqual([true, true, false, false]);
    expect(yearRange('2027', '2028-03-10', '2026-01-01').previous!('2026-12-31')).toBe(true);
    expect(yearRange('2027', '2027-03-10', '2026-01-02').previous).toBeNull();
  });
});
