// Apps Script 저장 API 호출. 주소와 토큰은 첫 연결 때 받아 localStorage에 둔다.

import { ref } from 'vue';
import { encodeConnection, type Connection } from './connectionCode';
import type { Row } from './schema';

const KEY = 'yark:connection';

export type { Connection };

const read = (): Connection | null => JSON.parse(localStorage.getItem(KEY) ?? 'null');
/** 화면이 연결 여부를 따라 바뀌도록 반응형으로 둔다 (localStorage는 반응형이 아님) */
export const connection = ref<Connection | null>(read());
export const getConnection = () => connection.value;
export const setConnection = (c: Connection) => {
  localStorage.setItem(KEY, JSON.stringify(c));
  connection.value = c;
};

/** 권한 승인 전의 웹앱은 JSON 대신 구글 HTML 페이지를 돌려준다 */
export const NOT_AUTHORIZED = 'not authorized';

async function post<T>(url: string, body: Record<string, unknown>): Promise<T> {
  // text/plain이어야 CORS preflight 없이 Apps Script로 보낼 수 있다
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(NOT_AUTHORIZED);
  }
  if (!json.ok) throw new Error(json.error);
  return json as T;
}

/** 연결된 서버에 요청. 모듈이 자기 기능(op)을 부를 때도 쓴다 */
export async function call<T>(body: Record<string, unknown>): Promise<T> {
  const conn = getConnection();
  if (!conn) throw new Error('연결 정보가 없습니다');
  return post<T>(conn.url, { token: conn.token, ...body });
}

/** 첫 연결: 서버를 설치하고 토큰을 받는다. 이미 설치된 서버면 'already initialized' */
export const initServer = (url: string) => post<{ token: string }>(url, { op: 'init' }).then((r) => r.token);

// 연결 링크: #/setup?c=<코드>. 해시 뒤라 서버·호스팅 로그에 남지 않는다
/** 이 앱 주소 + 연결 코드 */
export const connectionLink = (c: Connection) => `${location.origin}${location.pathname}#/setup?c=${encodeConnection(c)}`;

export const api = {
  load: () => call<{ tables: Record<string, Row[]> }>({ op: 'load' }).then((r) => r.tables),
  save: (table: string, rows: Row[]) => call({ op: 'save', table, rows }),
  remove: (table: string, ids: string[]) => call({ op: 'remove', table, ids }),
  refreshPrices: () => call<{ updated: number; errors: string[] }>({ op: 'refreshPrices' }),
};
