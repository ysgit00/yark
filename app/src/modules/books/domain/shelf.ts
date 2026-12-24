// 책장: 해별 묶음과 자동으로 그리는 책등의 너비·색
import type { Book } from './types';
import { yearOf } from './voyage';

export interface Shelves {
  /** 읽는 중. 최근에 시작한 책이 위 */
  reading: Book[];
  /** 최근 해가 위. 올해는 책이 없어도 있다. 한 해 안에서는 먼저 끝낸 책이 왼쪽 */
  years: { year: string; books: Book[] }[];
  /** 완독일을 모르는 책 */
  undated: Book[];
}

const text = (a: string | null, b: string | null) => (a ?? '').localeCompare(b ?? '');

export function shelvesOf(books: Book[], thisYear: string): Shelves {
  const byYear = new Map<string, Book[]>([[thisYear, []]]);
  for (const b of books) {
    const y = yearOf(b);
    if (y) byYear.set(y, [...(byYear.get(y) ?? []), b]);
  }
  return {
    reading: books.filter((b) => b.status === 'reading').sort((a, b) => text(b.startedAt, a.startedAt) || text(b.createdAt, a.createdAt)),
    years: [...byYear]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([year, list]) => ({ year, books: list.sort((a, b) => text(a.finishedAt, b.finishedAt) || text(a.createdAt, b.createdAt)) })),
    undated: books.filter((b) => b.status === 'done' && !b.finishedAt).sort((a, b) => text(a.createdAt, b.createdAt)),
  };
}

/** 책장에서 고르는 기간: 해('2026'), 전체(목록에서만), 완독일 모름 */
export const ALL = 'all';
export const UNDATED = 'undated';

/** 고를 수 있는 기간. 최근이 앞 */
export const periodsOf = (s: Shelves, list: boolean) => [
  ...(list ? [ALL] : []),
  ...s.years.map((y) => y.year),
  ...(s.undated.length ? [UNDATED] : []),
];

/** 목록 보기: 최근에 완독한 책이 위. 전체면 해마다 한 묶음 */
export function listOf(s: Shelves, period: string): { period: string; books: Book[] }[] {
  const groups = [...s.years.map((y) => ({ period: y.year, books: [...y.books].reverse() })), { period: UNDATED, books: s.undated }];
  return groups.filter((g) => g.books.length && (period === ALL || g.period === period));
}

/** '11.23 ~ 12.7'. 시작한 해가 완독한 해와 다르면 시작일에 해를 붙인다: '25.12.11 ~ 2.23' */
export function dateRange(b: Pick<Book, 'startedAt' | 'finishedAt'>): string {
  const day = (d: string) => `${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))}`;
  const { startedAt: from, finishedAt: to } = b;
  if (!from || from === to) return to ? day(to) : '';
  const start = from.slice(0, 4) === to?.slice(0, 4) ? day(from) : `${from.slice(2, 4)}.${day(from)}`;
  return to ? `${start} ~ ${day(to)}` : `${start} ~`;
}

/** 책등 너비(px): 쪽수 ÷ 20, 14~48. 쪽수를 모르면 18. 20은 예스24 책등 사진의 실제 비율과 가장 가까운 값이다 */
export const spineWidth = (pages: number | null) => (pages ? Math.min(48, Math.max(14, Math.round(pages / 20))) : 18);

/** 책등 색: 바탕, 띠, 글자 */
export const SPINES: Record<string, { label: string; body: string; band: string; ink: string }> = {
  pink: { label: '분홍', body: '#FF8CC0', band: '#D6246E', ink: '#2A1B4A' },
  mint: { label: '민트', body: '#8FE3D3', band: '#2F9C92', ink: '#2A1B4A' },
  lilac: { label: '연보라', body: '#C9B8FF', band: '#8468E8', ink: '#2A1B4A' },
  yellow: { label: '노랑', body: '#FFE27A', band: '#E09A3A', ink: '#2A1B4A' },
  sky: { label: '하늘', body: '#A6D6FF', band: '#4A6BE0', ink: '#2A1B4A' },
  white: { label: '흰색', body: '#FFFFFF', band: '#FF5FA2', ink: '#2A1B4A' },
  violet: { label: '보라', body: '#5A3BA3', band: '#FFA3CB', ink: '#FFFFFF' },
  navy: { label: '남색', body: '#3D4E94', band: '#5FD6C6', ink: '#FFFFFF' },
};

/** 고른 색, 없으면 id로 정한 색 (같은 책은 늘 같은 색) */
export function spineOf(book: Pick<Book, 'id' | 'color'>) {
  const names = Object.keys(SPINES);
  let hash = 0;
  for (const ch of book.id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return SPINES[book.color ?? ''] ?? SPINES[names[hash % names.length]!]!;
}
