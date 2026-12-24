// 은행·카드 내역(앱·웹 화면에서 복사한 표 텍스트) → 행 목록.
// 칸 이름으로 날짜·구분·내용·출금·입금·금액·잔액 칸을 찾으므로 기관마다 다른 양식을 대부분 그대로 읽는다.

import { isRealDate } from './dates';

export interface StatementRow {
  date: string;
  time: string | null;
  kind: string;
  desc: string;
  /** 들어오면 +, 나가면 − */
  amount: number;
  balance: number | null;
  /** 같은 시각끼리의 시간 순서 (원문이 최신순이면 아래 줄이 먼저) */
  seq: number;
  /** 이용카드 칸 ('체크 123'). 한 명세서에 카드가 여럿일 때 고른다 */
  card?: string;
  /** 할부 칸 ('3 / 1'). 금액이 이번 달 몫이라 결제 전체와 다르다 */
  installment?: string;
}

export interface ParsedStatement {
  rows: StatementRow[];
  /** 거래 같은데 날짜·금액·입출금 방향을 읽지 못한 줄 번호 */
  skipped: number[];
  error: string | null;
}

type Col = 'date' | 'time' | 'kind' | 'desc' | 'out' | 'in' | 'amount' | 'balance' | 'card' | 'installment';

// 위에서부터 먼저 맞는 것으로 정한다 ('출금금액'은 amount보다 out이 먼저)
const COLUMN_PATTERNS: [Col, RegExp][] = [
  ['balance', /(?<!결제\s?후\s?)잔액/], // 카드의 '결제후 잔액'은 남은 할부금
  ['installment', /할부/],
  ['card', /^이용\s?카드/],
  ['out', /(?<!입)출금|찾으신|지급/],
  ['in', /입금(?!완납|하실)|맡기신/], // '입금완납 금액', '입금하실 금액'은 카드 대금
  ['date', /일시|일자|거래일|이용일|승인일|사용일|날짜/],
  ['time', /시간|시각/],
  // 적요는 '내용' 칸이 따로 있으면 거래 종류(예: 체크카드·펌뱅킹 이체), 없으면 내용으로 쓴다 (detectColumns)
  ['kind', /(?<!혜택\s?)구분|거래종류|적요|입출금(?!\s*금?액)/],
  ['desc', /기재내용|적요|내용|내역|가맹점|이용처|사용처/],
];
// 금액 칸이 여럿이면 실제 청구되는 원화 금액을 고른다 (카드: 이용총액은 할인 전·외화일 수 있음)
const AMOUNT_PATTERNS = [/내실|청구금액|결제금액|결제원금/, /이용금액|승인금액|금액|총액/];

// 이런 이름이면 카드 사용 금액: 양수 = 사용이고, 잔액 칸이 있어도 통장 잔액이 아니다
const CARD_AMOUNT = /이용|사용|승인|결제|청구|내실|매출/;

// 2027.01.05 / 2027. 1. 5. / 2027-01-05 / 27/1/5 / 2027년 1월 5일 / 20270105, 뒤에 시각이 붙을 수 있음
const DATE = /^(?:(\d{2,4})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})[.일]?|(\d{4})(\d{2})(\d{2}))(?:\s+(\d{1,2}:\d{2}(?::\d{2})?))?/;

/** 정렬되도록 시를 두 자리로 (8:43:46 → 08:43:46) */
const padTime = (t: string | undefined) => (t ? t.trim().padStart(t.trim().indexOf(':') === 1 ? t.trim().length + 1 : 0, '0') : null);

function parseDateCell(cell: string): { date: string; time: string | null } | null {
  const m = DATE.exec(cell.trim());
  if (!m) return null;
  const [y, mo, d] = m[1] ? [m[1], m[2]!, m[3]!] : [m[4]!, m[5]!, m[6]!];
  const year = y.length === 2 ? `20${y}` : y;
  const date = `${year}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
  return isRealDate(date) ? { date, time: padTime(m[7]) } : null;
}

function parseNumber(cell: string | undefined): number | null {
  if (cell === undefined) return null;
  const t = cell.replace(/[,\s원]/g, '');
  if (t === '' || t === '-') return 0;
  return /^[-+]?\d+$/.test(t) ? Number(t) : null;
}

function detectColumns(cells: string[]): Partial<Record<Col, number>> | null {
  const cols: Partial<Record<Col, number>> = {};
  cells.forEach((cell, i) => {
    const hit = COLUMN_PATTERNS.find(([col, re]) => cols[col] === undefined && re.test(cell));
    if (hit) cols[hit[0]] = i;
  });
  if (cols.desc === undefined && cols.kind !== undefined && /적요/.test(cells[cols.kind]!)) {
    cols.desc = cols.kind;
    delete cols.kind;
  }
  const taken = new Set(Object.values(cols));
  for (const re of AMOUNT_PATTERNS) {
    const i = cells.findIndex((cell, j) => !taken.has(j) && re.test(cell));
    if (i >= 0) {
      cols.amount = i;
      break;
    }
  }
  const hasMoney = cols.amount !== undefined || cols.out !== undefined || cols.in !== undefined;
  return cols.date !== undefined && hasMoney ? cols : null;
}

type Separator = RegExp | string | 'csv';

/**
 * 칸 구분자는 제목 줄로 정한다: 탭 → 쉼표(CSV 파일) → 공백 4칸(탭이 공백으로 바뀐 붙여넣기, 빈 칸도 자리를 지킨다) → 공백 2칸 이상
 */
function separatorFor(header: string): Separator {
  if (header.includes('\t')) return '\t';
  if (header.split(',').length >= 3) return 'csv';
  if (header.trim().split(/ {4}/).length >= 3) return / {4}/;
  return /\s{2,}/;
}

/** CSV 한 줄: 따옴표 안의 쉼표("125,460")와 "" 이스케이프 */
function splitCsv(line: string): string[] {
  const cells: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') (cell += '"'), i++;
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') cells.push(cell), (cell = '');
    else cell += ch;
  }
  cells.push(cell);
  return cells;
}

const splitCells = (line: string, sep: Separator) =>
  (sep === 'csv' ? splitCsv(line) : line.replace(/\s+$/, '').split(sep)).map((c) => c.trim());

/** 구분 칸의 입금·출금 → 부호. '입금취소'처럼 뒤집히는 말은 판단하지 않는다 */
function signOfKind(kind: string): 1 | -1 | null {
  if (/취소/.test(kind)) return null;
  const [into, out] = [/입금/.test(kind), /(?<!입)출금/.test(kind)];
  return into === out ? null : into ? 1 : -1;
}

/**
 * 금액 칸이 하나일 때 부호를 정한다 (rows의 amount는 원문 값). 방향을 알 수 없는 행을 돌려준다.
 * '+'가 붙은 값이 있으면 원문 부호 → 구분 칸의 입금·출금 → 통장이면 앞 행과의 잔액 차이 → 카드처럼 양수 = 사용
 */
function applySigns(rows: StatementRow[], plusSeen: boolean, cardAmount: boolean): Set<StatementRow> {
  const unknown = new Set<StatementRow>();
  if (plusSeen) return unknown;
  const raw = new Map(rows.map((r) => [r, r.amount]));
  const hasMinus = rows.some((r) => r.amount < 0);

  // 잔액이 금액만큼 늘었으면 입금, 줄었으면 출금
  const delta = new Map<StatementRow, number>();
  if (!cardAmount) {
    const ordered = chronological(rows);
    ordered.forEach((r, i) => {
      const before = ordered[i - 1]?.balance;
      if (r.amount === 0 || r.balance === null || before === null || before === undefined) return;
      const change = r.balance - before;
      if (Math.abs(change) === Math.abs(r.amount)) delta.set(r, change);
    });
  }
  const asIs = [...delta].filter(([r, change]) => change === raw.get(r)).length;
  const keepSign = hasMinus && asIs > delta.size - asIs;

  for (const r of rows) {
    const value = raw.get(r)!;
    const sign = signOfKind(r.kind);
    if (sign !== null) r.amount = sign * Math.abs(value);
    else if (delta.has(r)) r.amount = delta.get(r)!;
    else {
      r.amount = keepSign ? value : -value;
      // 다른 행은 잔액으로 방향이 정해졌는데 이 행만 모르면(첫 행 등) 추측하지 않는다
      if (delta.size && !hasMinus && value !== 0) unknown.add(r);
    }
  }
  return unknown;
}

export function parseStatement(text: string): ParsedStatement {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  let cols: Partial<Record<Col, number>> | null = null;
  let width = 0;
  let sep: Separator = '\t';
  let rows: StatementRow[] = [];
  const lineOf = new Map<StatementRow, number>();
  const skipped: number[] = [];
  let plusSeen = false;
  let cardAmount = false;

  for (const [index, line] of lines.entries()) {
    if (!line.trim()) continue;
    if (!cols) {
      sep = separatorFor(line);
      const header = splitCells(line, sep);
      cols = detectColumns(header);
      width = header.length;
      cardAmount = cols?.amount !== undefined && CARD_AMOUNT.test(header[cols.amount]!);
      continue;
    }
    let cells = splitCells(line, sep);
    const when = parseDateCell(cells[cols.date!] ?? '');
    if (!when) {
      // 합계·안내 문구는 넘기고, 숫자로 시작하는데 못 읽은 날짜(연도 없음 등)는 알린다
      const money = [cols.out, cols.in, cols.amount].some((i) => i !== undefined && parseNumber(cells[i]));
      if (money && /^\d/.test(cells[cols.date!] ?? '')) skipped.push(index + 1);
      continue;
    }
    // 공백으로 나눌 때 내용 칸 안의 연속 공백 때문에 칸이 늘어나면 내용 칸으로 합친다
    if (sep !== 'csv' && cells.length > width && cols.desc !== undefined) {
      const extra = cells.length - width;
      const d = cols.desc;
      cells = [...cells.slice(0, d), cells.slice(d, d + extra + 1).join(' '), ...cells.slice(d + extra + 1)];
    }
    const out = parseNumber(cols.out !== undefined ? cells[cols.out] : undefined);
    const inn = parseNumber(cols.in !== undefined ? cells[cols.in] : undefined);
    const amt = parseNumber(cols.amount !== undefined ? cells[cols.amount] : undefined);
    if (cols.amount !== undefined && /^\s*\+/.test(cells[cols.amount] ?? '')) plusSeen = true;
    const amount = cols.out !== undefined || cols.in !== undefined ? (inn ?? 0) - (out ?? 0) : amt;
    if (amount === null || (cols.out !== undefined && out === null) || (cols.in !== undefined && inn === null)) {
      skipped.push(index + 1);
      continue;
    }
    const time = cols.time !== undefined && /^\d{1,2}:\d{2}/.test(cells[cols.time] ?? '') ? padTime(cells[cols.time]) : when.time;
    const card = cols.card !== undefined ? cells[cols.card] || undefined : undefined;
    const months = cols.installment !== undefined ? (cells[cols.installment] ?? '') : '';
    const row: StatementRow = {
      ...when,
      time,
      kind: cols.kind !== undefined ? (cells[cols.kind] ?? '') : (card ?? ''),
      desc: (cols.desc !== undefined ? (cells[cols.desc] ?? '') : '').replace(/\s+/g, ' ').trim(),
      amount,
      // 비어 있으면 잔액 없음 (카드 내역의 '결제후 잔액' 등)
      balance: cols.balance !== undefined && cells[cols.balance] ? parseNumber(cells[cols.balance]) : null,
      seq: 0,
      ...(card && { card }),
      ...(/[1-9]/.test(months) && { installment: months }),
    };
    rows.push(row);
    lineOf.set(row, index + 1);
  }

  // 원문 정렬 방향: 첫 행이 마지막 행보다 늦으면 최신순
  const newestFirst = rows.length > 1 && rows[0]!.date > rows.at(-1)!.date;
  rows.forEach((r, i) => (r.seq = newestFirst ? rows.length - i : i));

  if (cols && cols.out === undefined && cols.in === undefined) {
    const unknown = applySigns(rows, plusSeen, cardAmount);
    rows = rows.filter((r) => !unknown.has(r));
    skipped.push(...[...unknown].map((r) => lineOf.get(r)!));
    skipped.sort((a, b) => a - b);
  }

  if (!cols) return { rows: [], skipped: [], error: '표의 제목 줄(날짜·금액 칸)을 찾지 못했어요' };
  return { rows, skipped, error: null };
}

/** 오래된 것부터 */
export const chronological = (rows: StatementRow[]) =>
  [...rows].sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? '') || a.seq - b.seq);
