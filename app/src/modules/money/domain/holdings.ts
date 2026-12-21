// 증권 계좌의 보유 종목 평가. 계좌 원장(거래)은 예수금, 종목은 holdings × 시세.
// holdings 행은 since 날짜의 스냅샷이고, 그 뒤 매수·매도(buy/sell 거래)로 수량·매입금액을 계산한다.
// 시세는 서버가 매일 받아 prices에 둔다: id = 기호(최신), 기호@YYYY-MM(그 달 마지막 값)

import { monthOf } from './dates';
import type { Transaction } from './types';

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
  /** 평가금액(시세 없는 종목)·달러 예수금을 마지막으로 맞춘 날 */
  valuedAt?: string | null;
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
export const CASH_USD = 'CASH:USD';
export const isUsSymbol = (symbol: string | null) => /^(NASDAQ|NYSE|NYSEARCA|AMEX|BATS):/.test(symbol ?? '');

export interface Position {
  /** 매매를 반영한 종목 (quantity·costBasis·manualValue가 바뀐 사본) */
  holding: Holding;
  /** 스냅샷 이후 실현 손익. 매입금액을 모르는 종목을 팔았으면 null */
  realized: number | null;
}

/**
 * 스냅샷 + 매매 → 종목별 현재 수량·매입금액(이동평균)·실현 손익.
 * 매수: 수량 +, 매입금액 + (원화 + 달러 × 환율), 같은 계좌의 달러 예수금 − 달러
 * 매도: 평균단가 × 판 수량만큼 매입금액 −, 받은 금액과의 차이가 실현 손익, 달러 예수금 + 받은 달러
 * 시세 없는 종목의 평가금액(manualValue)은 매입금액 변화만큼 따라 움직인다.
 */
export function applyTrades(holdings: Holding[], transactions: Transaction[], asOf?: string): Position[] {
  const state = new Map(holdings.map((h) => [h.id, { h, qty: h.quantity, cost: h.costBasis, manual: 0, realized: 0 as number | null }]));
  const usdOf = (accountId: string) => [...state.values()].find((s) => s.h.accountId === accountId && s.h.symbol === CASH_USD);
  const trades = transactions
    .filter((t) => (t.type === 'buy' || t.type === 'sell') && t.holdingId && (!asOf || t.date <= asOf))
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  for (const t of trades) {
    const s = state.get(t.holdingId!);
    if (!s || t.date < s.h.since) continue; // 스냅샷 이전 매매는 이미 들어 있다
    const qty = t.quantity ?? 0;
    const usd = t.usd ?? 0;
    const krw = t.amount + Math.round(usd * (t.fx ?? 0));
    const cash = usdOf(s.h.accountId);
    if (t.type === 'buy') {
      s.qty += qty;
      s.cost = (s.cost ?? 0) + krw;
      s.manual += krw;
      if (cash && cash !== s) cash.qty -= usd;
    } else {
      const out = s.cost !== null && s.qty > 0 ? Math.round((s.cost * Math.min(qty, s.qty)) / s.qty) : null;
      s.qty -= qty;
      if (out !== null) s.cost! -= out;
      s.realized = out === null || s.realized === null ? null : s.realized + krw - out;
      s.manual -= out ?? krw;
      if (cash && cash !== s) cash.qty += usd;
    }
  }
  return [...state.values()].map(({ h, qty, cost, manual, realized }) => ({
    holding: {
      ...h,
      quantity: Math.round(qty * 10_000) / 10_000,
      costBasis: cost,
      manualValue: h.manualValue === null && manual === 0 ? null : (h.manualValue ?? 0) + manual,
    },
    realized,
  }));
}

/** 펀드를 금액으로 샀을 때 최신 기준가로 추정한 좌수. 기준가가 없으면 null */
export function estimateUnits(h: Holding, prices: Map<string, Price>, amount: number): number | null {
  const p = h.symbol?.startsWith('FUND:') ? prices.get(h.symbol) : undefined;
  return p && p.price > 0 ? Math.floor((amount * 1000) / p.price) : null; // 좌 미만은 버린다
}

/** 매달 평가금액을 손으로 맞출 종목: 시세 기호가 없는 것과 달러 예수금 */
export const needsValuation = (h: Holding) => !h.archived && (!h.symbol || h.symbol === CASH_USD);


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
