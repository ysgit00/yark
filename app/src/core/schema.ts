// 시트 구조의 단일 정의. 서버는 스키마를 모르고, 앱이 이 정의로 값을 정규화·직렬화하고 설정 화면을 그린다.

export type FieldType = 'text' | 'number' | 'boolean' | 'list' | 'date' | 'month' | 'day' | 'enum' | 'ref' | 'icon';

export interface Field {
  key: string;
  label: string;
  type: FieldType;
  options?: { value: string; label: string }[];
  /** type이 ref일 때 참조 테이블 */
  ref?: string;
  /** 정규화할 때 빈 값 대신 쓸 값 */
  default?: unknown;
}

export type Row = Record<string, any> & { id: string };

export interface TableDef {
  name: string;
  label: string;
  fields: Field[];
  /** 설정 화면 목록에 보일 이름 */
  title: (row: Row, lookup: (table: string, id: string | null) => Row | undefined) => string;
  /** 설정 화면에서 관리하는 테이블인가 */
  managed: boolean;
  /** 수정·삭제를 막을 행 (적용이 시작된 결제일 규칙 등) */
  locked?: (row: Row, thisMonth: string) => boolean;
}

const opt = (pairs: [string, string][]) => pairs.map(([value, label]) => ({ value, label }));

export const ACCOUNT_TYPES = opt([
  ['bank', '입출금'], ['deposit', '예금'], ['savings', '적금'], ['credit_card', '신용카드'], ['postpaid', '후불'], ['brokerage', '증권'], ['loan', '대출'], ['other', '기타 자산'],
]);

export const IMPORT_RULE_TYPES = opt([['expense', '지출'], ['income', '수입'], ['transfer', '이체'], ['ignore', '제외']]);

const sortAndArchive: Field[] = [
  { key: 'sortOrder', label: '정렬 순서', type: 'number', default: 0 },
  { key: 'archived', label: '보관', type: 'boolean', default: false },
];

export const TABLES: Record<string, TableDef> = {
  accounts: {
    name: 'accounts',
    label: '계좌·카드',
    managed: true,
    title: (r) => r.name,
    fields: [
      { key: 'name', label: '이름', type: 'text' },
      { key: 'type', label: '유형', type: 'enum', options: ACCOUNT_TYPES, default: 'bank' },
      { key: 'aliases', label: '별칭', type: 'list', default: [] },
      { key: 'number', label: '계좌번호', type: 'text' },
      { key: 'linkedAccountId', label: '결제·충전 계좌', type: 'ref', ref: 'accounts' },
      { key: 'maturityDate', label: '만기일', type: 'date' },
      ...sortAndArchive,
    ],
  },
  instruments: {
    name: 'instruments',
    label: '결제수단',
    managed: true,
    title: (r) => r.name,
    fields: [
      { key: 'name', label: '이름', type: 'text' },
      { key: 'kind', label: '종류', type: 'enum', options: opt([['check_card', '체크카드'], ['easy_pay', '간편결제']]), default: 'easy_pay' },
      { key: 'accountId', label: '기본 출금 계좌', type: 'ref', ref: 'accounts' },
      { key: 'aliases', label: '별칭', type: 'list', default: [] },
      ...sortAndArchive,
    ],
  },
  card_cycles: {
    name: 'card_cycles',
    label: '결제일 규칙',
    managed: true,
    title: (r, lookup) =>
      `${lookup('accounts', r.accountId)?.name ?? '?'} ${r.payDay}일 (${r.fromBillingMonth}~)`,
    locked: (r, thisMonth) => Boolean(r.fromBillingMonth) && r.fromBillingMonth <= thisMonth,
    fields: [
      { key: 'accountId', label: '카드', type: 'ref', ref: 'accounts' },
      { key: 'fromBillingMonth', label: '적용 시작 청구월', type: 'month', default: '' },
      { key: 'payDay', label: '결제일', type: 'number', default: 14 },
      { key: 'cutoffMonthOffset', label: '마감 기준(-1=전월)', type: 'number', default: -1 },
      { key: 'cutoffDay', label: '마감일', type: 'day', default: 'end' },
    ],
  },
  categories: {
    name: 'categories',
    label: '카테고리',
    managed: true,
    title: (r) => r.name,
    fields: [
      { key: 'kind', label: '구분', type: 'enum', options: opt([['expense', '지출'], ['income', '수입']]), default: 'expense' },
      { key: 'name', label: '이름', type: 'text' },
      { key: 'icon', label: '아이콘', type: 'icon', default: '❓' },
      { key: 'keywords', label: '키워드', type: 'list', default: [] },
      { key: 'monthlyBudget', label: '기본 월예산', type: 'number' },
      { key: 'fixed', label: '고정비', type: 'boolean', default: false },
      ...sortAndArchive,
    ],
  },
  recurring: {
    name: 'recurring',
    label: '정기 지출',
    managed: true,
    title: (r) => `${r.name} · 매월 ${r.dayOfMonth === 'end' ? '말일' : r.dayOfMonth + '일'}`,
    fields: [
      { key: 'name', label: '이름', type: 'text' },
      { key: 'amount', label: '금액 (비우면 매번)', type: 'number' },
      { key: 'dayOfMonth', label: '날짜', type: 'day', default: 1 },
      { key: 'accountId', label: '계좌', type: 'ref', ref: 'accounts' },
      { key: 'instrumentId', label: '결제수단', type: 'ref', ref: 'instruments' },
      { key: 'categoryId', label: '카테고리', type: 'ref', ref: 'categories' },
      { key: 'memo', label: '메모', type: 'text' },
      { key: 'active', label: '사용', type: 'boolean', default: true },
      { key: 'skippedMonths', label: '건너뛴 달', type: 'list', default: [] },
    ],
  },
  import_rules: {
    name: 'import_rules',
    label: '가져오기 규칙',
    managed: true,
    title: (r, lookup) => {
      const target = r.type === 'transfer' ? lookup('accounts', r.accountId)?.name : lookup('categories', r.categoryId)?.name;
      const label = IMPORT_RULE_TYPES.find((o) => o.value === r.type)?.label ?? r.type;
      return `'${r.pattern}' → ${label}${target ? ` · ${target}` : ''}`;
    },
    fields: [
      { key: 'pattern', label: '포함 글자', type: 'text' },
      { key: 'type', label: '처리', type: 'enum', options: IMPORT_RULE_TYPES, default: 'expense' },
      { key: 'accountId', label: '상대 계좌(이체)', type: 'ref', ref: 'accounts' },
      { key: 'categoryId', label: '카테고리', type: 'ref', ref: 'categories' },
      { key: 'sortOrder', label: '우선순위', type: 'number', default: 0 },
    ],
  },
  settings: {
    name: 'settings',
    label: '기본값',
    managed: true,
    title: (r, lookup) => {
      const name = SETTING_LABELS[r.id] ?? r.id;
      const ref = lookup('accounts', r.value) ?? lookup('categories', r.value);
      return `${name}: ${ref ? ref.name : r.value}`;
    },
    fields: [{ key: 'value', label: '값', type: 'text' }],
  },
  holdings: {
    name: 'holdings',
    label: '보유 종목',
    managed: true,
    title: (r, lookup) => `${lookup('accounts', r.accountId)?.name ?? '?'} · ${r.name}`,
    fields: [
      { key: 'accountId', label: '계좌', type: 'ref', ref: 'accounts' },
      { key: 'name', label: '종목명', type: 'text' },
      { key: 'symbol', label: '시세 기호', type: 'text' },
      { key: 'quantity', label: '수량(펀드는 좌수)', type: 'number', default: 0 },
      { key: 'costBasis', label: '매입 총액', type: 'number' },
      { key: 'manualValue', label: '직접 평가금액', type: 'number' },
      { key: 'since', label: '평가 시작일', type: 'date', default: '0000-00-00' },
      { key: 'valuedAt', label: '평가금액 맞춘 날', type: 'date' },
      ...sortAndArchive,
    ],
  },
  prices: {
    name: 'prices',
    label: '시세',
    managed: false,
    title: (r) => r.id,
    fields: [
      { key: 'price', label: '가격', type: 'number', default: 0 },
      { key: 'currency', label: '통화', type: 'text', default: 'KRW' },
      { key: 'date', label: '기준일', type: 'text', default: '' },
      { key: 'fetchedAt', label: '받은 시각', type: 'text', default: '' },
    ],
  },
  transactions: {
    name: 'transactions',
    label: '거래',
    managed: false,
    title: (r) => r.memo ?? '',
    fields: [
      { key: 'date', label: '날짜', type: 'date' },
      { key: 'type', label: '유형', type: 'enum', default: 'expense' },
      { key: 'amount', label: '금액', type: 'number', default: 0 },
      { key: 'categoryId', label: '카테고리', type: 'ref', ref: 'categories' },
      { key: 'accountId', label: '계좌', type: 'ref', ref: 'accounts' },
      { key: 'toAccountId', label: '받는 계좌', type: 'ref', ref: 'accounts' },
      { key: 'instrumentId', label: '결제수단', type: 'ref', ref: 'instruments' },
      { key: 'memo', label: '메모', type: 'text' },
      { key: 'billingMonth', label: '청구월', type: 'month' },
      { key: 'originalId', label: '원거래', type: 'ref', ref: 'transactions' },
      { key: 'recurringId', label: '정기 지출', type: 'ref', ref: 'recurring' },
      { key: 'importKey', label: '가져온 행', type: 'text' },
      { key: 'settlementId', label: '정산 대상', type: 'ref', ref: 'settlements' },
      { key: 'holdingId', label: '종목', type: 'ref', ref: 'holdings' },
      { key: 'quantity', label: '수량', type: 'number' },
      { key: 'usd', label: '달러 사용·수령액', type: 'number' },
      { key: 'fx', label: '환율', type: 'number' },
      { key: 'createdAt', label: '생성', type: 'text', default: '' },
    ],
  },
  settlements: {
    name: 'settlements',
    label: '정산',
    managed: false,
    title: (r) => r.name ?? '',
    fields: [
      { key: 'txId', label: '원거래', type: 'ref', ref: 'transactions' },
      { key: 'name', label: '이름', type: 'text' },
      { key: 'amount', label: '받을 금액', type: 'number', default: 0 },
      { key: 'closed', label: '끝냄', type: 'boolean', default: false },
    ],
  },
  books: {
    name: 'books',
    label: '책',
    managed: false,
    title: (r) => r.title,
    fields: [
      { key: 'title', label: '제목', type: 'text', default: '' },
      { key: 'author', label: '저자', type: 'text' },
      { key: 'translator', label: '옮긴이', type: 'text' },
      { key: 'pages', label: '쪽수', type: 'number' },
      { key: 'status', label: '상태', type: 'enum', default: 'reading' },
      { key: 'startedAt', label: '시작일', type: 'date' },
      { key: 'finishedAt', label: '완독일', type: 'date' },
      { key: 'currentPage', label: '현재 쪽', type: 'number', default: 0 },
      { key: 'rating', label: '별점', type: 'number' },
      { key: 'review', label: '감상평', type: 'text' },
      { key: 'color', label: '책등 색', type: 'text' },
      { key: 'itemId', label: '예스24 상품 번호', type: 'number' },
      { key: 'createdAt', label: '생성', type: 'text', default: '' },
    ],
  },
};

export const SETTING_LABELS: Record<string, string> = {
  startDate: '기록 시작일',
  defaultAccountId: '채팅 기본 계좌',
  defaultExpenseCategoryId: '기본 지출 카테고리',
  monthlyBudget: '기본 월 총예산',
};

/** 시트에서 온 값을 스키마 타입으로. 스키마에 없는 칸은 그대로 둔다 */
export function normalize(table: string, raw: Row): Row {
  const def = TABLES[table];
  if (!def) return raw;
  const row: Row = { ...raw, id: String(raw.id) };
  for (const f of def.fields) row[f.key] = normalizeValue(f, raw[f.key]);
  return row;
}

function normalizeValue(f: Field, v: unknown): unknown {
  const empty = v === null || v === undefined || v === '';
  if (empty && f.type !== 'boolean') return f.default ?? null;
  switch (f.type) {
    case 'number':
      return Number(v);
    case 'boolean':
      return empty ? (f.default ?? false) : v === true || v === 'TRUE' || v === 'true';
    case 'list':
      return Array.isArray(v) ? v : String(v).split(',').map((s) => s.trim()).filter(Boolean);
    case 'day':
      return v === 'end' || v === '말일' ? 'end' : Number(v);
    default:
      return String(v);
  }
}

/** 앱 값 → 시트 값 (목록은 쉼표로) */
export function serialize(table: string, row: Row): Row {
  const def = TABLES[table];
  if (!def) return row;
  const out: Row = { ...row };
  for (const f of def.fields) if (f.type === 'list' && Array.isArray(out[f.key])) out[f.key] = out[f.key].join(',');
  return out;
}
