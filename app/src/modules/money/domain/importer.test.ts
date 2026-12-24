import { describe, expect, it } from 'vitest';
import { accounts, categories, instruments, tx } from './fixtures';
import { balanceGap, buildCandidates, openingFromStatement, type ImportContext, type ImportRule } from './importer';
import { parseStatement } from './statement';

// 은행 앱에서 복사한 모양 (최신순, 탭 대신 공백 여러 칸, 내용 안에도 연속 공백)
const BANK = `거래일시    거래구분    기재내용    출금금액    입금금액    잔액
2027.01.05 12:00:00    체크A    점심식당    9,000    0    391000
2027.01.04 18:00:00    체크A    커피  하우스    4500    0    400000
2027.01.04 10:00:00    체크A    다이소    0    1500    404500
2027.01.03 17:00:00    F/B 출금    C카드 주(주)    100000    0    403000
2027.01.02 09:00:00    모바일    홍길동    20000    0    503000
2027.01.02 07:00:00    타행대량    (주)회사 1월급여    0    300000    523000
2026.12.31 23:00:00    체크A    편의점    3000    0    223000
`;

const ctx = (partial: Partial<ImportContext> = {}): ImportContext => ({
  sourceAccountId: 'bankA',
  accounts,
  instruments,
  categories,
  rules: [],
  transactions: [],
  startDate: '2027-01-01',
  defaultExpenseCategoryId: 'etc',
  ...partial,
});

const rule = (pattern: string, type: ImportRule['type'], extra: Partial<ImportRule> = {}): ImportRule => ({
  id: pattern, pattern, type, accountId: null, categoryId: null, sortOrder: 0, ...extra,
});

describe('parseStatement', () => {
  it('칸 이름으로 날짜·구분·내용·출금·입금·잔액을 찾는다', () => {
    const { rows, error } = parseStatement(BANK);
    expect(error).toBeNull();
    expect(rows).toHaveLength(7);
    expect(rows[0]).toMatchObject({ date: '2027-01-05', time: '12:00:00', kind: '체크A', desc: '점심식당', amount: -9000, balance: 391000 });
    expect(rows[1]!.desc).toBe('커피 하우스'); // 내용 안 연속 공백은 한 칸으로 합침
    expect(rows[2]!.amount).toBe(1500);
  });

  it('탭으로 나뉜 카드 내역(금액 칸 하나)도 읽는다', () => {
    const card = '이용일\t가맹점명\t이용금액\n2027-01-03\t택시\t12,300\n합계\t\t12,300\n';
    const { rows } = parseStatement(card);
    expect(rows).toEqual([expect.objectContaining({ date: '2027-01-03', desc: '택시', amount: -12300, balance: null })]);
  });

  it('페이 내역처럼 금액에 +/− 부호가 붙어 있으면 부호 그대로 (+ 들어옴, − 나감)', () => {
    const pay = `날짜\t사용처\t금액\t상태
2026-12-03 21:03:43\t친구A\t+5,583원\t
2026-12-02 13:13:39\t상품 구매\t-32,900원\t`;
    const { rows, skipped } = parseStatement(pay);
    expect(skipped).toEqual([]);
    expect(rows.map((r) => [r.time, r.amount])).toEqual([['21:03:43', 5583], ['13:13:39', -32900]]);
  });

  it('제목 줄이 없으면 오류', () => {
    expect(parseStatement('그냥 아무 글').error).not.toBeNull();
  });
});

describe('buildCandidates', () => {
  const rows = parseStatement(BANK).rows;

  it('오래된 순으로, 체크카드·이체·키워드·수입을 분류한다', () => {
    const list = buildCandidates(rows, ctx());
    const by = (desc: string) => list.find((c) => c.row.desc.includes(desc))!;

    expect(list[0]!.row.date).toBe('2026-12-31');
    expect(by('편의점').status).toBe('before_start');

    expect(by('점심').draft).toMatchObject({ type: 'expense', amount: 9000, instrumentId: 'checkA', categoryId: 'food', accountId: 'bankA' });
    expect(by('커피').draft.categoryId).toBe('cafe');
    // 체크카드로 들어온 돈 = 결제 취소 → 음수 지출
    expect(by('다이소').draft).toMatchObject({ type: 'expense', amount: -1500, instrumentId: 'checkA', categoryId: 'etc' });
    // 다른 계좌 이름이 있으면 이체
    expect(by('C카드').draft).toMatchObject({ type: 'transfer', amount: 100000, accountId: 'bankA', toAccountId: 'cardC' });
    expect(by('급여').draft).toMatchObject({ type: 'income', amount: 300000, categoryId: 'salary' }); // '1월급여' 안의 '월급'
    // 사람 이름 송금은 판단 근거가 없어 기본 지출 카테고리
    expect(by('홍길동')).toMatchObject({ status: 'new', reason: '분류 규칙 없음' });
    expect(by('홍길동').draft).toMatchObject({ type: 'expense', amount: 20000, categoryId: 'etc' });
  });

  it('가져오기 규칙이 가장 먼저 적용된다', () => {
    const list = buildCandidates(rows, ctx({
      rules: [
        rule('홍길동', 'transfer', { accountId: 'bankB' }),
        rule('급여', 'income', { categoryId: 'etcIncome' }),
        rule('다이소', 'ignore'),
      ],
    }));
    const by = (desc: string) => list.find((c) => c.row.desc.includes(desc))!;
    expect(by('홍길동').draft).toMatchObject({ type: 'transfer', accountId: 'bankA', toAccountId: 'bankB' });
    expect(by('급여').draft.categoryId).toBe('etcIncome');
    expect(by('다이소').status).toBe('ignored');
  });

  it('같은 행을 다시 가져오면 중복, 손으로 입력한 거래(±1일, 같은 금액)도 중복', () => {
    const first = buildCandidates(rows, ctx());
    const saved = first.filter((c) => c.row.desc.includes('점심')).map((c) => tx({ ...c.draft, id: 'imp' }));
    const manual = tx({ type: 'expense', amount: 4500, accountId: 'bankA', instrumentId: 'checkA', date: '2027-01-05' });

    const again = buildCandidates(rows, ctx({ transactions: [...saved, manual] }));
    const by = (desc: string) => again.find((c) => c.row.desc.includes(desc))!;
    expect(by('점심')).toMatchObject({ status: 'duplicate', reason: '이미 가져온 행' });
    expect(by('커피')).toMatchObject({ status: 'duplicate', reason: '이미 입력한 거래와 같음' });
    expect(by('급여').status).toBe('new');
  });

  it('손으로 입력한 한 건은 내역 한 행하고만 짝짓는다', () => {
    const two = parseStatement(`거래일시\t기재내용\t출금\t입금
2027.01.02 10:00\t우표\t520\t0
2027.01.02 11:00\t우표\t520\t0`).rows;
    const manual = tx({ type: 'expense', amount: 520, accountId: 'bankA', date: '2027-01-02' });
    const list = buildCandidates(two, ctx({ transactions: [manual] }));
    expect(list.map((c) => c.status)).toEqual(['duplicate', 'new']);
  });
});

describe('잔액', () => {
  const rows = parseStatement(BANK).rows;

  it('시작일 첫 행 직전 잔액을 개시 잔액 후보로', () => {
    // 2027-01-02 07:00 급여 +300000 후 523000 → 직전 223000
    expect(openingFromStatement(rows, ctx())).toBe(223000);
    expect(openingFromStatement(rows, ctx({ transactions: [tx({ type: 'opening', amount: 1, accountId: 'bankA' })] }))).toBeNull();
  });

  it('내역 마지막 잔액과 앱 잔액을 비교한다', () => {
    const list = buildCandidates(rows, ctx()).filter((c) => c.status === 'new');
    const txs = [tx({ type: 'opening', amount: 223000, accountId: 'bankA' }), ...list.map((c) => tx(c.draft))];
    expect(balanceGap(rows, 'bankA', txs)).toMatchObject({ date: '2027-01-05', statement: 391000, gap: 0 });
    expect(balanceGap(rows, 'bankA', txs.slice(0, -1))!.gap).toBe(-9000);
  });
});

// 카드사 명세서 모양: 빈 칸(할부회차·잔액)이 공백 4칸씩으로 남고, 금액 칸이 여럿(이용총액·내실금액·혜택금액)
const CARD = `이용일    이용내역    구분    이용총액    할부회차    이번달 내실금액 원금    수수료(이자)    적립예정 포인트    혜택명    혜택금액    결제후 잔액
2027-01-03    통신요금 자동이체    이용    17490        17281            할인 1.2    209    
2027-01-03    (입금) 미리 입금하신금액    입금            -17281                    
2027-01-05    해외 사이트(USD)    이용    5.99        8106            할인 1.2    98    
2027-01-09    점심 식당    이용    30000        29640            할인 1.2    360    
2027-01-10    점심 식당    취소    -30000        -29640                    
`;

describe('카드 내역', () => {
  const cardCtx = (partial: Partial<ImportContext> = {}) => ctx({ sourceAccountId: 'cardC', ...partial });

  it('빈 칸이 있어도 칸이 밀리지 않고, 실제 청구 금액(내실금액) 칸을 쓴다', () => {
    const { rows } = parseStatement(CARD);
    expect(rows.map((r) => [r.desc, r.kind, r.amount, r.balance])).toEqual([
      ['통신요금 자동이체', '이용', -17281, null],
      ['(입금) 미리 입금하신금액', '입금', 17281, null],
      ['해외 사이트(USD)', '이용', -8106, null],
      ['점심 식당', '이용', -29640, null],
      ['점심 식당', '취소', 29640, null],
    ]);
  });

  it('사용은 카드 지출, 미리 입금은 제외(체크하면 결제계좌에서 온 이체), 취소는 음수 지출', () => {
    const list = buildCandidates(parseStatement(CARD).rows, cardCtx());
    expect(list.map((c) => [c.draft.type, c.draft.amount, c.draft.accountId, c.draft.toAccountId])).toEqual([
      ['expense', 17281, 'cardC', null],
      ['transfer', 17281, 'bankA', 'cardC'],
      ['expense', 8106, 'cardC', null],
      ['expense', 29640, 'cardC', null],
      ['expense', -29640, 'cardC', null],
    ]);
    expect(list[3]!.draft.categoryId).toBe('food');
    expect(list.map((c) => c.status)).toEqual(['new', 'ignored', 'new', 'new', 'new']);
  });

  it('다른 내역에서 가져온 거래와 같은 방향·금액이면 중복 (카드 사용 ↔ 손 입력)', () => {
    const manual = tx({ type: 'expense', amount: 8106, accountId: 'cardC', date: '2027-01-06' });
    const list = buildCandidates(parseStatement(CARD).rows, cardCtx({ transactions: [manual] }));
    expect(list[2]).toMatchObject({ status: 'duplicate', reason: '이미 입력한 거래와 같음' });
  });

  it('손으로 입력한 금액과 2% 안에서 다르면 같은 결제로 보고 금액을 고친다 (결제일 할인)', () => {
    const manual = tx({ id: 'm1', type: 'expense', amount: 30000, accountId: 'cardC', categoryId: 'food', memo: '팀 점심', date: '2027-01-09' });
    const list = buildCandidates(parseStatement(CARD).rows, cardCtx({ transactions: [manual] }));
    expect(list[3]).toMatchObject({ status: 'amend', amends: { id: 'm1' }, reason: '입력 30,000 → 29,640원' });
    expect(list[3]!.draft).toMatchObject({ amount: 29640, memo: '팀 점심', categoryId: 'food', importKey: list[3]!.importKey });
    // 취소 행(반대 방향)은 짝짓지 않는다
    expect(list[4]!.status).toBe('new');
  });

  it('금액이 정확히 같은 짝이 먼저, 2%를 넘게 다르거나 가져온 거래면 고치지 않는다', () => {
    const exact = tx({ id: 'e', type: 'expense', amount: 29640, accountId: 'cardC', date: '2027-01-09' });
    const near = tx({ id: 'n', type: 'expense', amount: 30000, accountId: 'cardC', date: '2027-01-09' });
    const list = buildCandidates(parseStatement(CARD).rows, cardCtx({ transactions: [near, exact] }));
    expect(list[3]!.status).toBe('duplicate');
    const far = tx({ type: 'expense', amount: 31000, accountId: 'cardC', date: '2027-01-09' });
    const fromImport = tx({ type: 'expense', amount: 30000, accountId: 'cardC', date: '2027-01-09', importKey: 'bankA|x' });
    const none = buildCandidates(parseStatement(CARD).rows, cardCtx({ transactions: [far, fromImport] }));
    expect(none[3]!.status).toBe('new');
  });

  it('CSV 파일(쉼표, 따옴표 안 쉼표, BOM, 빈 끝 칸)', () => {
    const csv = '\uFEFF이용일자,구분,이용가맹점,이용금액(원),취소일자\r\n2027-01-03,이용,"식당, 본점","125,460",\r\n2027-01-04,취소/할인,복지포인트,-14000,2027-01-04\r\n';
    const { rows } = parseStatement(csv);
    expect(rows.map((r) => [r.date, r.kind, r.desc, r.amount])).toEqual([
      ['2027-01-03', '이용', '식당, 본점', -125460],
      ['2027-01-04', '취소/할인', '복지포인트', 14000],
    ]);
    const list = buildCandidates(rows, cardCtx());
    expect(list.map((c) => [c.draft.type, c.draft.amount])).toEqual([['expense', 125460], ['expense', -14000]]);
  });

  it('잔액 칸이 비어 있으면 개시 잔액·잔액 비교를 하지 않는다', () => {
    const { rows } = parseStatement(CARD);
    expect(openingFromStatement(rows, cardCtx())).toBeNull();
    expect(balanceGap(rows, 'cardC', [])).toBeNull();
  });
});

it('결제수단 별칭은 가게 이름과 겹치므로 가져오기에서 쓰지 않는다', () => {
  // '네이버'는 네이버페이의 별칭이지만 '네이버웹툰'은 가게 이름
  const { rows } = parseStatement('이용일\t이용내역\t이용금액\n2027-01-03\t네이버웹툰\t3000\n2027-01-04\t네이버페이 결제\t5000');
  const list = buildCandidates(rows, ctx({ sourceAccountId: 'cardC' }));
  expect(list.map((c) => c.draft.instrumentId)).toEqual([null, 'naverpay']);
});

it('날짜에 구분자가 없고 시간이 따로 있으며 적요가 거래 종류인 은행 양식', () => {
  const text = `거래일자    거래시간    적요    출금(원)    입금(원)    내용    잔액(원)    거래점
20270105    8:43:46    체크카드    0    8,800    택시_선    100,000    본점
20270105    8:43:45    체크카드    8,800    0    택시_선    91,200    본점
20270104    18:00:47    카드결제    48,680    0    후불교통    100,000    본점`;
  const { rows } = parseStatement(text);
  expect(rows.map((r) => [r.date, r.time, r.kind, r.desc, r.amount, r.balance])).toEqual([
    ['2027-01-05', '08:43:46', '체크카드', '택시_선', 8800, 100000],
    ['2027-01-05', '08:43:45', '체크카드', '택시_선', -8800, 91200],
    ['2027-01-04', '18:00:47', '카드결제', '후불교통', -48680, 100000],
  ]);
  // 체크카드 결제·취소 한 쌍은 지출과 음수 지출, 계좌 이름(후불교통)이 들어 있으면 이체
  const list = buildCandidates(rows, ctx());
  expect(list.map((c) => [c.row.time, c.draft.type, c.draft.amount, c.draft.instrumentId, c.draft.toAccountId])).toEqual([
    ['18:00:47', 'transfer', 48680, null, 'transit'],
    ['08:43:45', 'expense', 8800, 'checkA', null],
    ['08:43:46', 'expense', -8800, 'checkA', null],
  ]);
});

it('적요만 있고 내용 칸이 없으면 적요가 내용', () => {
  const { rows } = parseStatement('거래일\t적요\t출금\t입금\n2027.01.02\t편의점\t1000\t0');
  expect(rows[0]).toMatchObject({ kind: '', desc: '편의점' });
});

describe('금액 칸 하나의 입출금 방향', () => {
  const amounts = (t: string) => parseStatement(t).rows.map((r) => r.amount);

  it('구분 칸의 입금·출금을 따른다 (부호가 있든 없든)', () => {
    const t = (out: string, head = '구분') => `거래일시\t${head}\t거래금액\t내용\n2027.01.02\t입금\t50,000\t홍길동\n2027.01.03\t출금\t${out}\t식당`;
    expect(amounts(t('9,000'))).toEqual([50000, -9000]);
    expect(amounts(t('-9,000'))).toEqual([50000, -9000]);
    expect(amounts(t('9,000', '입출금'))).toEqual([50000, -9000]);
  });

  it('구분이 없으면 잔액 증감으로 정하고, 알 수 없는 첫 행은 읽지 못한 줄로 알린다', () => {
    const r = parseStatement('거래일\t내용\t금액\t잔액\n2027.01.04\t나\t9000\t141000\n2027.01.03\t가\t50000\t150000\n2027.01.02\t첫 행\t1000\t100000');
    expect(r.rows.map((x) => x.amount)).toEqual([-9000, 50000]);
    expect(r.skipped).toEqual([4]);
  });

  it('잔액으로 보아 부호가 원문 그대로면 첫 행도 그대로', () => {
    expect(amounts('거래일\t내용\t금액\t잔액\n2027.01.02\t가\t50000\t150000\n2027.01.03\t나\t-9000\t141000')).toEqual([50000, -9000]);
  });

  it('카드 이용금액은 누적 잔액이 늘어도 사용', () => {
    expect(amounts('이용일\t가맹점\t이용금액\t잔액\n2027.01.02\t가\t1000\t1000\n2027.01.03\t나\t2000\t3000')).toEqual([-1000, -2000]);
  });
});

it('한글·띄어 쓴 날짜를 읽고, 연도가 없거나 없는 날짜는 읽지 못한 줄로 알린다', () => {
  const { rows, skipped } = parseStatement(
    '거래일\t내용\t출금\t입금\n2027년 1월 5일\t가\t1000\t0\n2027. 1. 6. 9:30\t나\t1000\t0\n01.05\t다\t1000\t0\n2027.13.45\t라\t1000\t0\n합계\t\t4000\t0',
  );
  expect(rows.map((r) => [r.date, r.time])).toEqual([['2027-01-05', null], ['2027-01-06', '09:30']]);
  expect(skipped).toEqual([4, 5]);
});

it("카드의 '결제' 취소는 카드 대금이 아니라 음수 지출", () => {
  const { rows } = parseStatement('이용일\t이용내역\t구분\t이용금액\n2027-01-04\t네이버페이 결제\t취소\t-5000');
  expect(buildCandidates(rows, ctx({ sourceAccountId: 'cardC' }))[0]).toMatchObject({ status: 'new', draft: { type: 'expense', amount: -5000, accountId: 'cardC' } });
});

it('계좌 이름을 바꿔도 예전 이름을 별칭에 두면 이체로 알아본다. 짧거나 결제수단과 같은 별칭은 쓰지 않는다', () => {
  const { rows } = parseStatement('거래일\t내용\t출금\t입금\n2027.01.03\tC카드 대금\t1000\t0\n2027.01.04\tBC마트\t1000\t0\n2027.01.05\t네이버페이\t1000\t0');
  const renamed = accounts.map((a) =>
    a.id === 'cardC' ? { ...a, name: '생활비 카드', aliases: ['C', 'C카드'] } : a.id === 'naverMoney' ? { ...a, name: '페이 잔액', aliases: ['네이버페이'] } : a);
  const list = buildCandidates(rows, ctx({ accounts: renamed }));
  expect(list.map((c) => [c.draft.type, c.draft.toAccountId])).toEqual([['transfer', 'cardC'], ['expense', null], ['expense', null]]);
});

it('할부는 이번 달 몫이라 기본으로 빼고, 이미 같은 금액을 입력했으면 중복', () => {
  const { rows } = parseStatement('이용일자\t이용가맹점\t이용금액\t할부기간/회차\t이번달 내실금액 원금\n27.01.12\t마바전자\t300,000\t3 / 1\t100,000\n27.01.13\t사아상점\t5,000\t\t5,000');
  const card = accounts.find((a) => a.type === 'credit_card')!.id;
  const of = (transactions: ImportContext['transactions']) => buildCandidates(rows, ctx({ sourceAccountId: card, transactions, startDate: '2027-01-01' })).map((c) => c.status);
  expect(of([])).toEqual(['ignored', 'new']);
  expect(of([tx({ type: 'expense', amount: 100_000, accountId: card, date: '2027-01-12' })])).toEqual(['duplicate', 'new']);
});

it('같은 결제가 통장 내역과 체크카드 명세서에 모두 있으면, 어느 쪽을 먼저 가져와도 중복', () => {
  const bank = parseStatement('거래일시\t거래구분\t기재내용\t출금금액\t입금금액\t잔액\n2027.01.05 12:00:00\t체크\t가나택시\t4,800\t0\t95,200').rows;
  const slip = parseStatement('이용 일자\t이용 카드\t이용가맹점\t이용금액 이용원금\n27.01.05\t체크 123\t가나 택시-서울\t4,800\n27.01.06\t체크 123\t가나 택시-서울\t4,800').rows;
  const run = (rows: typeof bank, transactions: ImportContext['transactions'] = []) => buildCandidates(rows, ctx({ transactions, startDate: '2027-01-01' }));
  const saved = (list: ReturnType<typeof run>) => list.map((c, i) => tx({ ...c.draft, id: `s${i}` }));
  // 통장에 한 건뿐이면 명세서의 한 건만 중복
  expect(run(slip, saved(run(bank))).map((c) => c.status)).toEqual(['duplicate', 'new']);
  expect(run(bank, saved(run(slip))).map((c) => c.status)).toEqual(['duplicate']);
});

it('이어지는 달의 같은 종류 내역은 하루 차이로 금액이 같아도 새 거래', () => {
  const slip = (day: string) => parseStatement(`이용 일자\t이용가맹점\t이용금액\n${day}\t가나 택시\t4,800`).rows;
  const first = buildCandidates(slip('27.01.31'), ctx({ startDate: '2027-01-01' })).map((c) => tx({ ...c.draft, id: 'a' }));
  expect(buildCandidates(slip('27.02.01'), ctx({ transactions: first, startDate: '2027-01-01' })).map((c) => c.status)).toEqual(['new']);
});

it('예전에 가져온 행과 가게 이름 표기만 다르면 중복. 한 건은 한 행하고만 짝짓는다', () => {
  const read = (...lines: string[]) => parseStatement(['이용일자\t이용가맹점\t이용금액', ...lines].join('\n')).rows;
  const run = (rows: ReturnType<typeof read>, transactions: ImportContext['transactions'] = []) => buildCandidates(rows, ctx({ transactions, startDate: '2027-01-01' }));
  const saved = run(read('27.01.05\t가나마트(주) 다라점\t4,800')).map((c) => tx({ ...c.draft, id: 'a', amount: 4000 })); // 금액을 나중에 고쳤어도
  expect(run(read('27.01.05\t가나마트(주)다라점\t4,800'), saved).map((c) => c.status)).toEqual(['duplicate']);
  // 같은 날 같은 금액이 두 건이면 나머지는 새 거래
  expect(run(read('27.01.05\t가나마트(주)다라점\t4,800', '27.01.05\t마바상점\t4,800'), saved).map((c) => c.status)).toEqual(['duplicate', 'new']);
  // 이름까지 같은 행이 있으면 그 행이 짝이다
  expect(run(read('27.01.05\t마바상점\t4,800', '27.01.05\t가나마트(주) 다라점\t4,800'), saved).map((c) => c.status)).toEqual(['new', 'duplicate']);
});
