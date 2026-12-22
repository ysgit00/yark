// 연결 정보(웹앱 주소 + 토큰) ↔ 링크에 넣을 짧은 코드 (base64url)

export interface Connection {
  url: string;
  token: string;
}

export function encodeConnection(c: Connection): string {
  return btoa(JSON.stringify({ u: c.url, t: c.token })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeConnection(code: string): Connection | null {
  try {
    const { u, t } = JSON.parse(atob(code.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof u === 'string' && u.startsWith('https://') && typeof t === 'string' && t ? { url: u, token: t } : null;
  } catch {
    return null;
  }
}
