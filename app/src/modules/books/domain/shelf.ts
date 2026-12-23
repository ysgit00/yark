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

/** 책등 너비(px): 쪽수 ÷ 14, 16~48. 쪽수를 모르면 22 */
export const spineWidth = (pages: number | null) => (pages ? Math.min(48, Math.max(16, Math.round(pages / 14))) : 22);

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
