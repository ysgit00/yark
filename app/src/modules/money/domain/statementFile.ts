// 명세서 파일(HTML·CSV) → 붙여넣기와 같은 표 텍스트. 카드사 이메일 명세서는 제목이 두 줄이고 칸이 합쳐져 있다.

import { isRealDate } from './dates';
import { parseStatement } from './statement';

export interface Cell {
  text: string;
  rowspan: number;
  colspan: number;
}
export interface Table {
  /** 제목 줄 (thead) */
  head: Cell[][];
  body: Cell[][];
}

/** UTF-8이 아니면 국내 금융기관이 쓰는 EUC-KR로 읽는다 */
export function decodeStatement(data: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    return new TextDecoder('euc-kr').decode(data);
  }
}

export const isHtml = (text: string) => /<table[\s>]/i.test(text) || /^\s*(<!doctype html|<html)/i.test(text);

/** 합쳐진 칸(rowspan·colspan)을 펴서 줄마다 칸 수를 맞춘다 */
export function expand(rows: Cell[][]): string[][] {
  const grid: string[][] = rows.map(() => []);
  rows.forEach((row, y) => {
    let x = 0;
    for (const cell of row) {
      while (grid[y]![x] !== undefined) x++;
      for (let dy = 0; dy < cell.rowspan && y + dy < rows.length; dy++) {
        for (let dx = 0; dx < cell.colspan; dx++) grid[y + dy]![x + dx] = cell.text;
      }
      x += cell.colspan;
    }
  });
  return grid.map((r) => Array.from(r, (c) => c ?? ''));
}

/** 표 → 탭으로 나눈 텍스트. 여러 줄 제목은 '이용금액 할인금액'처럼 한 줄로 합친다 */
export function toText(table: Table): string {
  const head = expand(table.head);
  const width = Math.max(0, ...head.map((r) => r.length));
  const title = Array.from({ length: width }, (_, x) => [...new Set(head.map((r) => r[x] ?? ''))].filter(Boolean).join(' '));
  return [...(width ? [title] : []), ...expand(table.body)].map((r) => r.join('\t')).join('\n');
}

/** 파일 이름의 날짜(LOTTECARD_20261218). 없으면 null */
export function dateInName(name: string): string | null {
  const m = /(20\d{2})(\d{2})(\d{2})/.exec(name);
  const date = m && `${m[1]}-${m[2]}-${m[3]}`;
  return date && isRealDate(date) ? date : null;
}

/**
 * 첫 칸의 연도 없는 날짜('12.1')에 연도를 붙인다: 명세서 날짜(until)를 넘지 않는 가장 가까운 해.
 * 롯데카드처럼 '이용내역' 한 칸에 날짜와 가게가 같이 있으면 두 칸으로 나눈다
 */
export function completeDates(text: string, until: string): string {
  const [title = '', ...lines] = text.split('\n');
  const joined = /^이용\s?내역(\t|$)/.test(title);
  const rows = lines.map((line) => {
    const m = /^(\d{1,2})[./](\d{1,2})(?![./\d])\s*/.exec(line);
    if (!m) return joined ? `\t${line}` : line;
    const day = `${m[1]!.padStart(2, '0')}-${m[2]!.padStart(2, '0')}`;
    const year = Number(until.slice(0, 4)) - (day > until.slice(5) ? 1 : 0);
    return `${year}-${day}\t${line.slice(m[0].length)}`;
  });
  return [joined ? `이용일자\t${title}` : title, ...rows].join('\n');
}

/** 거래가 가장 많이 읽히는 표. 없으면 null. until은 연도 없는 날짜의 기준 */
export function pickStatementTable(tables: Table[], until: string): string | null {
  let best: { text: string; count: number } | null = null;
  for (const text of tables.map((t) => completeDates(toText(t), until))) {
    const { rows, skipped } = parseStatement(text);
    const count = rows.length + skipped.length;
    if (count > (best?.count ?? 0)) best = { text, count };
  }
  return best?.text ?? null;
}

/** HTML의 표들. DOMParser는 스크립트를 실행하거나 이미지를 받지 않는다 */
export function readTables(html: string): Table[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const cells = (row: HTMLTableRowElement): Cell[] =>
    [...row.cells].map((c) => {
      c.querySelectorAll('br').forEach((br) => br.replaceWith(' '));
      return { text: (c.textContent ?? '').replace(/\s+/g, ' ').trim(), rowspan: c.rowSpan || 1, colspan: c.colSpan || 1 };
    });
  return [...doc.querySelectorAll('table')].map((t) => {
    const head = t.tHead ? [...t.tHead.rows] : [];
    return { head: head.map(cells), body: [...t.tBodies].flatMap((b) => [...b.rows]).map(cells) };
  });
}
