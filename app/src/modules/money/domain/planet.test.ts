import { describe, expect, it } from 'vitest';
import { accounts, categories, tx } from './fixtures';
import { budgetPace } from './budget';
import { skyOf } from '../../../core/pixel/scene';
import { planetState, stageOf, surfaceOf } from './planet';

const opening = (amount: number, date = '2027-01-01') => tx({ type: 'opening', amount, accountId: 'bankA', date, categoryId: null });

describe('행성', () => {
  it('순자산 단계 경계', () => {
    expect(stageOf(-1)).toBe(0);
    expect(stageOf(0)).toBe(1);
    expect(stageOf(59_999_999)).toBe(2);
    expect(stageOf(60_000_000)).toBe(3);
    expect(stageOf(800_000_000)).toBe(8);
  });

  it('고리 = 다음 단계까지 진행, 남은 금액', () => {
    const s = planetState(accounts, categories, [opening(90_000_000)], '2027-01-20');
    expect(s.stage).toBe(3);
    expect(s.progress).toBeCloseTo(0.75);
    expect(s.remaining).toBe(10_000_000);
  });

  it('오를 때는 바로, 내릴 때는 월말 기준', () => {
    const txs = [opening(110_000_000, '2026-12-01'), tx({ type: 'expense', amount: 20_000_000, accountId: 'bankA', date: '2027-01-10' })];
    expect(planetState(accounts, categories, txs, '2027-01-20').stage).toBe(4); // 12월 말 1.1억 → 1월엔 유지
    expect(planetState(accounts, categories, txs, '2027-02-01').stage).toBe(3); // 1월 말 0.9억 → 2월부터 내려감
  });

  it('돈이 들어온 날·단계가 오른 날은 유성우', () => {
    const base = [opening(1_000_000, '2026-12-01')];
    expect(planetState(accounts, categories, base, '2027-01-20').shower).toBe(false);
    const paid = [...base, tx({ type: 'income', amount: 3_000_000, accountId: 'bankA', date: '2027-01-20', categoryId: 'salary' })];
    expect(planetState(accounts, categories, paid, '2027-01-20').shower).toBe(true);
    expect(planetState(accounts, categories, paid, '2027-01-21').shower).toBe(false);
  });

  it('총예산 대비 속도: 예산 없으면 평소, 넘으면 빨강', () => {
    expect(budgetPace([], categories, null, '2027-01-10')).toBeNull();
    const spend = (amount: number) => [tx({ type: 'expense', amount, accountId: 'bankA', date: '2027-01-05', categoryId: 'food' })];
    // 1/10 = 31일 중 10일 → 기준선 100,000원
    expect(budgetPace(spend(50_000), categories, 310_000, '2027-01-10')).toBeCloseTo(0.5);
    expect(surfaceOf(budgetPace(spend(120_000), categories, 310_000, '2027-01-10'))).toBe('warm');
    expect(surfaceOf(budgetPace(spend(400_000), categories, 310_000, '2027-01-10'))).toBe('hot');
    expect(surfaceOf(null)).toBe('normal');
  });

  it('시간대별 하늘', () => {
    expect([5, 6, 11, 17, 20].map(skyOf)).toEqual(['night', 'morning', 'day', 'evening', 'night']);
  });
});
