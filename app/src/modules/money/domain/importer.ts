// 내역 행 → 거래 초안. 분류 순서: 가져오기 규칙 → 다른 계좌 이름(이체) → 카드 대금 입금(제외) → 체크카드·결제수단 → 카테고리 키워드.
// 중복: 같은 행을 다시 가져온 것(importKey) + 손으로 입력했거나 다른 내역에서 가져온 거래(날짜 ±1일·금액·계좌가 같은 것)

import { balances } from './balance';
import { addDays } from './dates';
import { matchCategory, norm, type Draft } from './parser';
import { chronological, type StatementRow } from './statement';
import { isCard, type Account, type Category, type Instrument, type Transaction } from './types';

export interface ImportRule {
  id: string;
  /** 구분·내용에 이 글자가 들어 있으면 적용 */
  pattern: string;
  type: 'expense' | 'income' | 'transfer' | 'ignore';
  /** transfer일 때 상대 계좌 */
  accountId: string | null;
  categoryId: string | null;
  sortOrder: number;
}

export interface ImportContext {
  sourceAccountId: string;
  accounts: Account[];
  instruments: Instrument[];
  categories: Category[];
  rules: ImportRule[];
  transactions: Transaction[];
  startDate: string;
  defaultExpenseCategoryId: string | null;
}

export type CandidateStatus = 'new' | 'amend' | 'duplicate' | 'before_start' | 'ignored';

/** 손으로 입력한 금액과 내역 금액이 이만큼 안에서 다르면 같은 결제로 본다 (카드 결제일 할인, 포인트 차감) */
export const AMEND_TOLERANCE = 0.02;

export interface Candidate {
  row: StatementRow;
  importKey: string;
  draft: Draft;
  status: CandidateStatus;
  /** 어떤 근거로 분류했는지 (화면 표시용) */
  reason: string;
  /** status 'amend': 금액을 고칠 기존 거래. draft는 그 거래에 내역 금액·importKey를 넣은 것 */
  amends?: Transaction;
}

export const importKeyOf = (sourceAccountId: string, r: StatementRow) =>
  [sourceAccountId, r.date, r.time ?? '', r.amount, r.balance ?? '', r.desc].join('|');

/**
 * 내역의 종류: 시각·잔액이 있는지. 같은 계좌라도 통장 내역과 체크카드 명세서는 종류가 달라 같은 결제가 양쪽에 나온다.
 * 종류가 같으면 이어지는 달의 내역이므로, 하루 차이로 금액이 같아도 다른 거래다
 */
const shapeOf = (importKey: string) => {
  const [, , time, , balance] = importKey.split('|');
  return `${!!time}${!!balance}`;
};

/** importKey에서 가게 이름·잔액을 뺀 앞부분: 계좌·날짜·시각·금액 */
const headOf = (importKey: string) => importKey.split('|').slice(0, 4).join('|');

function classify(row: StatementRow, ctx: ImportContext): { draft: Draft; reason: string; ignored: boolean } {
  const text = `${row.kind} ${row.desc}`;
  const source = ctx.sourceAccountId;
  const base: Draft = {
    date: row.date,
    type: 'expense',
    amount: Math.abs(row.amount),
    categoryId: null,
    accountId: source,
    toAccountId: null,
    instrumentId: null,
    memo: row.desc || row.kind || null,
    billingMonth: null,
    originalId: null,
    recurringId: null,
    importKey: importKeyOf(source, row),
  };
  const transfer = (other: string, reason: string) => ({
    draft: { ...base, type: 'transfer' as const, accountId: row.amount < 0 ? source : other, toAccountId: row.amount < 0 ? other : source },
    reason,
    ignored: false,
  });
  // 내역 부호 그대로: 지출은 나간 돈이 +(들어오면 −, 즉 환불), 수입은 들어온 돈이 +
  const byKind = (type: 'expense' | 'income', categoryId: string | null, instrumentId: string | null, reason: string) => ({
    draft: { ...base, type, amount: type === 'expense' ? -row.amount : row.amount, instrumentId, categoryId },
    reason,
    ignored: false,
  });

  // 1. 사용자 규칙
  const rule = [...ctx.rules].sort((a, b) => a.sortOrder - b.sortOrder).find((r) => r.pattern && text.includes(r.pattern));
  if (rule) {
    if (rule.type === 'ignore') return { draft: base, reason: `규칙 '${rule.pattern}': 제외`, ignored: true };
    if (rule.type === 'transfer' && rule.accountId) return transfer(rule.accountId, `규칙 '${rule.pattern}'`);
    if (rule.type === 'expense' || rule.type === 'income') return byKind(rule.type, rule.categoryId, null, `규칙 '${rule.pattern}'`);
  }

  // 2. 다른 계좌의 이름, 없으면 별칭이 들어 있으면 이체. 짧으면 사람 이름 등과 겹치므로 3글자 이상만.
  //    결제수단과 같은 별칭은 결제일 수 있어 쓰지 않는다
  const flat = norm(text);
  const inText = (word: string) => norm(word).length >= 3 && flat.includes(norm(word));
  const isInstrument = (word: string) => ctx.instruments.some((i) => [i.name, ...i.aliases].some((n) => norm(n) === norm(word)));
  const others = ctx.accounts.filter((a) => a.id !== source);
  const other =
    others.find((a) => inText(a.name)) ?? others.find((a) => a.aliases.some((alias) => inText(alias) && !isInstrument(alias)));
  if (other) return transfer(other.id, `계좌 '${other.name}'`);

  // 3. 카드로 들어온 대금 납부·미리 입금은 제외: 은행에서는 여러 건을 묶어 한 번에 빠지므로 은행 내역의 이체가 기준.
  //    (체크하면 결제계좌에서 온 이체로 저장) 그 밖에 들어온 돈과 '취소'가 적힌 행은 결제 취소 → 아래에서 음수 지출
  const sourceAccount = ctx.accounts.find((a) => a.id === source);
  if (sourceAccount && isCard(sourceAccount) && row.amount > 0 && /입금|결제|납부/.test(text) && !/취소/.test(text)) {
    const other = sourceAccount.linkedAccountId;
    if (other) return { ...transfer(other, '카드 대금은 은행 내역의 이체로 가져와요'), ignored: true };
  }

  // 4. 결제수단: 이 계좌의 체크카드(구분에 '체크'), 또는 이름이 들어 있는 수단
  const instrument =
    ctx.instruments.find((i) => i.kind === 'check_card' && i.accountId === source && /체크/.test(row.kind)) ??
    // 별칭('카카오' 등)은 가게 이름에 흔히 들어가므로 전체 이름만
    ctx.instruments.find((i) => norm(i.name).length >= 3 && flat.includes(norm(i.name)));

  // 5. 카테고리 키워드 (결제수단·카드로 들어온 돈은 결제 취소 → 음수 지출)
  const kind: 'expense' | 'income' = row.amount < 0 || instrument || (sourceAccount && isCard(sourceAccount)) ? 'expense' : 'income';
  const matched = matchCategory(row.desc, ctx.categories.filter((c) => c.kind === kind));
  const categoryId = matched?.category.id ?? (kind === 'expense' ? ctx.defaultExpenseCategoryId : null);
  const why = [instrument?.name, matched ? `키워드 '${matched.keyword}'` : null].filter(Boolean).join(' · ') || '분류 규칙 없음';
  return byKind(kind, categoryId, instrument?.id ?? null, why);
}

/** 기존 거래가 이 계좌 잔액에 준 영향 (내역 행의 금액과 같은 부호: 들어오면 +) */
function effectOn(t: Transaction, source: string): number | null {
  if (t.type === 'transfer') return t.toAccountId === source ? t.amount : t.accountId === source ? -t.amount : null;
  if (t.accountId !== source) return null;
  if (t.type === 'expense') return -t.amount;
  if (t.type === 'income') return t.amount;
  return null; // opening·adjust는 내역 행이 아님
}

export function buildCandidates(rows: StatementRow[], ctx: ImportContext): Candidate[] {
  const source = ctx.sourceAccountId;
  const imported = new Set(ctx.transactions.map((t) => t.importKey).filter(Boolean));
  // 이 내역 밖에서 생긴 같은 거래: 손으로 입력한 것 + 다른 계좌 내역에서 가져온 이체(은행 쪽 카드 대금 등)
  // + 같은 계좌의 다른 종류 내역에서 가져온 것(통장 내역 ↔ 체크카드 명세서).
  // 한 거래는 내역 한 행하고만 짝짓는다
  const others = ctx.transactions
    .map((t) => ({ t, effect: effectOn(t, source) }))
    .filter((o): o is { t: Transaction; effect: number } => o.effect !== null);
  const sameSeries = (t: Transaction, row: StatementRow) =>
    !!t.importKey?.startsWith(`${source}|`) && shapeOf(t.importKey) === shapeOf(importKeyOf(source, row));
  const used = new Set<string>();
  // 같은 계좌에서 가져온 적이 있는데 이름만 다른 행: 앱에서 복사한 표와 명세서 파일은 띄어쓰기 등이 다르다.
  // 이름까지 같은 행과 이미 짝이 맞은 거래는 뺀다
  const keys = new Set(rows.map((r) => importKeyOf(source, r)));
  const renamed = ctx.transactions.filter((t) => t.importKey?.startsWith(`${source}|`) && !keys.has(t.importKey));
  const findRenamed = (importKey: string) => {
    const hit = renamed.find((t) => !used.has(t.id) && headOf(t.importKey!) === headOf(importKey));
    if (hit) used.add(hit.id);
    return hit;
  };
  const find = (row: StatementRow, ok: (o: { t: Transaction; effect: number }) => boolean) => {
    for (const d of [row.date, addDays(row.date, -1), addDays(row.date, 1)]) {
      const hit = others.find((o) => !used.has(o.t.id) && o.t.date === d && !sameSeries(o.t, row) && ok(o));
      if (hit) return used.add(hit.t.id), hit.t;
    }
    return null;
  };
  // 금액이 조금 다른 짝: 손으로 입력한 지출·수입만 (가져온 거래·이체는 다른 내역 기준이라 건드리지 않는다)
  const near = (row: StatementRow) => (o: { t: Transaction; effect: number }) =>
    !o.t.importKey && (o.t.type === 'expense' || o.t.type === 'income') &&
    Math.sign(o.effect) === Math.sign(row.amount) && Math.abs(o.effect - row.amount) <= Math.abs(row.amount) * AMEND_TOLERANCE;

  const list = chronological(rows).map((row): Candidate => {
    const { draft, reason, ignored } = classify(row, ctx);
    const importKey = draft.importKey!;
    let status: CandidateStatus = 'new';
    let why = reason;
    if (row.date < ctx.startDate) status = 'before_start';
    else if (imported.has(importKey)) [status, why] = ['duplicate', '이미 가져온 행'];
    else if (!ignored && findRenamed(importKey)) [status, why] = ['duplicate', '이미 가져온 행 (이름만 다름)'];
    else if (ignored) status = 'ignored';
    else if (row.amount === 0) [status, why] = ['ignored', '금액 0'];
    else if (find(row, (o) => o.effect === row.amount)) [status, why] = ['duplicate', '이미 입력한 거래와 같음'];
    // 할부는 이번 달 몫만 나와 결제 전체 금액과 다르다. 저장할지는 사용자가 고른다
    else if (row.installment) [status, why] = ['ignored', `할부 ${row.installment}: 이번 달 몫`];
    return { row, importKey, draft, status, reason: why };
  });
  // 정확히 같은 금액을 모두 짝지은 뒤에, 남은 새 거래를 금액이 조금 다른 입력 거래와 짝짓는다
  return list.map((c) => {
    if (c.status !== 'new') return c;
    const t = find(c.row, near(c.row));
    if (!t) return c;
    const { id: _id, createdAt: _at, ...rest } = t;
    const amount = t.type === 'expense' ? -c.row.amount : c.row.amount;
    return { ...c, status: 'amend', amends: t, draft: { ...rest, amount, importKey: c.importKey }, reason: `입력 ${Math.abs(t.amount).toLocaleString()} → ${Math.abs(amount).toLocaleString()}원` };
  });
}

/**
 * 시작일 이후 첫 행의 직전 잔액 = 시작 잔액 후보.
 * 내역에 잔액 칸이 있고 이 계좌의 opening 거래가 아직 없을 때만.
 */
export function openingFromStatement(rows: StatementRow[], ctx: ImportContext): number | null {
  if (ctx.transactions.some((t) => t.type === 'opening' && t.accountId === ctx.sourceAccountId)) return null;
  const first = chronological(rows).find((r) => r.date >= ctx.startDate && r.balance !== null);
  return first ? first.balance! - first.amount : null;
}

/** 내역의 마지막 잔액과 앱이 계산한 같은 날짜 잔액의 차이 (0이면 일치) */
export function balanceGap(rows: StatementRow[], sourceAccountId: string, transactions: Transaction[]) {
  const last = chronological(rows).filter((r) => r.balance !== null).at(-1);
  if (!last) return null;
  const app = balances(transactions, last.date).get(sourceAccountId) ?? 0;
  return { date: last.date, statement: last.balance!, app, gap: last.balance! - app };
}
