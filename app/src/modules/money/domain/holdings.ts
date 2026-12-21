// 증권 계좌의 보유 종목 평가. 계좌 원장(거래)은 예수금, 종목은 holdings × 시세.
// 시세는 서버가 매일 받아 prices에 둔다: id = 기호(최신), 기호@YYYY-MM(그 달 마지막 값)

import { monthOf } from './dates';

export interface Holding {
  id: string;
  accountId: string;
  name: string;
  /** KRX:069500 · NASDAQ:AAPL · FUND:<펀드 표준코드> · CASH:USD. 없으면 manualValue로 평가 */
  symbol: string | null;
  /** 주식 수, 펀드는 좌수, CASH:USD는 달러 */
  quantity: number;
  /** 매입 총액(원). 모르면 null */
  costBasis: number | null;
  /** 시세가 없는 종목(정기예금, 코드 없는 펀드)의 평가금액, 시세를 못 받았을 때 대신 쓸 값 */
  manualValue: number | null;
  /** 이 날부터 평가에 넣는다 (그 전 잔액은 원장에 이미 들어 있다) */
  since: string;
  sortOrder: number;
  archived: boolean;
}

export interface Price {
  id: string;
  price: number;
  currency: string;
  date: string;
  fetchedAt: string;
}

export const FX_USD = 'CURRENCY:USDKRW';

/** asOf가 지난 달 이전이면 그 달 마지막 시세, 아니면 최신 시세 */
function priceAt(prices: Map<string, Price>, symbol: string, asOf: string, today: string) {
  const month = monthOf(asOf);
  return month < monthOf(today) ? prices.get(`${symbol}@${month}`) : prices.get(symbol);
}

/** 원화 평가금액. 시세가 없으면 manualValue, 그것도 없으면 null */
export function holdingValue(h: Holding, prices: Map<string, Price>, asOf: string, today: string): number | null {
  if (asOf < h.since) return 0;
  if (!h.symbol) return h.manualValue;
  const fx = () => priceAt(prices, FX_USD, asOf, today)?.price;
  let value: number | undefined;
  if (h.symbol === 'CASH:USD') {
    const rate = fx();
    value = rate === undefined ? undefined : h.quantity * rate;
  } else {
    const p = priceAt(prices, h.symbol, asOf, today);
    if (p && h.symbol.startsWith('FUND:')) value = (h.quantity * p.price) / 1000; // 기준가는 1000좌당
    else if (p && p.currency === 'USD') {
      const rate = fx();
      value = rate === undefined ? undefined : h.quantity * p.price * rate;
    } else if (p) value = h.quantity * p.price;
  }
  return value === undefined ? h.manualValue : Math.floor(value); // 증권사처럼 원 미만은 버린다
}

/** 계좌별 보유 종목 평가 합 */
export function holdingsByAccount(holdings: Holding[], prices: Map<string, Price>, asOf: string, today: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const h of holdings) {
    if (h.archived) continue;
    out.set(h.accountId, (out.get(h.accountId) ?? 0) + (holdingValue(h, prices, asOf, today) ?? 0));
  }
  return out;
}

/** 시세가 days일 넘게 안 들어온 종목 (서버 수집이 끊긴 것을 알리기 위해) */
export function staleHoldings(holdings: Holding[], prices: Map<string, Price>, today: string, days = 4): Holding[] {
  const limit = new Date(`${today}T00:00:00Z`).getTime() - days * 86_400_000;
  return holdings.filter((h) => {
    if (h.archived || !h.symbol) return false;
    const p = prices.get(h.symbol === 'CASH:USD' ? FX_USD : h.symbol);
    return !p || new Date(`${p.date}T00:00:00Z`).getTime() < limit;
  });
}
