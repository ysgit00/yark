// 초기 데이터 입력: 계좌·결제수단·결제일 규칙·카테고리·정기 지출·설정
// 개인 데이터는 git에 올리지 않는 scripts/seed.data.json에 둔다 (형식은 seed.data.example.json)
// 사용: YARK_API_URL=... YARK_TOKEN=... npm run seed   (이미 데이터가 있으면 중단, --force로 무시)
//      다른 파일로 넣으려면 YARK_SEED_DATA=scripts/seed.data.example.json (테스트 서버용)

import { existsSync, readFileSync } from 'node:fs';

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

// ---------- 카테고리 (공통 기본값) ----------
const categoryDefs: [string, string, string, string][] = [
  ['expense', '식비', '🍚', '점심,저녁,아침,식당,배달,배민,쿠팡이츠'],
  ['expense', '카페·간식', '☕', '커피,카페,스타벅스,편의점,빵'],
  ['expense', '생활·마트', '🛒', '마트,다이소,쿠팡,생필품'],
  ['expense', '교통', '🚇', '버스,지하철,택시,카카오T,주유,주차'],
  ['expense', '주거·공과금', '🏠', '월세,관리비,전기,가스,수도'],
  ['expense', '통신·구독', '📱', '통신비,넷플릭스,유튜브,구독'],
  ['expense', '의료·건강', '🏥', '병원,약국,헬스'],
  ['expense', '쇼핑', '👕', '옷,신발,무신사'],
  ['expense', '문화·여가', '🎬', '영화,여행,숙소,공연'],
  ['expense', '경조사·선물', '🎁', '축의금,부조,선물'],
  ['expense', '교육·자기계발', '📚', '강의,학원,책,도서'],
  ['expense', '기타', '❓', ''],
  ['income', '급여', '💰', '월급,급여,상여'],
  ['income', '적립·캐시백', '🪙', '적립,캐시백,포인트'],
  ['income', '기타수입', '➕', '환급,이자,용돈'],
];
const categories: Row[] = categoryDefs.map(([kind, name, icon, keywords], i) => ({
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
