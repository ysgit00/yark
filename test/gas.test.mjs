// gas/Code.js를 Node에서 가짜 Apps Script 서비스로 실행해 검증한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const CODE = readFileSync(new URL('../gas/Code.js', import.meta.url), 'utf8');
const TOKEN = 'secret';

class FakeSheet {
  constructor(name) {
    this.name = name;
    this.data = []; // 행 배열
    this.colFormats = {}; // 열 번호(1부터) → 형식
  }
  getName() { return this.name; }
  getLastRow() { return this.data.length; }
  getLastColumn() { return this.data.reduce((m, r) => Math.max(m, r.length), 0); }
  getMaxRows() { return 1000; }
  setFrozenRows() {}
  getDataRange() { return this.getRange(1, 1, Math.max(1, this.getLastRow()), Math.max(1, this.getLastColumn())); }
  getRange(row, col, nRows = 1, nCols = 1) { return new FakeRange(this, row, col, nRows, nCols); }
  deleteRow(row) { this.data.splice(row - 1, 1); }
}

class FakeRange {
  constructor(sheet, row, col, nRows, nCols) { Object.assign(this, { sheet, row, col, nRows, nCols }); }
  getValues() {
    return Array.from({ length: this.nRows }, (_, i) =>
      Array.from({ length: this.nCols }, (_, j) => this.sheet.data[this.row - 1 + i]?.[this.col - 1 + j] ?? ''),
    );
  }
  setValues(values) {
    values.forEach((r, i) =>
      r.forEach((v, j) => {
        const c = this.col + j;
        const rowArr = (this.sheet.data[this.row - 1 + i] ??= []);
        while (rowArr.length < c - 1) rowArr.push('');
        rowArr[c - 1] = this.sheet.colFormats[c] === '@' ? v : coerce(v);
      }),
    );
    for (let i = 0; i < this.sheet.data.length; i++) this.sheet.data[i] ??= [];
  }
  setValue(v) { this.setValues([[v]]); }
  getNumberFormats() {
    return [Array.from({ length: this.nCols }, (_, j) => this.sheet.colFormats[this.col + j] ?? 'General')];
  }
  setNumberFormat(f) { for (let j = 0; j < this.nCols; j++) this.sheet.colFormats[this.col + j] = f; }
}

// 실제 시트처럼 텍스트 형식이 아닌 칸의 날짜·월 문자열을 날짜로 바꾼다
function coerce(v) {
  if (typeof v === 'string' && /^\d{4}-\d{2}(-\d{2})?$/.test(v)) return new Date(v.length === 7 ? v + '-01' : v);
  return v;
}

function makeEnv({ props: initialProps = { API_TOKEN: TOKEN, SPREADSHEET_ID: 'ss1' }, failTrigger = false } = {}) {
  const sheets = [];
  const ss = {
    getSheets: () => sheets,
    getSheetByName: (n) => sheets.find((s) => s.name === n) ?? null,
    insertSheet: (n) => { const s = new FakeSheet(n); sheets.push(s); return s; },
    getSpreadsheetTimeZone: () => 'Asia/Seoul',
  };
  const props = { ...initialProps };
  const triggers = [];
  let uuid = 0;
  const builder = (handler) => {
    const b = { timeBased: () => b, onWeekDay: () => b, atHour: () => b, everyDays: () => b };
    b.create = () => {
      if (failTrigger) throw new Error('trigger failed');
      triggers.push({ getHandlerFunction: () => handler });
    };
    return b;
  };
  const ctx = {
    SpreadsheetApp: {
      openById: () => ss,
      create: () => ({ setSpreadsheetTimeZone() {}, getId: () => 'new-ss' }),
    },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => (props[k] = v) }),
    },
    ScriptApp: {
      WeekDay: { SUNDAY: 'SUNDAY' },
      getProjectTriggers: () => [...triggers],
      deleteTrigger: (t) => triggers.splice(triggers.indexOf(t), 1),
      newTrigger: builder,
    },
    Logger: { log() {} },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: { formatDate: (d) => d.toISOString().slice(0, 10), getUuid: () => `u-u-${++uuid}` },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (s) => ({ setMimeType: () => JSON.parse(s) }),
    },
  };
  vm.createContext(ctx);
  vm.runInContext(CODE, ctx);
  const call = (body) => ctx.doPost({ postData: { contents: JSON.stringify({ token: TOKEN, ...body }) } });
  const raw = (body) => ctx.doPost({ postData: { contents: JSON.stringify(body) } });
  return { call, raw, ss, ctx, props, triggers };
}

test('토큰이 틀리면 거부', () => {
  const { ctx } = makeEnv();
  const res = ctx.doPost({ postData: { contents: JSON.stringify({ token: 'wrong', op: 'load' }) } });
  assert.deepEqual(res, { ok: false, error: 'unauthorized' });
});

test('save는 시트와 칸을 만들고 load는 그대로 돌려준다', () => {
  const { call } = makeEnv();
  const row = { id: 'a1', date: '2027-01-05', billingMonth: '2027-01', amount: 12000, memo: null, archived: false };
  assert.deepEqual(call({ op: 'save', table: 'transactions', rows: [row] }), { ok: true, saved: 1 });
  const { tables } = call({ op: 'load' });
  assert.deepEqual(tables.transactions, [row]);
});

test('upsert: 행에 없는 칸은 기존 값을 유지하고, 새 칸은 추가된다', () => {
  const { call } = makeEnv();
  call({ op: 'save', table: 'accounts', rows: [{ id: 'w', name: 'A은행', sortOrder: 1 }] });
  call({ op: 'save', table: 'accounts', rows: [{ id: 'w', aliases: 'A' }, { id: 's', name: 'B은행' }] });
  const { tables } = call({ op: 'load' });
  assert.deepEqual(tables.accounts, [
    { id: 'w', name: 'A은행', sortOrder: 1, aliases: 'A' },
    { id: 's', name: 'B은행', sortOrder: null, aliases: null },
  ]);
});

test('같은 요청에 같은 id가 여러 번 오면 합쳐서 한 행만 만든다', () => {
  const { call } = makeEnv();
  call({ op: 'save', table: 'categories', rows: [{ id: 'c', name: '식비' }, { id: 'c', icon: '🍚' }] });
  assert.deepEqual(call({ op: 'load' }).tables.categories, [{ id: 'c', name: '식비', icon: '🍚' }]);
});

test('remove', () => {
  const { call } = makeEnv();
  call({ op: 'save', table: 'transactions', rows: [{ id: '1' }, { id: '2' }, { id: '3' }] });
  assert.deepEqual(call({ op: 'remove', table: 'transactions', ids: ['1', '3', 'x'] }), { ok: true, removed: 2 });
  assert.deepEqual(call({ op: 'load' }).tables.transactions, [{ id: '2' }]);
});

test('잘못된 테이블·칸 이름, id 없는 행은 거부', () => {
  const { call } = makeEnv();
  assert.equal(call({ op: 'save', table: 'Sheet1', rows: [{ id: '1' }] }).ok, false);
  assert.equal(call({ op: 'save', table: 't', rows: [{ id: '1', 'bad key': 1 }] }).ok, false);
  assert.equal(call({ op: 'save', table: 't', rows: [{ name: 'x' }] }).ok, false);
  assert.equal(call({ op: 'nope' }).ok, false);
});

test('=로 시작하는 문자열은 수식이 아닌 텍스트로 저장', () => {
  const { call, ss } = makeEnv();
  call({ op: 'save', table: 't', rows: [{ id: '1', memo: '=IMPORTDATA("x")' }] });
  assert.equal(ss.getSheetByName('t').data[1][1], '\'=IMPORTDATA("x")');
});

test('시트에서 직접 입력해 날짜가 된 값은 문자열로 읽는다', () => {
  const { call, ss, ctx } = makeEnv();
  const sheet = ss.insertSheet('manual');
  // Apps Script와 같은 realm의 Date여야 instanceof가 통과한다
  sheet.data = [['id', 'date'], ['m1', vm.runInContext('new Date("2027-01-03")', ctx)]];
  assert.deepEqual(call({ op: 'load' }).tables.manual, [{ id: 'm1', date: '2027-01-03' }]);
});

test('init: 처음이면 설치하고 토큰을 돌려준다, 그 토큰으로 바로 쓸 수 있다', () => {
  const { raw, props, triggers } = makeEnv({ props: {} });
  const res = raw({ op: 'init' });
  assert.equal(res.ok, true);
  assert.equal(res.token, 'uu1uu2');
  assert.equal(props.API_TOKEN, res.token);
  assert.equal(props.SPREADSHEET_ID, 'new-ss');
  assert.deepEqual(triggers.map((t) => t.getHandlerFunction()).sort(), ['dailyPrices', 'weeklyBackup']);
  assert.deepEqual(raw({ token: res.token, op: 'load' }), { ok: true, tables: {} });
});

test('init: 토큰이 이미 있으면 거절하고 아무것도 바꾸지 않는다', () => {
  const { raw, props } = makeEnv();
  assert.deepEqual(raw({ op: 'init' }), { ok: false, error: 'already initialized' });
  assert.deepEqual(raw({ token: 'anything', op: 'init' }), { ok: false, error: 'already initialized' });
  assert.equal(props.API_TOKEN, TOKEN);
});

test('init: 중간에 실패하면 토큰을 만들지 않아 다시 부를 수 있다', () => {
  const env = makeEnv({ props: {}, failTrigger: true });
  assert.equal(env.raw({ op: 'init' }).ok, false);
  assert.equal(env.props.API_TOKEN, undefined);
  assert.equal(env.props.SPREADSHEET_ID, 'new-ss'); // 시트는 남아 다음 시도에서 그대로 쓴다
});

test('토큰이 없는 서버는 init 말고는 모두 거부', () => {
  const { raw } = makeEnv({ props: {} });
  assert.deepEqual(raw({ token: '', op: 'load' }), { ok: false, error: 'unauthorized' });
  assert.deepEqual(raw({ op: 'load' }), { ok: false, error: 'unauthorized' });
});

test('setup()을 다시 실행해도 시트·토큰은 유지되고 트리거는 하나씩', () => {
  const { ctx, props, triggers } = makeEnv();
  ctx.setup();
  ctx.setup();
  assert.equal(props.API_TOKEN, TOKEN);
  assert.equal(props.SPREADSHEET_ID, 'ss1');
  assert.equal(triggers.length, 2);
});
