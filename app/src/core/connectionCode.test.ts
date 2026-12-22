import { describe, expect, it } from 'vitest';
import { decodeConnection, encodeConnection } from './connectionCode';

describe('연결 코드', () => {
  const conn = { url: 'https://script.google.com/macros/s/AKfy-x_y/exec', token: 'abc123' };

  it('인코딩한 코드는 URL에 그대로 넣을 수 있고 되돌리면 같다', () => {
    const code = encodeConnection(conn);
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeConnection(code)).toEqual(conn);
  });

  it('깨졌거나 https가 아니거나 토큰이 없으면 null', () => {
    expect(decodeConnection('%%%')).toBeNull();
    expect(decodeConnection(encodeConnection({ url: 'http://x', token: 't' }))).toBeNull();
    expect(decodeConnection(encodeConnection({ url: 'https://x', token: '' }))).toBeNull();
  });
});
