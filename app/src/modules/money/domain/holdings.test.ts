import { describe, expect, it } from 'vitest';
import { applyTrades, estimateUnits, holdingsByAccount, holdingValue, staleHoldings, type Holding, type Price } from './holdings';
import { valuationSuggestions } from './suggestions';
import type { Transaction } from './types';

const h = (p: Partial<Holding>): Holding => ({
  id: 'h', accountId: 'isa', name: 'x', symbol: null, quantity: 0, costBasis: null, manualValue: null,
  since: '2026-12-21', sortOrder: 0, archived: false, ...p,
});
const price = (id: string, value: number, currency = 'KRW', date = '2026-12-21'): Price => ({ id, price: value, currency, date, fetchedAt: '' });
const prices = new Map(
  [
    price('KRX:069500', 50_000), price('NASDAQ:AAPL', 200, 'USD'), price('CURRENCY:USDKRW', 1400),
    price('FUND:K00000000001', 1234.56), price('KRX:069500@2026-11', 48_000, 'KRW', '2026-11-28'),
  ].map((p) => [p.id, p]),
);
const today = '2026-12-21';

describe('holdingValue', () => {
  it('국내 종목 = 수량 × 시세', () => expect(holdingValue(h({ symbol: 'KRX:069500', quantity: 30 }), prices, today, today)).toBe(1_500_000));
  it('미국 종목은 환율을 곱한다', () => expect(holdingValue(h({ symbol: 'NASDAQ:AAPL', quantity: 3 }), prices, today, today)).toBe(840_000));
  it('달러 예수금', () => expect(holdingValue(h({ symbol: 'CASH:USD', quantity: 100 }), prices, today, today)).toBe(140_000));
  it('펀드 기준가는 1000좌당, 원 미만은 버린다', () => expect(holdingValue(h({ symbol: 'FUND:K00000000001', quantity: 10_001 }), prices, today, today)).toBe(12_346));
  it('시세가 없으면 manualValue', () => {
    expect(holdingValue(h({ manualValue: 1_000_000 }), prices, today, today)).toBe(1_000_000);
    expect(holdingValue(h({ symbol: 'KRX:999999', quantity: 1, manualValue: 7 }), prices, today, today)).toBe(7);
    expect(holdingValue(h({ symbol: 'KRX:999999', quantity: 1 }), prices, today, today)).toBeNull();
  });
  it('since 이전은 0 (그 전 잔액은 원장에 있다)', () => expect(holdingValue(h({ symbol: 'KRX:069500', quantity: 30 }), prices, '2026-12-20', today)).toBe(0));
  it('지난 달은 그 달 마지막 시세', () => {
    const old = h({ symbol: 'KRX:069500', quantity: 30, since: '2026-11-01' });
    expect(holdingValue(old, prices, '2026-11-30', today)).toBe(1_440_000);
  });
});

describe('holdingsByAccount', () => {
  it('보관한 종목은 빼고 계좌별로 더한다', () => {
    const list = [h({ symbol: 'KRX:069500', quantity: 1 }), h({ manualValue: 100 }), h({ manualValue: 5, archived: true }), h({ accountId: 'irp', manualValue: 9 })];
    const map = holdingsByAccount(list, prices, today, today);
    expect(map.get('isa')).toBe(50_100);
    expect(map.get('irp')).toBe(9);
  });
});

describe('staleHoldings', () => {
  it('시세가 오래됐거나 없는 종목', () => {
    const p = new Map(prices);
    p.set('KRX:069500', price('KRX:069500', 1, 'KRW', '2026-12-10'));
    const list = [h({ id: 'a', symbol: 'KRX:069500' }), h({ id: 'b', symbol: 'NASDAQ:AAPL' }), h({ id: 'c', symbol: 'KRX:000000' }), h({ id: 'd' })];
    expect(staleHoldings(list, p, today).map((x) => x.id)).toEqual(['a', 'c']);
  });
});

const trade = (p: Partial<Transaction>): Transaction => ({
  id: 't', date: '2026-12-22', type: 'buy', amount: 0, categoryId: null, accountId: 'isa', toAccountId: null, instrumentId: null,
  memo: null, billingMonth: null, originalId: null, recurringId: null, createdAt: '', holdingId: 'h', quantity: 0, ...p,
});
const pos = (list: Holding[], txs: Transaction[], asOf?: string) => new Map(applyTrades(list, txs, asOf).map((p) => [p.holding.id, p]));

describe('applyTrades', () => {
  const base = h({ symbol: 'KRX:069500', quantity: 10, costBasis: 100_000 });
  it('매수: 수량·매입금액 증가', () => {
    const p = pos([base], [trade({ quantity: 5, amount: 60_000 })]).get('h')!;
    expect(p.holding.quantity).toBe(15);
    expect(p.holding.costBasis).toBe(160_000);
  });
  it('매도: 평균단가만큼 매입금액이 줄고 차이가 실현 손익', () => {
    const p = pos([base], [trade({ type: 'sell', quantity: 4, amount: 50_000 })]).get('h')!;
    expect(p.holding.quantity).toBe(6);
    expect(p.holding.costBasis).toBe(60_000);
    expect(p.realized).toBe(10_000);
  });
  it('스냅샷 이전·asOf 이후 매매는 무시', () => {
    const txs = [trade({ date: '2026-12-20', quantity: 1, amount: 1 }), trade({ date: '2026-12-30', quantity: 1, amount: 1 })];
    expect(pos([base], txs, '2026-12-25').get('h')!.holding.quantity).toBe(10);
  });
  it('달러 사용: 같은 계좌 달러 예수금 감소, 매입금액에 달러 × 환율', () => {
    const cash = h({ id: 'usd', symbol: 'CASH:USD', quantity: 114 });
    const nv = h({ id: 'nv', symbol: 'NASDAQ:NVDA', quantity: 0, costBasis: 0 });
    const m = pos([cash, nv], [trade({ holdingId: 'nv', quantity: 1, amount: 150_000, usd: 100, fx: 1400 })]);
    expect(m.get('usd')!.holding.quantity).toBe(14);
    expect(m.get('nv')!.holding.costBasis).toBe(290_000);
    const sold = pos([cash, nv], [trade({ holdingId: 'nv', quantity: 1, amount: 150_000, usd: 100, fx: 1400 }), trade({ type: 'sell', date: '2026-12-23', holdingId: 'nv', quantity: 1, amount: 0, usd: 250, fx: 1400 })]);
    expect(sold.get('usd')!.holding.quantity).toBe(264);
    expect(sold.get('nv')!.realized).toBe(60_000);
  });
  it('시세 없는 종목의 평가금액은 매입·매도만큼 움직인다', () => {
    const manual = h({ manualValue: 2_000_000, costBasis: 2_000_000, quantity: 2000 });
    expect(pos([manual], [trade({ quantity: 100, amount: 100_000 })]).get('h')!.holding.manualValue).toBe(2_100_000);
  });
  it('매입금액을 모르면 실현 손익도 모른다', () => {
    expect(pos([h({ quantity: 10 })], [trade({ type: 'sell', quantity: 1, amount: 5 })]).get('h')!.realized).toBeNull();
  });
});

describe('estimateUnits', () => {
  it('펀드 금액 → 최신 기준가로 좌수', () => expect(estimateUnits(h({ symbol: 'FUND:K00000000001' }), prices, 300_000)).toBe(243_001));
  it('펀드가 아니면 null', () => expect(estimateUnits(h({ symbol: 'KRX:069500' }), prices, 300_000)).toBeNull());
});

describe('valuationSuggestions', () => {
  const list = [h({ id: 'm', manualValue: 1 }), h({ id: 'u', symbol: 'CASH:USD', quantity: 5 }), h({ id: 's', symbol: 'KRX:069500' }), h({ id: 'v', manualValue: 1, valuedAt: '2027-01-03' })];
  it('이번 달에 안 맞춘 시세 없는 종목과 달러 예수금', () => {
    expect(valuationSuggestions(list, '2026-12-28')).toEqual([]);
    expect(valuationSuggestions(list, '2027-01-05').map((s) => s.kind === 'valuation' && [s.holding.id, s.amount])).toEqual([['m', 1], ['u', 5]]);
  });
});
