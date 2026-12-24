import { expect, it } from 'vitest';
import { isLocked, md5, unlock } from './secureMail';

// 지어낸 본문을 비밀번호 990101로 잠근 것
const FILE = "<html><script>USSM_M_DATA='gihzRU1HKm+8NF/jRS/qSFYmocaalzAZ9fvWZ8oBt3U/nrmEJ6/4Py1JMozJU9Ewqa0BLw2V1va1ztBisck4vN8jnRJgnq19FW+czI4/Zpc=';</script></html>";

it('MD5가 표준과 같다 (블록 경계 길이 포함)', () => {
  const hex = (text: string) => [...md5(new TextEncoder().encode(text))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const cases: [number, string][] = [[0, 'd41d8cd98f00b204e9800998ecf8427e'], [1, '0cc175b9c0f1b6a831c399e269772661'], [55, 'aa373b8076c91d77fa1ed2d32a2ecab7'], [56, 'af0ed7620dbb1091a69bd330a08ca505'], [64, 'dcb5ddc17e869b18c9bcdc013e56322b'], [200, 'c234c8182a50dae5afdc03f31e52f311']];
  for (const [n, want] of cases) expect(hex('a7'.repeat(n).slice(0, n))).toBe(want);
});

it('맞는 비밀번호로만 풀린다', async () => {
  expect(isLocked(FILE)).toBe(true);
  expect(isLocked('<html><table></table></html>')).toBe(false);
  expect(await unlock(FILE, '990101')).toContain('이용내역');
  expect(await unlock(FILE, '990102')).toBeNull();
});
