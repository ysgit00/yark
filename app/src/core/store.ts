// 메모리 상태 + localStorage 캐시. 쓰기는 화면에 먼저 반영하고 바로 전송, 실패한 것만 모아 재시도.
// 행 객체는 markRaw: 수천 행의 칸마다 변화를 추적하면 계산이 몇 배 느려진다.
// 그래서 행을 직접 고치면 화면이 바뀌지 않는다. 바꿀 때는 언제나 save()로 새 객체를 넣는다.

import { markRaw, reactive } from 'vue';
import { api } from './api';
import { normalize, serialize, type Row } from './schema';

const CACHE_KEY = 'yark:tables';
const PENDING_KEY = 'yark:pending';

type PendingOp = { op: 'save'; table: string; rows: Row[] } | { op: 'remove'; table: string; ids: string[] };

const rawRows = (tables: Record<string, Row[]>) =>
  Object.fromEntries(Object.entries(tables).map(([name, list]) => [name, list.map(markRaw)]));

export const store = reactive({
  tables: rawRows(JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}')),
  pending: JSON.parse(localStorage.getItem(PENDING_KEY) ?? '[]') as PendingOp[],
  loading: false,
  error: null as string | null,
  /** 이번 실행에서 서버를 한 번이라도 읽었나 (캐시만 있는 상태와 구분: 첫 실행 마법사 판단용) */
  loaded: false,
});

const persist = () => {
  localStorage.setItem(CACHE_KEY, JSON.stringify(store.tables));
  localStorage.setItem(PENDING_KEY, JSON.stringify(store.pending));
};

export const rows = <T = Row>(table: string): T[] => (store.tables[table] ?? []) as T[];

export function uuid(): string {
  if (crypto.randomUUID) return crypto.randomUUID();
  // http(같은 와이파이의 개발 서버)에서는 randomUUID가 없다
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export async function load() {
  store.loading = true;
  store.error = null;
  try {
    await retryPending().catch(() => {}); // 실패해도 읽기는 계속
    const tables = await api.load();
    store.tables = rawRows(
      Object.fromEntries(Object.entries(tables).map(([name, list]) => [name, list.map((r) => normalize(name, r))])),
    );
    // 아직 못 보낸 변경은 서버 데이터 위에 다시 얹는다
    for (const op of store.pending) applyLocal(op);
    persist();
    store.loaded = true;
  } catch (e) {
    store.error = (e as Error).message;
  } finally {
    store.loading = false;
  }
}

function applyLocal(op: PendingOp) {
  const list = (store.tables[op.table] ??= []);
  if (op.op === 'remove') {
    store.tables[op.table] = list.filter((r) => !op.ids.includes(r.id));
    return;
  }
  for (const row of op.rows) {
    const i = list.findIndex((r) => r.id === row.id);
    if (i >= 0) list[i] = markRaw({ ...list[i], ...row });
    else list.push(markRaw({ ...row }));
  }
}

async function send(op: PendingOp) {
  if (op.op === 'save') await api.save(op.table, op.rows.map((r) => serialize(op.table, r)));
  else await api.remove(op.table, op.ids);
}

async function run(op: PendingOp) {
  applyLocal(op);
  persist();
  try {
    await send(op);
  } catch (e) {
    store.pending.push(op);
    store.error = (e as Error).message;
    persist();
  }
}

export const save = (table: string, list: Row[]) => run({ op: 'save', table, rows: list.map((r) => normalize(table, r)) });
export const remove = (table: string, ids: string[]) => run({ op: 'remove', table, ids });

export async function retryPending() {
  while (store.pending.length) {
    await send(store.pending[0]!); // 실패하면 예외로 중단, 남은 것은 다음 기회에
    store.pending.shift();
    persist();
  }
  store.error = null;
}
