import { describe, expect, it } from 'vitest';
import { holdingsByAccount, holdingValue, staleHoldings, type Holding, type Price } from './holdings';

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
