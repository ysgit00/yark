// 'YYYY-MM-DD' / 'YYYY-MM' 문자열 날짜 도우미. Date 객체를 쓰지 않아 시간대 문제가 없다.
// 같은 형식의 문자열끼리는 사전순 비교가 곧 날짜 비교다.

import type { DayOfMonth } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

export const monthOf = (date: string) => date.slice(0, 7);

export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

export function lastDay(month: string): number {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** 그 달의 day일. 'end'이거나 말일보다 크면 말일 (31일 결제 → 2월은 28/29일) */
export function dayOf(month: string, day: DayOfMonth): string {
  const last = lastDay(month);
  return `${month}-${pad(day === 'end' ? last : Math.min(day, last))}`;
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Asia/Seoul 기준 오늘 */
export function todayKST(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(now);
}
