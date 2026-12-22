import { describe, expect, it } from 'vitest';
import { todayKST } from './today';

describe('today', () => {
  it('todayKST는 한국 시간 기준', () => {
    expect(todayKST(new Date('2026-12-31T15:30:00Z'))).toBe('2027-01-01');
    expect(todayKST(new Date('2026-12-31T14:30:00Z'))).toBe('2026-12-31');
  });
});
