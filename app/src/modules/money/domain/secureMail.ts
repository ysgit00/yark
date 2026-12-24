// 비밀번호로 잠긴 이메일 명세서 풀기 (예티소프트 보안메일 v2: 롯데카드).
// 본문이 파일 안에 AES-128-CBC로 들어 있고, 키와 IV는 비밀번호의 MD5다. 서버 없이 기기에서 푼다.

/** 풀린 본문은 항상 이 표시로 시작한다 */
const MARK = '<!--LIC_TO UNISECURE-->';
const LOCKED = /USSM_M_DATA\s*=\s*['"]([A-Za-z0-9+/=\s]+)['"]/;

export const isLocked = (html: string) => LOCKED.test(html);

/** 풀린 HTML. 비밀번호가 틀리면 null */
export async function unlock(html: string, password: string): Promise<string | null> {
  const body = LOCKED.exec(html)?.[1];
  if (!body) return null;
  const data = Uint8Array.from(atob(body.replace(/\s/g, '')), (c) => c.charCodeAt(0));
  const hash = md5(new TextEncoder().encode(password));
  try {
    const key = await crypto.subtle.importKey('raw', hash, 'AES-CBC', false, ['decrypt']);
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await crypto.subtle.decrypt({ name: 'AES-CBC', iv: hash }, key, data));
    return text.startsWith(MARK) ? text : null;
  } catch {
    return null;
  }
}

const SHIFT = [[7, 12, 17, 22], [5, 9, 14, 20], [4, 11, 16, 23], [6, 10, 15, 21]];

/** 브라우저의 crypto.subtle에는 MD5가 없다. 이 양식을 푸는 데만 쓴다 */
export function md5(input: Uint8Array): Uint8Array<ArrayBuffer> {
  const size = (((input.length + 8) >> 6) + 1) * 64;
  const bytes = new Uint8Array(size);
  bytes.set(input);
  bytes[input.length] = 0x80;
  const view = new DataView(bytes.buffer);
  view.setUint32(size - 8, input.length * 8, true);
  const state = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476];
  for (let at = 0; at < size; at += 64) {
    let [a, b, c, d] = state as [number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const round = i >> 4;
      const f = [(b & c) | (~b & d), (d & b) | (~d & c), b ^ c ^ d, c ^ (b | ~d)][round]!;
      const g = [i, 5 * i + 1, 3 * i + 5, 7 * i][round]! % 16;
      const sum = (a + f + Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) + view.getUint32(at + g * 4, true)) | 0;
      const s = SHIFT[round]![i % 4]!;
      [a, d, c, b] = [d, c, b, (b + ((sum << s) | (sum >>> (32 - s)))) | 0];
    }
    [a, b, c, d].forEach((v, i) => (state[i] = (state[i]! + v) | 0));
  }
  const out = new Uint8Array(16);
  state.forEach((v, i) => new DataView(out.buffer).setUint32(i * 4, v, true));
  return out;
}
