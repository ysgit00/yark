import { describe, expect, it } from 'vitest';
import { accounts, categories, instruments } from './fixtures';
import type { Holding } from './holdings';
import { keywordCandidate, matchCategory, parse, parseAmount, parseDate, type ParseContext } from './parser';

const ctx: ParseContext = {
  accounts,
  instruments,
  categories,
  defaultAccountId: 'bankA',
  defaultExpenseCategoryId: 'etc',
  today: '2027-01-15',
};

const draft = (input: string) => {
  const r = parse(input, ctx);
  if (!r.ok) throw new Error(r.error);
  return r.draft;
};

describe('금액·날짜 토큰', () => {
  it.each([
    ['12000', 12000], ['12,000', 12000], ['12000원', 12000], ['3만', 30000], ['1.2만', 12000],
    ['3만5천', 35000], ['4.5천', 4500], ['5천원', 5000], ['만원', 10000], ['5백원', 500], ['1만2500원', 12500], ['3만5천5백원', 35500], ['3만2', null], ['만', null], ['3개월', null], ['12/3', null], ['1,23', null],
  ])('%s → %s', (token, expected) => expect(parseAmount(token)).toBe(expected));

  it.each([
    ['오늘', '2027-01-15'], ['어제', '2027-01-14'], ['그제', '2027-01-13'],
    ['1/3', '2027-01-03'], ['12.30', '2026-12-30'], // 미래 날짜는 작년
    ['3일', '2027-01-03'], ['20일', '2026-12-20'], // 미래 일자는 지난달
    ['2027-01-02', '2027-01-02'], ['13/1', null], ['2027-13-45', null], ['2027-02-30', null], ['점심', null],
  ])('%s → %s', (token, expected) => expect(parseDate(token, ctx.today)).toBe(expected));
});

describe('parse', () => {
  it('N명은 나 포함 정산 인원, 정산이라는 말은 메모에서 뺀다', () => {
    const r = parse('훠궈 98300 정산 2명', ctx);
    expect(r).toMatchObject({ ok: true, split: 2, draft: { type: 'expense', amount: 98300, memo: '훠궈' } });
    const plain = parse('홍길동 정산 49150', ctx);
    expect(plain.ok && plain.split).toBeFalsy();
    expect(plain.ok && plain.draft.memo).toBe('홍길동 정산');
  });

  it('기본: 내용 금액 계좌', () => {
    expect(draft('점심 12000 C')).toMatchObject({
      type: 'expense', amount: 12000, accountId: 'cardC', categoryId: 'food', memo: '점심', date: '2027-01-15', instrumentId: null,
    });
  });

  it('계좌를 생략하면 기본 계좌, 키워드가 없으면 기본 카테고리', () => {
    expect(draft('문구 3000')).toMatchObject({ accountId: 'bankA', categoryId: 'etc', memo: '문구' });
  });

  it('토큰 순서는 상관없고 날짜도 인식', () => {
    expect(draft('어제 C 12000 저녁 회식')).toMatchObject({ date: '2027-01-14', accountId: 'cardC', categoryId: 'food', memo: '저녁 회식' });
  });

  it('간편결제만 적으면 그 수단의 머니 계좌', () => {
    expect(draft('커피 4500 네페')).toMatchObject({ accountId: 'naverMoney', instrumentId: 'naverpay', categoryId: 'cafe' });
  });

  it('간편결제 + 카드면 카드 계좌', () => {
    expect(draft('점심 12000 네페 C')).toMatchObject({ accountId: 'cardC', instrumentId: 'naverpay' });
  });

  it('체크카드는 연결 계좌 + 수단', () => {
    expect(draft('점심 9000 A체크')).toMatchObject({ accountId: 'bankA', instrumentId: 'checkA' });
  });

  it('더 긴 키워드 우선', () => {
    expect(draft('배달커피 5000')).toMatchObject({ categoryId: 'cafe' });
    expect(matchCategory('배달 치킨', categories)?.category.id).toBe('food');
  });

  it('수입 카테고리 키워드면 수입', () => {
    expect(draft('월급 3000000 B')).toMatchObject({ type: 'income', accountId: 'bankB', categoryId: 'salary' });
    expect(draft('수입 50000 중고거래')).toMatchObject({ type: 'income', categoryId: null });
  });

  it('취소·환불은 음수 지출', () => {
    expect(draft('취소 12000 C 점심')).toMatchObject({ type: 'expense', amount: -12000, accountId: 'cardC', categoryId: 'food' });
  });

  it('이체: 계좌 하나면 그 계좌의 결제계좌에서 (카드 대금)', () => {
    expect(draft('이체 350000 C')).toMatchObject({ type: 'transfer', accountId: 'bankA', toAccountId: 'cardC', categoryId: null });
  });

  it('이체: 계좌 둘이면 앞 → 뒤', () => {
    expect(draft('이체 100000 A B')).toMatchObject({ type: 'transfer', accountId: 'bankA', toAccountId: 'bankB' });
  });

  it('충전: 수단의 머니 계좌로, 충전계좌에서', () => {
    expect(draft('충전 50000 네페')).toMatchObject({ type: 'transfer', accountId: 'bankA', toAccountId: 'naverMoney', instrumentId: null });
  });

  it('실패: 금액 없음, 같은 계좌로 이체', () => {
    expect(parse('점심 C', ctx)).toEqual({ ok: false, error: '금액을 찾지 못했어요' });
    expect(parse('이체 1000 A', ctx).ok).toBe(false);
  });

  it('보관된 계좌는 인식하지 않음', () => {
    const archived = { ...ctx, accounts: accounts.map((a) => (a.id === 'cardC' ? { ...a, archived: true } : a)) };
    const r = parse('점심 12000 C', archived);
    expect(r.ok && r.draft).toMatchObject({ accountId: 'bankA', memo: '점심 C' });
  });

  it('키워드 학습 후보는 메모 첫 단어', () => {
    expect(keywordCandidate('마라탕 회식')).toBe('마라탕');
    expect(keywordCandidate(null)).toBeNull();
  });
});

describe('매수·매도', () => {
  const hold = (id: string, accountId: string, name: string): Holding => ({
    id, accountId, name, symbol: null, quantity: 0, costBasis: null, manualValue: null, since: '2027-01-01', sortOrder: 0, archived: false,
  });
  const tctx: ParseContext = {
    ...ctx,
    accounts: [...accounts, { ...accounts[0]!, id: 'isa', name: '증권 ISA', aliases: ['ISA'] }, { ...accounts[0]!, id: 'irp', name: '증권 IRP', aliases: ['IRP'] }],
    holdings: [hold('spIsa', 'isa', 'TIGER 미국S&P500'), hold('spIrp', 'irp', 'TIGER 미국S&P500'), hold('nv', 'bankA', '엔비디아'), hold('fund', 'irp', '차세대Fun인덱스 C-Pe')],
  };
  const t = (input: string) => {
    const r = parse(input, tctx);
    if (!r.ok) throw new Error(r.error);
    return r.draft;
  };
  it('종목 이름 일부 + 수량 + 금액', () => {
    expect(t('매수 엔비디아 1주 150000')).toMatchObject({ type: 'buy', holdingId: 'nv', accountId: 'bankA', quantity: 1, amount: 150000, usd: null });
  });
  it('같은 종목이 여러 계좌면 계좌 토큰으로 고른다', () => {
    expect(t('매수 S&P500 3주 45000').holdingId).toBeNull();
    expect(t('매수 S&P500 3주 45000 ISA')).toMatchObject({ holdingId: 'spIsa', accountId: 'isa' });
  });
  it('펀드는 수량 없이 금액만, 달러는 $·달러', () => {
    expect(t('매수 fun인덱스 300000')).toMatchObject({ holdingId: 'fund', quantity: null });
    expect(t('매수 엔비디아 1주 0 $100').usd).toBe(100);
    expect(t('매도 엔비디아 2주 250000 12.5달러')).toMatchObject({ type: 'sell', quantity: 2, usd: 12.5 });
  });
  it('매매가 아니면 3주는 메모', () => expect(t('정기권 3주 50000').memo).toBe('정기권 3주'));
});

describe('입금', () => {
  it('입금 = 수입 (정산 연결 후보가 된다)', () => expect(draft('민지 10000 입금')).toMatchObject({ type: 'income', amount: 10000, memo: '민지' }));
});

describe('띄어 쓴 금액·날짜, 조사', () => {
  it.each([
    ['점심 1만 2천원', 12000], ['점심 1만 2천 5백원', 12500], ['점심 1만 2000원', 12000], ['훠궈 3만 2명', 30000],
  ])('%s → %s', (input, amount) => expect(draft(input).amount).toBe(amount));

  it('N월 N일은 한 날짜', () => {
    expect(draft('12월 3일 점심 12000')).toMatchObject({ date: '2026-12-03', memo: '점심' });
    expect(draft('2027년 1월 3일 점심 12000')).toMatchObject({ date: '2027-01-03', memo: '점심' });
    expect(draft('3월 회비 12000')).toMatchObject({ date: '2027-01-15', memo: '3월 회비' });
  });

  it('없는 날짜는 오늘로 넘기지 않고 알린다', () => expect(parse('2027-13-45 점심 9000', ctx).ok).toBe(false));

  it('계좌·수단 뒤의 조사를 떼고 찾는다', () => {
    expect(draft('점심 12000 C로')).toMatchObject({ accountId: 'cardC', memo: '점심' });
    expect(draft('점심 12000 네페로 C카드로')).toMatchObject({ accountId: 'cardC', instrumentId: 'naverpay', memo: '점심' });
    expect(draft('바로 12000').memo).toBe('바로');
  });

  it.each([
    ['이체 10만 A에서 B로', 'bankA', 'bankB'], ['이체 10만 B로 A에서', 'bankA', 'bankB'], ['이체 10만 B로 A', 'bankA', 'bankB'],
    ['이체 10만 B A에서', 'bankA', 'bankB'], ['이체 10만 C로', 'bankA', 'cardC'],
    ['이체 10만 B에서 네페로', 'bankB', 'naverMoney'], ['이체 10만 네페에서 B로', 'naverMoney', 'bankB'],
  ])('%s: %s → %s', (input, from, to) => expect(draft(input)).toMatchObject({ accountId: from, toAccountId: to }));

  it('보내는 계좌만 적으면 받는 계좌를 추측하지 않는다', () => expect(parse('이체 10만 A에서', ctx).ok).toBe(false));

  it('종목 이름의 숫자는 금액이 아니다', () => {
    const h = (id: string, name: string): Holding => ({
      id, accountId: 'bankA', name, symbol: null, quantity: 0, costBasis: null, manualValue: null, since: '2027-01-01', sortOrder: 0, archived: false,
    });
    const c = { ...ctx, holdings: [h('k', 'KODEX 200')] };
    for (const s of ['매수 KODEX 200 3주 45000', '매수 3주 45000 KODEX 200'])
      expect(parse(s, c)).toMatchObject({ ok: true, draft: { holdingId: 'k', amount: 45000, quantity: 3 } });
    expect(parse('매수 KODEX 1주 200', c)).toMatchObject({ ok: true, draft: { amount: 200 } });
  });
});
