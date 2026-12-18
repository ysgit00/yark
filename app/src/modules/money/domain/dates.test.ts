import { describe, expect, it } from 'vitest';
import { addDays, addMonths, dayOf, lastDay, todayKST } from './dates';

describe('dates', () => {
  it('addMonths는 연도를 넘긴다', () => {
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-03', -14)).toBe('2026-01');
  });

  it('dayOf는 말일보다 큰 날을 말일로 맞춘다', () => {
    expect(lastDay('2027-02')).toBe(28);
    expect(lastDay('2028-02')).toBe(29);
    expect(dayOf('2027-02', 31)).toBe('2027-02-28');
    expect(dayOf('2027-01', 'end')).toBe('2027-01-31');
    expect(dayOf('2027-01', 5)).toBe('2027-01-05');
  });

  it('addDays', () => {
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('todayKST는 한국 시간 기준', () => {
    expect(todayKST(new Date('2026-12-31T15:30:00Z'))).toBe('2027-01-01');
    expect(todayKST(new Date('2026-12-31T14:30:00Z'))).toBe('2026-12-31');
  });
});
