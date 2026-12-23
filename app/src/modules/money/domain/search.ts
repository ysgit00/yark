// 내역 검색: 단어가 모두 맞는 거래. 메모, 카테고리·계좌·결제수단·종목 이름(별칭 포함), 가져온 내역의 원래 내용, 금액

import { monthOf } from './dates';
import type { Holding } from './holdings';
import { norm, parseAmount } from './parser';
import type { Account, Category, Instrument, Transaction } from './types';

export interface SearchContext {
  accounts: Account[];
  categories: Category[];
  instruments: Instrument[];
  holdings: Pick<Holding, 'id' | 'name'>[];
}

export interface SearchEntry {
  tx: Transaction;
  text: string;
}

/** importKey(계좌|날짜|시각|금액|잔액|내용)에 남은 원래 내용 */
const importedDesc = (key: string | null | undefined) => key?.split('|').slice(5).join('|') ?? '';

/** 거래마다 찾을 글자를 미리 모아 둔다 (글자를 칠 때마다 다시 만들지 않게) */
export function searchIndex(transactions: Transaction[], ctx: SearchContext): SearchEntry[] {
  const named = (list: { id: string; name: string; aliases?: string[] }[]) =>
    new Map(list.map((x) => [x.id, [x.name, ...(x.aliases ?? [])]]));
  const [accounts, categories, instruments, holdings] = [named(ctx.accounts), named(ctx.categories), named(ctx.instruments), named(ctx.holdings)];
  return transactions.map((tx) => {
    const words = [
      tx.memo ?? '',
      importedDesc(tx.importKey),
      ...(categories.get(tx.categoryId ?? '') ?? []),
      ...(accounts.get(tx.accountId) ?? []),
      ...(accounts.get(tx.toAccountId ?? '') ?? []),
      ...(instruments.get(tx.instrumentId ?? '') ?? []),
      ...(holdings.get(tx.holdingId ?? '') ?? []),
    ];
    // 줄바꿈으로 이어서 두 칸에 걸친 글자가 맞지 않게 한다
    return { tx, text: words.map(norm).join('\n') };
  });
}

/** 빈 검색어면 전부 */
export function search(index: SearchEntry[], query: string): Transaction[] {
  const tokens = query.trim().split(/\s+/).filter(Boolean).map((t) => ({ text: norm(t), amount: parseAmount(t) }));
  return index
    .filter(({ tx, text }) => tokens.every((t) => text.includes(t.text) || (t.amount !== null && Math.abs(tx.amount) === t.amount)))
    .map(({ tx }) => tx);
}

export interface MonthGroup {
  month: string;
  items: Transaction[];
  expense: number;
  income: number;
}

/** 순서를 지키며 월별로 묶는다 */
export function groupByMonth(transactions: Transaction[]): MonthGroup[] {
  const groups = new Map<string, MonthGroup>();
  for (const t of transactions) {
    const month = monthOf(t.date);
    let g = groups.get(month);
    if (!g) groups.set(month, (g = { month, items: [], expense: 0, income: 0 }));
    g.items.push(t);
    if (t.type === 'expense') g.expense += t.amount;
    else if (t.type === 'income') g.income += t.amount;
  }
  return [...groups.values()];
}
