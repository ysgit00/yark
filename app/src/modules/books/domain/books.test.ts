import { describe, expect, it } from 'vitest';
import { bookError, byline, pageError, splitAuthors, tidy } from './edit';
import { ALL, dateRange, listOf, periodsOf, shelvesOf, spineOf, spineWidth, SPINES, UNDATED } from './shelf';
import type { Book } from './types';
import { stageOf, voyageOf } from './voyage';

let n = 0;
const book = (o: Partial<Book> = {}): Book => ({
  id: `b${n++}`, title: '책', author: null, translator: null, pages: 200, status: 'done', startedAt: null, finishedAt: null, currentPage: 0,
  rating: null, review: null, color: null, itemId: null, createdAt: '', ...o,
});
const done = (finishedAt: string | null, o: Partial<Book> = {}) => book({ finishedAt, ...o });

describe('비행선', () => {
  it('권수에 맞는 단계', () => {
    expect([0, 1, 2, 3, 6, 10, 15, 22, 29, 30, 99].map(stageOf)).toEqual([0, 1, 1, 2, 3, 4, 5, 6, 6, 7, 7]);
  });

  it('완독일이 있는 해에만 센다: 읽는 중·완독일 모름·다른 해는 빼고, 쪽수를 모르는 책은 권수만', () => {
    const books = [
      done('2027-01-02', { startedAt: '2026-12-20', pages: 300 }), done('2027-12-31', { pages: 700 }), done('2027-05-01', { pages: null }), done('2027-06-01', { pages: 240 }),
      done('2026-12-31'), done(null), book({ status: 'reading', currentPage: 100 }),
    ];
    expect(voyageOf(books, '2027')).toEqual({ year: '2027', count: 4, km: 1240, stage: 2, name: '열기구', filled: 1, total: 3, remaining: 2 });
    expect(voyageOf(books, '2026').count).toBe(1);
  });

  it('새해는 종이 한 장부터, 최고 단계는 다음이 없다', () => {
    expect(voyageOf([], '2028')).toMatchObject({ count: 0, km: 0, stage: 0, filled: 0, total: 1, remaining: 1 });
    expect(voyageOf(Array.from({ length: 31 }, () => done('2027-03-01')), '2027')).toMatchObject({ stage: 7, total: 0, remaining: null });
  });
});

describe('책장', () => {
  it('최근 해가 위, 한 해 안에서는 먼저 끝낸 책이 앞. 올해는 비어 있어도 있다', () => {
    const [a, b, c, d] = [done('2026-05-02'), done('2026-01-01'), done('2025-03-03'), done(null)];
    const s = shelvesOf([a!, b!, c!, d!], '2027');
    expect(s.years.map((y) => [y.year, y.books.map((x) => x.id)])).toEqual([['2027', []], ['2026', [b!.id, a!.id]], ['2025', [c!.id]]]);
    expect(s.undated).toEqual([d]);
  });

  it('기간은 최근 해부터, 전체는 목록에서만, 완독일 모름은 그런 책이 있을 때만', () => {
    const s = shelvesOf([done('2025-03-03')], '2027');
    expect(periodsOf(s, false)).toEqual(['2027', '2025']);
    expect(periodsOf(shelvesOf([done(null)], '2027'), true)).toEqual([ALL, '2027', UNDATED]);
  });

  it('목록은 최근에 완독한 책이 위', () => {
    const [a, b, c, d] = [done('2026-05-02'), done('2026-01-01'), done('2025-03-03'), done(null)];
    const s = shelvesOf([a!, b!, c!, d!], '2027');
    expect(listOf(s, ALL)).toEqual([{ period: '2026', books: [a, b] }, { period: '2025', books: [c] }, { period: UNDATED, books: [d] }]);
    expect(listOf(s, '2025')).toEqual([{ period: '2025', books: [c] }]);
    expect(listOf(s, '2027')).toEqual([]);
  });

  it('읽은 기간', () => {
    const range = (startedAt: string | null, finishedAt: string | null) => dateRange({ startedAt, finishedAt });
    expect(range('2026-11-23', '2026-12-07')).toBe('11.23 ~ 12.7');
    expect(range('2025-12-11', '2026-02-23')).toBe('25.12.11 ~ 2.23');
    expect(range('2026-06-08', '2026-06-08')).toBe('6.8');
    expect(range(null, '2026-06-08')).toBe('6.8');
    expect(range('2026-06-08', null)).toBe('26.6.8 ~');
    expect(range(null, null)).toBe('');
  });

  it('읽는 중인 책은 최근에 시작한 것부터', () => {
    const old = book({ status: 'reading', startedAt: '2027-01-01' }), recent = book({ status: 'reading', startedAt: '2027-02-01' });
    expect(shelvesOf([old, recent], '2027').reading).toEqual([recent, old]);
  });

  it('책등 너비는 쪽수를 따르되 너무 얇거나 두껍지 않게', () => {
    expect([null, 50, 280, 5000].map(spineWidth)).toEqual([22, 16, 20, 48]);
  });

  it('책등 색: 고른 색이 먼저, 없으면 책마다 늘 같은 색', () => {
    expect(spineOf({ id: 'x', color: 'mint' })).toBe(SPINES.mint);
    expect(spineOf({ id: 'x', color: null })).toBe(spineOf({ id: 'x', color: '없는 색' }));
  });
});

describe('기록 고치기', () => {
  it('읽은 쪽수 확인', () => {
    expect(pageError(120, 216)).toBeNull();
    expect(pageError(999, null)).toBeNull();
    for (const [page, pages] of [[217, 216], [-1, 216], [1.5, 216], [NaN, 216]] as const) expect(pageError(page, pages)).toBeTruthy();
  });

  it('예스24 저자 표기를 저자와 옮긴이로 나눈다', () => {
    expect(splitAuthors('앤디 위어 저/강동혁 역')).toEqual({ author: '앤디 위어', translator: '강동혁' });
    expect(splitAuthors('김초엽,천선란 공저')).toEqual({ author: '김초엽, 천선란', translator: '' });
    expect(splitAuthors('앤디 위어  저/강동혁,남명성 역')).toEqual({ author: '앤디 위어', translator: '강동혁, 남명성' });
    expect(splitAuthors('루리 글그림')).toEqual({ author: '루리', translator: '' });
    expect(splitAuthors('이저/김역')).toEqual({ author: '이저, 김역', translator: '' }); // 이름의 끝 글자는 그대로
    expect(splitAuthors('')).toEqual({ author: '', translator: '' });
  });

  it('지은이 표시: 쉼표는 공동 집필에만, 옮긴이에는 옮김', () => {
    expect(byline({ author: '김초엽, 천선란', translator: null })).toBe('김초엽, 천선란');
    expect(byline({ author: '앤디 위어', translator: '강동혁' })).toBe('앤디 위어 · 강동혁 옮김');
    expect(byline({ author: null, translator: null })).toBe('');
  });

  it('저장 전 확인', () => {
    const today = '2027-03-01';
    expect(bookError(done('2027-03-01', { startedAt: '2027-02-01' }), today)).toBeNull();
    expect(bookError(done(null), today)).toBeNull();
    expect(bookError(done(null, { title: ' ' }), today)).toBeTruthy();
    expect(bookError(done('2027-03-02'), today)).toBeTruthy();
    expect(bookError(done('2027-01-01', { startedAt: '2027-02-01' }), today)).toBeTruthy();
    expect(bookError(done(null, { pages: 0 }), today)).toBeTruthy();
  });

  it('다 읽은 책은 끝까지 읽은 것으로, 읽는 중으로 되돌리면 완독일을 지운다', () => {
    expect(tidy(done('2027-01-01', { currentPage: 30, author: ' ', review: ' 좋았다 ' }))).toMatchObject({ currentPage: 200, author: null, review: '좋았다' });
    expect(tidy(book({ status: 'reading', finishedAt: '2027-01-01', currentPage: 30 }))).toMatchObject({ finishedAt: null, currentPage: 30 });
  });
});
