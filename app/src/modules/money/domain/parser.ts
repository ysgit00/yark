// 채팅 입력 → 거래 초안. 규칙 기반, 순서 무관 토큰 해석.
//   점심 12000 C          지출, 계좌 C카드(별칭 C), 카테고리 식비(키워드)
//   커피 4.5천 네페 어제    지출, 수단 네이버페이 → 계좌 네이버페이 머니
//   점심 12000 네페 C      지출, 수단 네이버페이, 계좌 C카드
//   월급 3000000 B        수입 (카테고리가 수입이면 수입)
//   이체 350000 C         이체, C카드의 결제계좌 → C카드
//   이체 100000 A B       이체, A은행 → B은행
//   충전 50000 네페        이체, 충전계좌 → 네이버페이 머니
//   취소 12000 C 점심      환불 (음수 지출)
//   훠궈 98300 정산 2명  지출 + 나 포함 2명이 나눠 낼 정산 ('정산'은 생략 가능)
//   매수 S&P500 3주 45000 ISA   매수: 종목은 보유 종목 이름 일부, 계좌는 겹칠 때만
//   매수 엔비디아 1주 150000 $100  달러 예수금 100달러 + 원화 150000
//   매도 엔비디아 1주 250000       매도

import { addDays, addMonths, dayOf, monthOf } from './dates';
import type { Holding } from './holdings';
import type { Account, Category, Instrument, Transaction } from './types';

export interface ParseContext {
  accounts: Account[];
  instruments: Instrument[];
  categories: Category[];
  defaultAccountId: string;
  defaultExpenseCategoryId: string | null;
  today: string;
  holdings?: Holding[];
}

export type Draft = Omit<Transaction, 'id' | 'createdAt'>;
export type ParseResult =
  | { ok: true; draft: Draft; keyword: string | null; /** 나 포함 정산 인원 */ split?: number }
  | { ok: false; error: string };

const OPS = { 이체: 'transfer', 충전: 'charge', 취소: 'refund', 환불: 'refund', 수입: 'income', 입금: 'income', 매수: 'buy', 매도: 'sell' } as const;
type Op = (typeof OPS)[keyof typeof OPS];

export function parseAmount(token: string): number | null {
  const t = token.replace(/원$/, '');
  if (/^\d{1,3}(,\d{3})+$|^\d+$/.test(t)) return Number(t.replace(/,/g, ''));
  const man = /^(\d+(?:\.\d+)?)만(?:(\d+)천)?$/.exec(t);
  if (man) return Math.round(Number(man[1]) * 10000 + Number(man[2] ?? 0) * 1000);
  const chun = /^(\d+(?:\.\d+)?)천$/.exec(t);
  if (chun) return Math.round(Number(chun[1]) * 1000);
  return null;
}

export function parseDate(token: string, today: string): string | null {
  if (token === '오늘') return today;
  if (token === '어제') return addDays(today, -1);
  if (token === '그제' || token === '그저께') return addDays(today, -2);
  if (/^\d{4}-\d{2}-\d{2}$/.test(token)) return token;

  const md = /^(\d{1,2})[/.](\d{1,2})$/.exec(token);
  if (md) {
    const [m, d] = [Number(md[1]), Number(md[2])];
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    const year = Number(today.slice(0, 4));
    const pick = (y: number) => dayOf(`${y}-${String(m).padStart(2, '0')}`, d);
    const date = pick(year);
    return date > today ? pick(year - 1) : date; // 미래 날짜면 작년
  }

  const day = /^(\d{1,2})일$/.exec(token);
  if (day) {
    const d = Number(day[1]);
    if (d < 1 || d > 31) return null;
    const date = dayOf(monthOf(today), d);
    return date > today ? dayOf(addMonths(monthOf(today), -1), d) : date; // 미래면 지난달
  }
  return null;
}

/** 공백을 빼고 소문자로: 이름·별칭 비교용 */
export const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase();
const matches = (token: string, item: { name: string; aliases: string[] }) =>
  [item.name, ...item.aliases].some((a) => a && norm(a) === norm(token));

/** 메모에 포함된 가장 긴 키워드의 카테고리 */
export function matchCategory(text: string, categories: Category[]): { category: Category; keyword: string } | null {
  let best: { category: Category; keyword: string } | null = null;
  for (const category of categories) {
    if (category.archived) continue;
    for (const keyword of category.keywords) {
      if (keyword && text.includes(keyword) && keyword.length > (best?.keyword.length ?? 0)) {
        best = { category, keyword };
      }
    }
  }
  return best;
}

export function parse(input: string, ctx: ParseContext): ParseResult {
  const tokens = input.trim().split(/\s+/).filter(Boolean);
  const activeAccounts = ctx.accounts.filter((a) => !a.archived);
  const activeInstruments = ctx.instruments.filter((i) => !i.archived);

  let amount: number | null = null;
  let date: string | null = null;
  let op: Op | null = null;
  const accounts: Account[] = [];
  let instrument: Instrument | null = null;
  let split: number | null = null;
  let quantity: number | null = null;
  let usd: number | null = null;
  const words: string[] = [];
  const trade = tokens.includes('매수') || tokens.includes('매도');

  for (const token of tokens) {
    if (trade) {
      const q = /^(\d+(?:\.\d+)?)(주|좌)$/.exec(token);
      if (quantity === null && q) {
        quantity = Number(q[1]);
        continue;
      }
      const d = /^\$(\d+(?:\.\d+)?)$|^(\d+(?:\.\d+)?)달러$/.exec(token);
      if (usd === null && d) {
        usd = Number(d[1] ?? d[2]);
        continue;
      }
    }
    const people = /^(\d{1,2})명$/.exec(token);
    if (split === null && people && Number(people[1]) >= 2) {
      split = Number(people[1]);
      continue;
    }
    if (amount === null && (amount = parseAmount(token)) !== null) continue;
    if (date === null && (date = parseDate(token, ctx.today)) !== null) continue;
    if (op === null && token in OPS) {
      op = OPS[token as keyof typeof OPS];
      continue;
    }
    const account = activeAccounts.find((a) => matches(token, a));
    if (account) {
      accounts.push(account);
      continue;
    }
    const inst: Instrument | undefined = instrument ? undefined : activeInstruments.find((i) => matches(token, i));
    if (inst) {
      instrument = inst;
      continue;
    }
    words.push(token);
  }

  if (amount === null) return { ok: false, error: '금액을 찾지 못했어요' };

  const memo = (split !== null ? words.filter((w) => w !== '정산') : words).join(' ') || null;
  const base = {
    date: date ?? ctx.today,
    amount,
    memo,
    toAccountId: null,
    instrumentId: instrument?.id ?? null,
    billingMonth: null,
    originalId: null,
    recurringId: null,
  };
  const byId = (id: string | null | undefined) => ctx.accounts.find((a) => a.id === id);

  if (op === 'buy' || op === 'sell') {
    const holding = matchHolding(words, ctx.holdings ?? [], accounts[0]?.id);
    const accountId = holding?.accountId ?? accounts[0]?.id ?? '';
    return {
      ok: true,
      keyword: null,
      draft: { ...base, type: op, memo: null, categoryId: null, instrumentId: null, accountId, holdingId: holding?.id ?? null, quantity, usd },
    };
  }

  if (op === 'transfer' || op === 'charge') {
    // 계좌 둘: 앞 → 뒤 / 하나(또는 수단): 그 계좌의 결제·충전계좌 → 그 계좌
    const to = accounts.length >= 2 ? accounts[1] : (accounts[0] ?? byId(instrument?.accountId));
    if (!to) return { ok: false, error: '어느 계좌로 보낼지 찾지 못했어요' };
    const from = accounts.length >= 2 ? accounts[0]! : (byId(to.linkedAccountId) ?? byId(ctx.defaultAccountId));
    if (!from || from.id === to.id) return { ok: false, error: '보내는 계좌를 찾지 못했어요' };
    return {
      ok: true,
      keyword: null,
      draft: { ...base, type: 'transfer', categoryId: null, accountId: from.id, toAccountId: to.id, instrumentId: null },
    };
  }

  const accountId = accounts[0]?.id ?? instrument?.accountId ?? ctx.defaultAccountId;
  const matched = matchCategory(memo ?? '', ctx.categories);
  const isIncome = op === 'income' || (op !== 'refund' && matched?.category.kind === 'income');

  if (isIncome) {
    const categoryId = matched?.category.kind === 'income' ? matched.category.id : null;
    return { ok: true, keyword: matched?.keyword ?? null, draft: { ...base, type: 'income', accountId, categoryId } };
  }

  const categoryId = matched?.category.kind === 'expense' ? matched.category.id : ctx.defaultExpenseCategoryId;
  return {
    ok: true,
    keyword: matched?.keyword ?? null,
    draft: { ...base, type: 'expense', amount: op === 'refund' ? -amount : amount, accountId, categoryId },
    ...(split !== null && op !== 'refund' && { split }),
  };
}

/** 단어가 이름에 가장 많이 들어 있는 보유 종목. 계좌를 적었으면 그 계좌에서만, 동점이면 못 고른다 */
export function matchHolding(words: string[], holdings: Holding[], accountId?: string): Holding | null {
  let best: Holding | null = null;
  let bestScore = 0;
  let tie = false;
  for (const h of holdings) {
    if (h.archived || (accountId && h.accountId !== accountId)) continue;
    const name = norm(h.name);
    const score = words.reduce((sum, w) => (w.length >= 2 && name.includes(norm(w)) ? sum + w.length : sum), 0);
    if (score > bestScore) [best, bestScore, tie] = [h, score, false];
    else if (score && score === bestScore) tie = true;
  }
  return tie ? null : best;
}

/** 결과 카드에서 카테고리를 고쳤을 때 그 카테고리에 추가를 제안할 단어 */
export const keywordCandidate = (memo: string | null) => memo?.split(/\s+/)[0] ?? null;
