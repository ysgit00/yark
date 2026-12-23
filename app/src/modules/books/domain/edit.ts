// 책 기록 고치기: 입력 확인과 정리
import type { Book } from './types';

/** 읽은 쪽수가 맞는지. 문제가 없으면 null */
export function pageError(page: number, pages: number | null): string | null {
  if (!Number.isInteger(page) || page < 0) return '쪽수를 숫자로 입력하세요';
  if (pages && page > pages) return `전체 ${pages}쪽보다 커요`;
  return null;
}

/** 저장 전 확인. 문제가 없으면 null */
export function bookError(b: Book, today: string): string | null {
  if (!b.title.trim()) return '제목을 입력하세요';
  if (b.pages !== null && (!Number.isInteger(b.pages) || b.pages < 1)) return '전체 쪽수를 확인하세요';
  if (b.status === 'reading') return pageError(b.currentPage, b.pages);
  if (b.finishedAt && b.finishedAt > today) return '완독일이 오늘보다 뒤예요';
  if (b.finishedAt && b.startedAt && b.finishedAt < b.startedAt) return '완독일이 시작일보다 빨라요';
  return null;
}

/** 빈칸을 정리하고, 상태와 안 맞는 값을 지운다 */
export function tidy(b: Book): Book {
  const clean = (s: string | null) => s?.trim() || null;
  const done = b.status === 'done';
  return {
    ...b,
    title: b.title.trim(),
    author: clean(b.author),
    translator: clean(b.translator),
    review: clean(b.review),
    startedAt: b.startedAt || null,
    finishedAt: done ? b.finishedAt || null : null,
    currentPage: done ? (b.pages ?? b.currentPage) : b.currentPage,
  };
}

/** 예스24 저자 표기를 나눈다: '앤디 위어 저/강동혁 역' → 저자 '앤디 위어', 옮긴이 '강동혁' */
export function splitAuthors(text: string): { author: string; translator: string } {
  const authors: string[] = [];
  const translators: string[] = [];
  for (const part of text.split('/')) {
    const [, names = '', role] = part.trim().match(/^(.*?)(?:\s+(공저|원저|저|공역|역|글그림|글|그림|편저|공편|편|엮음|옮김|지음|감수|해설|사진))?$/) ?? [];
    const list = names.split(',').map((n) => n.trim()).filter(Boolean);
    (role && /역|옮김/.test(role) ? translators : authors).push(...list);
  }
  return { author: authors.join(', '), translator: translators.join(', ') };
}

/** 지은이 표시: '김초엽, 천선란', '앤디 위어 · 강동혁 옮김' */
export const byline = (b: { author: string | null; translator: string | null }) =>
  [b.author, b.translator && `${b.translator} 옮김`].filter(Boolean).join(' · ');
