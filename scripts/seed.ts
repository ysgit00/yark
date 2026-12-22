// 초기 데이터 입력(고급): 계좌·결제수단·결제일 규칙·카테고리·정기 지출·설정
// 보통은 앱의 첫 실행 안내로 충분하다. 계좌가 많거나 테스트 서버를 채울 때 쓴다
// 개인 데이터는 git에 올리지 않는 scripts/seed.data.json에 둔다 (형식은 seed.data.example.json)
// 사용: YARK_API_URL=... YARK_TOKEN=... npm run seed   (이미 데이터가 있으면 중단, --force로 무시)
//      다른 파일로 넣으려면 YARK_SEED_DATA=scripts/seed.data.example.json (테스트 서버용)

import { existsSync, readFileSync } from 'node:fs';
import { DEFAULT_CATEGORIES } from '../app/src/modules/money/defaults.ts';

const API_URL = process.env.YARK_API_URL;
const TOKEN = process.env.YARK_TOKEN;
if (!API_URL || !TOKEN) {
  console.error('YARK_API_URL, YARK_TOKEN 환경변수가 필요합니다');
  process.exit(1);
}

const dataFile = process.env.YARK_SEED_DATA ?? new URL('./seed.data.json', import.meta.url);
if (!existsSync(dataFile)) {
  console.error(`${dataFile}이 없습니다. seed.data.example.json을 복사해 내 계좌로 고치세요`);
  process.exit(1);
}

interface SeedData {
  accounts: { key: string; name: string; type: string; aliases: string; linked?: string }[];
  instruments: { name: string; kind: string; account: string; aliases: string }[];
  cardCycles: { account: string; fromBillingMonth: string; payDay: number; cutoffMonthOffset: number; cutoffDay: number | 'end' }[];
  recurring: { name: string; amount: number | null; dayOfMonth: number | 'end'; account: string; category: string }[];
  settings: { startDate: string; defaultAccount: string; defaultExpenseCategory: string };
}
const data: SeedData = JSON.parse(readFileSync(dataFile, 'utf8'));

type Row = { id: string; [key: string]: string | number | boolean | null };

async function call(body: Record<string, unknown>) {
  const res = await fetch(API_URL!, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ token: TOKEN, ...body }),
    redirect: 'follow',
  });
  const json = await res.json();
  if (!json.ok) throw new Error(`${body.op} 실패: ${json.error}`);
  return json;
}

const id = () => crypto.randomUUID();

// ---------- 계좌 ----------
const acc: Record<string, string> = Object.fromEntries(data.accounts.map((a) => [a.key, id()]));
const accountId = (key: string) => {
  if (!acc[key]) throw new Error(`없는 계좌 키: ${key}`);
  return acc[key];
};
const accounts: Row[] = data.accounts.map((a, i) => ({
  id: acc[a.key]!,
  name: a.name,
  type: a.type,
  aliases: a.aliases,
  linkedAccountId: a.linked ? accountId(a.linked) : null,
  maturityDate: null,
  sortOrder: i + 1,
  archived: false,
}));

// ---------- 결제수단 ----------
const instruments: Row[] = data.instruments.map((m, i) => ({
  id: id(),
  name: m.name,
  kind: m.kind,
  accountId: accountId(m.account),
  aliases: m.aliases,
  sortOrder: i + 1,
  archived: false,
}));

// ---------- 결제일 규칙 ----------
const card_cycles: Row[] = data.cardCycles.map((c) => ({
  id: id(),
  accountId: accountId(c.account),
  fromBillingMonth: c.fromBillingMonth,
  payDay: c.payDay,
  cutoffMonthOffset: c.cutoffMonthOffset,
  cutoffDay: c.cutoffDay,
}));

// ---------- 카테고리 (공통 기본값: 앱의 첫 실행 안내와 같은 목록) ----------
const categories: Row[] = DEFAULT_CATEGORIES.map(([kind, name, icon, keywords], i) => ({
  id: id(),
  kind,
  name,
  icon,
  keywords,
  monthlyBudget: null,
  sortOrder: i + 1,
  archived: false,
}));
const categoryId = (name: string) => {
  const c = categories.find((c) => c.name === name);
  if (!c) throw new Error(`없는 카테고리: ${name}`);
  return c.id;
};

// ---------- 정기 지출 ----------
const recurring: Row[] = data.recurring.map((r) => ({
  id: id(),
  name: r.name,
  amount: r.amount, // null이면 등록할 때 물어봄
  dayOfMonth: r.dayOfMonth,
  accountId: accountId(r.account),
  instrumentId: null,
  categoryId: categoryId(r.category),
  memo: null,
  active: true,
  skippedMonths: '',
}));

// ---------- 설정 (id = 키) ----------
const settings: Row[] = [
  { id: 'startDate', value: data.settings.startDate },
  { id: 'defaultAccountId', value: accountId(data.settings.defaultAccount) },
  { id: 'defaultExpenseCategoryId', value: categoryId(data.settings.defaultExpenseCategory) },
];

// ---------- 실행 ----------
const force = process.argv.includes('--force');
const { tables } = await call({ op: 'load' });
if (!force && (tables.accounts?.length ?? 0) > 0) {
  console.error('이미 계좌 데이터가 있습니다. 다시 넣으려면 --force (중복 행이 생깁니다)');
  process.exit(1);
}

const seed: Record<string, Row[]> = { accounts, instruments, card_cycles, categories, recurring, settings };
for (const [table, rows] of Object.entries(seed)) {
  const { saved } = await call({ op: 'save', table, rows });
  console.log(`${table}: ${saved}행`);
}
console.log(`완료. 시작일(${data.settings.startDate})에 계좌 잔액과 카드 미결제액을 opening 거래로 입력하세요.`);
