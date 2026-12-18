/**
 * yark 저장 API — Apps Script 웹앱 (독립 실행형 스크립트)
 *
 * 서버는 스키마를 모른다. 시트와 칸은 save 때 자동으로 만들어진다.
 * 요청: POST {token, op, ...}  (Content-Type: text/plain)
 *   load   → {ok, tables: {테이블: [행...]}}
 *   save   → {table, rows}  id 기준 upsert. 행에 없는 칸은 기존 값을 유지
 *   remove → {table, ids}
 *
 * 처음 한 번: 편집기에서 setup() 실행 → 스프레드시트·토큰·백업 트리거 생성
 */

const TABLE_NAME = /^[a-z][a-z0-9_]*$/;
const COLUMN_NAME = /^[A-Za-z][A-Za-z0-9_]*$/;
const TIME_ZONE = 'Asia/Seoul';
const BACKUP_FOLDER = 'yark-backup';
const BACKUP_KEEP = 8;

function doPost(e) {
  let res;
  try {
    const req = JSON.parse(e && e.postData ? e.postData.contents : '{}');
    if (!isAuthorized_(req.token)) throw new Error('unauthorized');
    res = Object.assign({ ok: true }, handle_(req));
  } catch (err) {
    res = { ok: false, error: String(err && err.message ? err.message : err) };
  }
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}

function handle_(req) {
  const ss = spreadsheet_();
  switch (req.op) {
    case 'load':
      return { tables: loadAll_(ss) };
    case 'save':
      return withLock_(() => ({ saved: saveRows_(ss, tableName_(req.table), req.rows) }));
    case 'remove':
      return withLock_(() => ({ removed: removeRows_(ss, tableName_(req.table), req.ids) }));
    default:
      throw new Error('unknown op: ' + req.op);
  }
}

function isAuthorized_(token) {
  const expected = PropertiesService.getScriptProperties().getProperty('API_TOKEN');
  return Boolean(expected) && typeof token === 'string' && token === expected;
}

function spreadsheet_() {
  const id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (!id) throw new Error('setup() has not been run');
  return SpreadsheetApp.openById(id);
}

function tableName_(name) {
  if (typeof name !== 'string' || !TABLE_NAME.test(name)) throw new Error('invalid table: ' + name);
  return name;
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

// ---------- 읽기 ----------

function loadAll_(ss) {
  const tz = ss.getSpreadsheetTimeZone();
  const tables = {};
  ss.getSheets().forEach((sheet) => {
    const name = sheet.getName();
    if (TABLE_NAME.test(name)) tables[name] = readRows_(sheet, tz);
  });
  return tables;
}

function readRows_(sheet, tz) {
  const values = sheet.getDataRange().getValues();
  const headers = values[0].map(String);
  const idIdx = headers.indexOf('id');
  if (idIdx < 0) return [];
  return values
    .slice(1)
    .filter((row) => row[idIdx] !== '')
    .map((row) => {
      const obj = {};
      headers.forEach((h, c) => {
        if (h) obj[h] = fromCell_(row[c], tz);
      });
      return obj;
    });
}

function fromCell_(v, tz) {
  if (v === '') return null;
  // 시트에서 직접 입력해 날짜로 바뀐 값은 문자열로 되돌린다
  if (v instanceof Date) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  return v;
}

// ---------- 쓰기 ----------

function saveRows_(ss, table, rows) {
  if (!Array.isArray(rows)) throw new Error('rows must be an array');
  const byId = new Map();
  rows.forEach((row) => {
    if (!row || typeof row.id !== 'string' || !row.id) throw new Error('row without id');
    Object.keys(row).forEach((k) => {
      if (!COLUMN_NAME.test(k)) throw new Error('invalid column: ' + k);
    });
    byId.set(row.id, Object.assign(byId.get(row.id) || {}, row));
  });
  if (byId.size === 0) return 0;
  const merged = Array.from(byId.values());

  const sheet = ss.getSheetByName(table) || createTable_(ss, table);
  const headers = ensureColumns_(sheet, merged);
  formatTextColumns_(sheet, headers, merged);

  const values = sheet.getDataRange().getValues();
  const idIdx = headers.indexOf('id');
  const rowById = {};
  for (let i = 1; i < values.length; i++) rowById[values[i][idIdx]] = i;

  const appended = [];
  merged.forEach((row) => {
    const i = rowById[row.id];
    if (i === undefined) {
      appended.push(headers.map((h) => (h in row ? toCell_(row[h]) : '')));
    } else {
      const next = headers.map((h, c) => (h in row ? toCell_(row[h]) : values[i][c]));
      sheet.getRange(i + 1, 1, 1, headers.length).setValues([next]);
    }
  });
  if (appended.length) {
    sheet.getRange(values.length + 1, 1, appended.length, headers.length).setValues(appended);
  }
  return merged.length;
}

function createTable_(ss, table) {
  const sheet = ss.insertSheet(table);
  sheet.getRange(1, 1).setValue('id');
  sheet.setFrozenRows(1);
  return sheet;
}

function ensureColumns_(sheet, rows) {
  const lastCol = sheet.getLastColumn();
  const headers = lastCol ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String) : [];
  const missing = [];
  rows.forEach((row) =>
    Object.keys(row).forEach((k) => {
      if (headers.indexOf(k) < 0 && missing.indexOf(k) < 0) missing.push(k);
    }),
  );
  if (missing.length) {
    sheet.getRange(1, headers.length + 1, 1, missing.length).setValues([missing]);
    headers.push.apply(headers, missing);
  }
  return headers;
}

/** 문자열이 들어가는 칸은 열 전체를 텍스트 형식으로 — '2027-01' 같은 값이 날짜로 바뀌지 않게 */
function formatTextColumns_(sheet, headers, rows) {
  const formats = sheet.getRange(1, 1, 1, headers.length).getNumberFormats()[0];
  headers.forEach((h, c) => {
    if (formats[c] === '@') return;
    if (rows.some((row) => typeof row[h] === 'string')) {
      sheet.getRange(1, c + 1, sheet.getMaxRows(), 1).setNumberFormat('@');
    }
  });
}

function toCell_(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v.charAt(0) === '=' ? "'" + v : v; // 수식으로 해석되지 않게
  if (typeof v === 'number' || typeof v === 'boolean') return v;
  return JSON.stringify(v);
}

function removeRows_(ss, table, ids) {
  if (!Array.isArray(ids)) throw new Error('ids must be an array');
  const sheet = ss.getSheetByName(table);
  if (!sheet || ids.length === 0) return 0;
  const values = sheet.getDataRange().getValues();
  const idIdx = values[0].map(String).indexOf('id');
  if (idIdx < 0) return 0;
  const targets = new Set(ids);
  let removed = 0;
  for (let i = values.length - 1; i >= 1; i--) {
    if (targets.has(values[i][idIdx])) {
      sheet.deleteRow(i + 1);
      removed++;
    }
  }
  return removed;
}

// ---------- 설치 · 백업 (편집기에서 실행) ----------

/** 스프레드시트·토큰·주간 백업 트리거를 만든다. 다시 실행해도 기존 것은 유지 */
function setup() {
  const props = PropertiesService.getScriptProperties();

  let ssId = props.getProperty('SPREADSHEET_ID');
  if (!ssId) {
    const ss = SpreadsheetApp.create('yark');
    ss.setSpreadsheetTimeZone(TIME_ZONE);
    ssId = ss.getId();
    props.setProperty('SPREADSHEET_ID', ssId);
  }

  let token = props.getProperty('API_TOKEN');
  if (!token) {
    token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    props.setProperty('API_TOKEN', token);
  }

  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'weeklyBackup')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('weeklyBackup').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(4).create();

  Logger.log('Spreadsheet: https://docs.google.com/spreadsheets/d/' + ssId);
  Logger.log('API_TOKEN: ' + token);
}

function weeklyBackup() {
  const ss = spreadsheet_();
  const folders = DriveApp.getFoldersByName(BACKUP_FOLDER);
  const folder = folders.hasNext() ? folders.next() : DriveApp.createFolder(BACKUP_FOLDER);
  const stamp = Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd');
  DriveApp.getFileById(ss.getId()).makeCopy(ss.getName() + ' ' + stamp, folder);

  const files = [];
  const it = folder.getFiles();
  while (it.hasNext()) files.push(it.next());
  files.sort((a, b) => b.getDateCreated() - a.getDateCreated());
  files.slice(BACKUP_KEEP).forEach((f) => f.setTrashed(true));
}
