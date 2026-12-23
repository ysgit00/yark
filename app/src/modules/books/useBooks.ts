// 화면에서 쓰는 책 데이터. 계산은 domain/에 있고 여기서는 store와 연결만 한다.
import { computed } from 'vue';
import { remove, rows, save, uuid } from '../../core/store';
import { today } from '../../core/today';
import { tidy } from './domain/edit';
import { shelvesOf } from './domain/shelf';
import type { Book } from './domain/types';
import { voyageOf } from './domain/voyage';

export const books = computed(() => rows<Book>('books'));
export const bookById = (id: string | undefined) => books.value.find((b) => b.id === id);
export const thisYear = computed(() => today.value.slice(0, 4));
export const shelves = computed(() => shelvesOf(books.value, thisYear.value));
export const voyage = computed(() => voyageOf(books.value, thisYear.value));
/** 읽는 중인 책이 있으면 비행선에 불이 켜지고, 완독한 날에는 유성우 */
export const isReading = computed(() => shelves.value.reading.length > 0);
export const finishedToday = computed(() => books.value.some((b) => b.status === 'done' && b.finishedAt === today.value));

export const emptyBook = (): Book => ({
  id: uuid(), title: '', author: null, translator: null, pages: null, status: 'reading', startedAt: today.value, finishedAt: null, currentPage: 0,
  rating: null, review: null, color: null, itemId: null, createdAt: new Date().toISOString(),
});
export const saveBook = (b: Book) => save('books', [tidy(b)]);
export const removeBook = (id: string) => remove('books', [id]);

export const formatNumber = (n: number) => n.toLocaleString('ko-KR');
/** '2027-01-05' → '2027. 1. 5.' */
export const formatDay = (date: string) => date.split('-').map((p) => `${Number(p)}.`).join(' ');
