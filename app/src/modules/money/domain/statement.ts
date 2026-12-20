// 은행·카드 내역(앱·웹 화면에서 복사한 표 텍스트) → 행 목록.
// 칸 이름으로 날짜·구분·내용·출금·입금·금액·잔액 칸을 찾으므로 기관마다 다른 양식을 대부분 그대로 읽는다.

export interface StatementRow {
  date: string;
  time: string | null;
  kind: string;
  desc: string;
  /** 들어오면 +, 나가면 − */
  amount: number;
  balance: number | null;
  /** 원문에서 몇 번째 줄인지 */
  line: number;
  /** 같은 시각끼리의 시간 순서 (원문이 최신순이면 아래 줄이 먼저) */
  seq: number;
}

export interface ParsedStatement {
  rows: StatementRow[];
  /** 날짜는 있는데 읽지 못한 줄 번호 */
  skipped: number[];
  error: string | null;
}

type Col = 'date' | 'time' | 'kind' | 'desc' | 'out' | 'in' | 'amount' | 'balance';

// 위에서부터 먼저 맞는 것으로 정한다 ('출금금액'은 amount보다 out이 먼저)
const COLUMN_PATTERNS: [Col, RegExp][] = [
  ['balance', /잔액/],
  ['out', /출금|찾으신|지급/],
  ['in', /입금|맡기신/],
  ['date', /일시|일자|거래일|이용일|승인일|사용일|날짜/],
  ['time', /시간|시각/],
  // 적요는 '내용' 칸이 따로 있으면 거래 종류(예: 체크카드·펌뱅킹 이체), 없으면 내용으로 쓴다 (detectColumns)
  ['kind', /구분|거래종류|적요/],
  ['desc', /기재내용|적요|내용|내역|가맹점|이용처|사용처/],
];
// 금액 칸이 여럿이면 실제 청구되는 원화 금액을 고른다 (카드: 이용총액은 할인 전·외화일 수 있음)
const AMOUNT_PATTERNS = [/내실|청구금액|결제금액|결제원금/, /이용금액|승인금액|금액|총액/];

// 2027.01.05 / 2027-01-05 / 27/1/5 / 20270105, 뒤에 시각이 붙을 수 있음
const DATE = /^(?:(\d{2,4})[.\-/](\d{1,2})[.\-/](\d{1,2})|(\d{4})(\d{2})(\d{2}))(?:\s+(\d{1,2}:\d{2}(?::\d{2})?))?/;

/** 정렬되도록 시를 두 자리로 (8:43:46 → 08:43:46) */
const padTime = (t: string | undefined) => (t ? t.trim().padStart(t.trim().indexOf(':') === 1 ? t.trim().length + 1 : 0, '0') : null);

function parseDateCell(cell: string): { date: string; time: string | null } | null {
  const m = DATE.exec(cell.trim());
  if (!m) return null;
  const [y, mo, d] = m[1] ? [m[1], m[2]!, m[3]!] : [m[4]!, m[5]!, m[6]!];
  const year = y.length === 2 ? `20${y}` : y;
  return { date: `${year}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`, time: padTime(m[7]) };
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

export function parseStatement(text: string): ParsedStatement {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  let cols: Partial<Record<Col, number>> | null = null;
  let width = 0;
  let sep: Separator = '\t';
  const rows: StatementRow[] = [];
  const skipped: number[] = [];
  // 금액 칸 하나: 보통 카드 내역처럼 양수 = 사용. '+'가 붙은 값이 있으면 페이 내역처럼 부호 그대로(+ 들어옴, − 나감)
  let signed = false;

  lines.forEach((line, index) => {
    if (!line.trim()) return;
    if (!cols) {
      sep = separatorFor(line);
      const header = splitCells(line, sep);
      cols = detectColumns(header);
      width = header.length;
      return;
    }
    let cells = splitCells(line, sep);
    const when = parseDateCell(cells[cols.date!] ?? '');
    if (!when) return; // 합계·안내 문구 등
    // 공백으로 나눌 때 내용 칸 안의 연속 공백 때문에 칸이 늘어나면 내용 칸으로 합친다
    if (sep !== 'csv' && cells.length > width && cols.desc !== undefined) {
      const extra = cells.length - width;
      const d = cols.desc;
      cells = [...cells.slice(0, d), cells.slice(d, d + extra + 1).join(' '), ...cells.slice(d + extra + 1)];
    }
    const out = parseNumber(cols.out !== undefined ? cells[cols.out] : undefined);
    const inn = parseNumber(cols.in !== undefined ? cells[cols.in] : undefined);
    const amt = parseNumber(cols.amount !== undefined ? cells[cols.amount] : undefined);
    if (cols.amount !== undefined && /^\s*\+/.test(cells[cols.amount] ?? '')) signed = true;
    const amount = cols.out !== undefined || cols.in !== undefined ? (inn ?? 0) - (out ?? 0) : amt === null ? null : -amt;
    if (amount === null || (cols.out !== undefined && out === null) || (cols.in !== undefined && inn === null)) {
      skipped.push(index + 1);
      return;
    }
    const time = cols.time !== undefined && /^\d{1,2}:\d{2}/.test(cells[cols.time] ?? '') ? padTime(cells[cols.time]) : when.time;
    rows.push({
      ...when,
      time,
      kind: cols.kind !== undefined ? (cells[cols.kind] ?? '') : '',
      desc: (cols.desc !== undefined ? (cells[cols.desc] ?? '') : '').replace(/\s+/g, ' ').trim(),
      amount,
      // 비어 있으면 잔액 없음 (카드 내역의 '결제후 잔액' 등)
      balance: cols.balance !== undefined && cells[cols.balance] ? parseNumber(cells[cols.balance]) : null,
      line: index + 1,
      seq: 0,
    });
  });

  if (signed && cols && (cols as Partial<Record<Col, number>>).out === undefined && (cols as Partial<Record<Col, number>>).in === undefined)
    rows.forEach((r) => (r.amount = -r.amount));

  // 원문 정렬 방향: 첫 행이 마지막 행보다 늦으면 최신순
  const newestFirst = rows.length > 1 && rows[0]!.date > rows.at(-1)!.date;
  rows.forEach((r, i) => (r.seq = newestFirst ? rows.length - i : i));

  if (!cols) return { rows: [], skipped: [], error: '표의 제목 줄(날짜·금액 칸)을 찾지 못했어요' };
  return { rows, skipped, error: null };
}

/** 오래된 것부터 */
export const chronological = (rows: StatementRow[]) =>
  [...rows].sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? '') || a.seq - b.seq);
