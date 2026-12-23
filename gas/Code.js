/**
 * yark 저장 API — Apps Script 웹앱 (독립 실행형 스크립트)
 *
 * 서버는 스키마를 모른다. 시트와 칸은 save 때 자동으로 만들어진다.
 * 요청: POST {token, op, ...}  (Content-Type: text/plain)
 *   load   → {ok, tables: {테이블: [행...]}}
 *   save   → {table, rows}  id 기준 upsert. 행에 없는 칸은 기존 값을 유지
 *   remove → {table, ids}
 *   refreshPrices → holdings의 종목 시세를 받아 prices에 저장 (매일 아침 트리거로도 실행)
 *   fundSymbols   → 펀드 기호 목록만 (펀드 기준가는 fund-cron/의 Vercel 함수가 받아 save로 넣는다)
 *   searchBooks   → {query}  예스24에서 책 검색. 스크립트 속성 YES24_API_KEY가 있어야 한다
 *   init   → 토큰 없이 받는 유일한 요청. 아직 토큰이 없을 때만 설치하고 {token}을 돌려준다 (먼저 부른 쪽이 갖는다)
 *
 * 설치: 배포 → 브라우저에서 웹앱 주소를 한 번 열어 권한 승인 → 앱에 주소 입력(init)
 * 토큰을 잃어버렸으면 편집기에서 setup()을 실행해 로그에서 확인한다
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
    if (req.op === 'init') res = Object.assign({ ok: true }, withLock_(init_));
    else if (!isAuthorized_(req.token)) throw new Error('unauthorized');
    else res = Object.assign({ ok: true }, handle_(req));
  } catch (err) {
    res = { ok: false, error: String(err && err.message ? err.message : err) };
  }
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}

/** 브라우저로 주소를 열었을 때 (권한 승인 직후 확인용). 아무 정보도 드러내지 않는다 */
function doGet() {
  return ContentService.createTextOutput('yark API가 준비됐어요. 이 주소를 앱의 연결 화면에 붙여넣으세요.');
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
    case 'fundSymbols':
      return { symbols: holdingSymbols_(ss).filter((s) => s.indexOf('FUND:') === 0) };
    case 'searchBooks':
      return { items: searchBooks_(req.query) };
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
// 종목 기호: KRX:069500 · NASDAQ:AAPL · NYSE:MO → GOOGLEFINANCE (여기서)
//           FUND:<펀드 표준코드> → 금융투자협회 기준가. 해외 IP는 막혀 서울 리전 Vercel 함수가 받는다 (fund-cron/)
// prices 행: id = 기호(최신값), id = 기호@YYYY-MM(그 달 마지막 값 — 월말 순자산 계산용)

const PRICE_SHEET = '_quotes'; // GOOGLEFINANCE 계산용. 밑줄로 시작해 load에 안 나온다

function holdingSymbols_(ss) {
  const sheet = ss.getSheetByName('holdings');
  const holdings = sheet ? readRows_(sheet, TIME_ZONE).filter((h) => h.symbol && h.archived !== true) : [];
  return Array.from(new Set(holdings.map((h) => String(h.symbol))));
}

function refreshPrices_(ss) {
  const symbols = holdingSymbols_(ss);
  const market = symbols.filter((s) => !/^(FUND|CASH):/.test(s));
  if (symbols.some((s) => /^(NASDAQ|NYSE|NYSEARCA|NYSEAMERICAN|CASH:USD)/.test(s))) market.push('CURRENCY:USDKRW');

  const errors = [];
  const quotes = googleFinance_(ss, market, errors);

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

function dailyPrices() {
  refreshPrices_(spreadsheet_());
}

// ---------- 책 검색 (예스24 Open API) ----------

function searchBooks_(query) {
  const key = PropertiesService.getScriptProperties().getProperty('YES24_API_KEY');
  if (!key) throw new Error('YES24_API_KEY is not set');
  const q = String(query || '').trim().slice(0, 100);
  if (!q) return [];
  const url = 'https://apis.yes24.com/v1/goods/itemList?category=BOOK&pageSize=20&detail=Y&query=' + encodeURIComponent(q);
  const res = UrlFetchApp.fetch(url, { headers: { 'X-Api-Key': key }, muteHttpExceptions: true });
  const status = res.getResponseCode();
  let json = null;
  try {
    json = JSON.parse(res.getContentText());
  } catch (err) {
    // 아래에서 상태 코드로 알린다
  }
  if (json && json.errorCode === 'SEARCH_001') return []; // 결과 없음은 404로 온다
  if (status !== 200 || !json || !json.success) throw new Error('yes24: HTTP ' + status + ' ' + ((json && json.errorCode) || ''));
  return ((json.data && json.data.items) || []).map((b) => ({
    itemId: b.itemId,
    title: b.title || '',
    author: b.author || '',
    publisher: b.publisher || '',
    publishDate: b.publishDate || '',
    pages: b.pages || null,
  }));
}

/** 편집기에서 실행: 외부 접속 권한을 승인하고 API 키가 되는지 로그로 확인한다 */
function checkYes24() {
  Logger.log(JSON.stringify(searchBooks_('데미안').slice(0, 3), null, 2));
}

// ---------- 설치 · 백업 (편집기에서 실행) ----------

/** 앱의 첫 연결: 토큰이 없을 때만 설치하고 토큰을 돌려준다. 이미 있으면 거절 */
function init_() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('API_TOKEN')) throw new Error('already initialized');
  return { token: install_() };
}

/**
 * 스프레드시트·트리거·토큰을 만든다. 다시 실행해도 기존 것은 유지.
 * 토큰을 맨 마지막에 저장해서, 중간에 실패하면 init을 다시 부를 수 있다
 */
function install_() {
  const props = PropertiesService.getScriptProperties();

  if (!props.getProperty('SPREADSHEET_ID')) {
    const ss = SpreadsheetApp.create('yark');
    ss.setSpreadsheetTimeZone(TIME_ZONE);
    props.setProperty('SPREADSHEET_ID', ss.getId());
  }

  replaceTrigger_('weeklyBackup', (t) => t.onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(4));
  // 시세: 매일 아침 7시 (미국장 마감·펀드 기준가 공시 뒤)
  replaceTrigger_('dailyPrices', (t) => t.everyDays(1).atHour(7));

  let token = props.getProperty('API_TOKEN');
  if (!token) {
    token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    props.setProperty('API_TOKEN', token);
  }
  return token;
}

function replaceTrigger_(handler, schedule) {
  ScriptApp.getProjectTriggers()
    .filter((t) => t.getHandlerFunction() === handler)
    .forEach((t) => ScriptApp.deleteTrigger(t));
  schedule(ScriptApp.newTrigger(handler).timeBased()).create();
}

/** 편집기에서 실행: 설치(또는 확인)하고 시트 주소와 토큰을 로그에 보여 준다 */
function setup() {
  const token = install_();
  const ssId = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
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
