// 비행선: 그해에 완독한 권수로 단계를, 쪽수 합으로 비행 거리(1쪽 = 1km)를 정한다. 저장하지 않고 완독일로 계산한다
import type { Book } from './types';

export const STAGES = [
  { min: 0, name: '종이 한 장' },
  { min: 1, name: '종이비행기' },
  { min: 3, name: '열기구' },
  { min: 6, name: '프로펠러기' },
  { min: 10, name: '로켓' },
  { min: 15, name: '우주왕복선' },
  { min: 22, name: '탐사선' },
  { min: 30, name: '은하 여객선' },
] as const;

export interface Voyage {
  year: string;
  count: number;
  km: number;
  stage: number;
  name: string;
  /** 연료: 이번 단계에서 채운 칸 / 다음 단계까지의 칸. 최고 단계면 둘 다 0 */
  filled: number;
  total: number;
  /** 다음 기체까지 남은 권수. 최고 단계면 null */
  remaining: number | null;
}

export const stageOf = (count: number) => STAGES.reduce((stage, s, i) => (count >= s.min ? i : stage), 0);

/** 완독한 해. 읽는 중이거나 완독일을 모르면 null */
export const yearOf = (b: Book) => (b.status === 'done' && b.finishedAt ? b.finishedAt.slice(0, 4) : null);

export function voyageOf(books: Book[], year: string): Voyage {
  const done = books.filter((b) => yearOf(b) === year);
  const count = done.length;
  const stage = stageOf(count);
  const { min, name } = STAGES[stage]!;
  const next = STAGES[stage + 1];
  return {
    year, count, stage, name,
    km: done.reduce((sum, b) => sum + (b.pages ?? 0), 0),
    filled: next ? count - min : 0,
    total: next ? next.min - min : 0,
    remaining: next ? next.min - count : null,
  };
}
