// Apps Script 저장 API 호출. 주소와 토큰은 첫 실행 때 입력받아 localStorage에 둔다.

import { ref } from 'vue';
import type { Row } from './schema';

const KEY = 'yark:connection';

export interface Connection {
  url: string;
  token: string;
}

const read = (): Connection | null => JSON.parse(localStorage.getItem(KEY) ?? 'null');
/** 화면이 연결 여부를 따라 바뀌도록 반응형으로 둔다 (localStorage는 반응형이 아님) */
export const connection = ref<Connection | null>(read());
export const getConnection = () => connection.value;
export const setConnection = (c: Connection) => {
  localStorage.setItem(KEY, JSON.stringify(c));
  connection.value = c;
};

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const conn = getConnection();
  if (!conn) throw new Error('연결 정보가 없습니다');
  // text/plain이어야 CORS preflight 없이 Apps Script로 보낼 수 있다
  const res = await fetch(conn.url, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ token: conn.token, ...body }),
  });
  const json = await res.json();
  if (!json.ok) throw new Error(json.error);
  return json as T;
}

export const api = {
  load: () => call<{ tables: Record<string, Row[]> }>({ op: 'load' }).then((r) => r.tables),
  save: (table: string, rows: Row[]) => call({ op: 'save', table, rows }),
  remove: (table: string, ids: string[]) => call({ op: 'remove', table, ids }),
  refreshPrices: () => call<{ updated: number; errors: string[] }>({ op: 'refreshPrices' }),
};
