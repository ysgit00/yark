/**
 * yark 저장 API — Apps Script 웹앱 (독립 실행형 스크립트)
 *
 * 서버는 스키마를 모른다. 시트와 칸은 save 때 자동으로 만들어진다.
 * 요청: POST {token, op, ...}  (Content-Type: text/plain)
 *   load   → {ok, tables: {테이블: [행...]}}
 *   save   → {table, rows}  id 기준 upsert. 행에 없는 칸은 기존 값을 유지
 *   remove → {table, ids}
 *   refreshPrices → holdings의 종목 시세를 받아 prices에 저장 (매일 아침 트리거로도 실행)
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
    case 'refreshPrices':
      return refreshPrices_(ss);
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

// ---------- 시세 ----------
// 종목 기호: KRX:069500 · NASDAQ:AAPL · NYSE:MO → GOOGLEFINANCE, FUND:<펀드 표준코드> → 금융투자협회 공시 기준가
// prices 행: id = 기호(최신값), id = 기호@YYYY-MM(그 달 마지막 값 — 월말 순자산 계산용)

const PRICE_SHEET = '_quotes'; // GOOGLEFINANCE 계산용. 밑줄로 시작해 load에 안 나온다
const FUND_URL = 'https://dis.kofia.or.kr/proframeWeb/XMLSERVICES/';

function refreshPrices_(ss) {
  const sheet = ss.getSheetByName('holdings');
  const holdings = sheet ? readRows_(sheet, TIME_ZONE).filter((h) => h.symbol && h.archived !== true) : [];
  const symbols = Array.from(new Set(holdings.map((h) => String(h.symbol))));
  const market = symbols.filter((s) => !/^(FUND|CASH):/.test(s));
  if (symbols.some((s) => /^(NASDAQ|NYSE|NYSEARCA|NYSEAMERICAN|CASH:USD)/.test(s))) market.push('CURRENCY:USDKRW');

  const errors = [];
  const quotes = googleFinance_(ss, market, errors);
  symbols.filter((s) => s.indexOf('FUND:') === 0).forEach((s) => {
    try {
      quotes[s] = fundNav_(s.slice(5));
    } catch (err) {
      errors.push(s + ': ' + err.message);
    }
  });

  const now = new Date();
  const fetchedAt = now.toISOString();
  const rows = [];
  Object.keys(quotes).forEach((id) => {
    const q = quotes[id];
    const row = { price: q.price, currency: q.currency, date: q.date, fetchedAt: fetchedAt };
    rows.push(Object.assign({ id: id }, row), Object.assign({ id: id + '@' + q.date.slice(0, 7) }, row));
  });
  if (rows.length) withLock_(() => saveRows_(ss, 'prices', rows));
  return { updated: Object.keys(quotes).length, errors: errors };
}

/** 계산용 시트에 GOOGLEFINANCE 수식을 써 두고 값이 나올 때까지 기다렸다 읽는다 */
function googleFinance_(ss, symbols, errors) {
  const out = {};
  if (!symbols.length) return out;
  const sheet = ss.getSheetByName(PRICE_SHEET) || ss.insertSheet(PRICE_SHEET);
  sheet.clear();
  sheet.getRange(1, 1, symbols.length, 3).setFormulas(
    symbols.map((s, i) =>
      s.indexOf('CURRENCY:') === 0
        ? ['="' + s + '"', '=GOOGLEFINANCE(A' + (i + 1) + ')', '="KRW"'] // 환율은 속성 없이 불러야 값이 나온다
        : ['="' + s + '"', '=GOOGLEFINANCE(A' + (i + 1) + ',"price")', '=GOOGLEFINANCE(A' + (i + 1) + ',"currency")'],
    ),
  );
  let values = [];
  for (let t = 0; t < 6; t++) {
    SpreadsheetApp.flush();
    values = sheet.getRange(1, 1, symbols.length, 3).getValues();
    if (values.every((r) => typeof r[1] === 'number' || /^#/.test(String(r[1])))) break;
    Utilities.sleep(2000);
  }
  const today = Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM-dd');
  values.forEach((r, i) => {
    if (typeof r[1] === 'number' && r[1] > 0) out[symbols[i]] = { price: r[1], currency: String(r[2] || 'KRW'), date: today };
    else errors.push(symbols[i] + ': ' + String(r[1] || '값 없음'));
  });
  return out;
}

/** 최근 10일 기준가 중 가장 최근 것. 기준가는 1000좌당 원 */
function fundNav_(code) {
  if (!/^[A-Z0-9]{12}$/.test(code)) throw new Error('잘못된 펀드 코드');
  const fmt = (d) => Utilities.formatDate(d, TIME_ZONE, 'yyyyMMdd');
  const to = new Date();
  const from = new Date(to.getTime() - 10 * 86400000);
  const xml = '<?xml version="1.0" encoding="utf-8"?><message><proframeHeader><pfmAppName>FS-DIS2</pfmAppName>' +
    '<pfmSvcName>DISFundStdPrcStutSO</pfmSvcName><pfmFnName>select</pfmFnName></proframeHeader><systemHeader></systemHeader>' +
    '<DISCondFuncDTO><tmpV30>' + fmt(from) + '</tmpV30><tmpV31>' + fmt(to) + '</tmpV31><tmpV10>0</tmpV10><tmpV12>' + code + '</tmpV12></DISCondFuncDTO></message>';
  const res = UrlFetchApp.fetch(FUND_URL, {
    method: 'post',
    contentType: 'text/xml; charset=utf-8',
    payload: xml,
    headers: { Referer: 'https://dis.kofia.or.kr/' },
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error('HTTP ' + res.getResponseCode());
  const m = /<tmpV1>(\d{8})<\/tmpV1>\s*<tmpV2>([\d.]+)<\/tmpV2>/.exec(res.getContentText());
  if (!m) throw new Error('기준가 없음');
  return { price: Number(m[2]), currency: 'KRW', date: m[1].slice(0, 4) + '-' + m[1].slice(4, 6) + '-' + m[1].slice(6) };
}

function dailyPrices() {
  refreshPrices_(spreadsheet_());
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

  // 시세: 매일 아침 7시 (미국장 마감·펀드 기준가 공시 뒤)
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === 'dailyPrices')
    .forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('dailyPrices').timeBased().everyDays(1).atHour(7).create();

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
