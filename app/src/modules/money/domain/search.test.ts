import { describe, expect, it } from 'vitest';
import { accounts, categories, instruments, tx } from './fixtures';
import { groupByMonth, search, searchIndex } from './search';

const txs = [
  tx({ id: 'star', type: 'expense', amount: 5_500, accountId: 'cardC', date: '2027-02-03', memo: '스타 벅스', categoryId: 'cafe' }),
  tx({ id: 'starPay', type: 'expense', amount: 12_000, accountId: 'naverMoney', instrumentId: 'naverpay', date: '2027-01-20', memo: '스타벅스', categoryId: 'cafe' }),
  tx({ id: 'lunch', type: 'expense', amount: 29_640, accountId: 'cardC', date: '2027-01-09', memo: '팀 점심', importKey: 'cardC|2027-01-09||-29640||(주)맛있는|식당' }),
  tx({ id: 'refund', type: 'expense', amount: -12_000, accountId: 'cardC', date: '2027-01-08', memo: 'KODEX 책' }),
  tx({ id: 'move', type: 'transfer', amount: 100_000, accountId: 'bankA', toAccountId: 'bankB', date: '2027-01-07' }),
  tx({ id: 'buy', type: 'buy', amount: 45_000, accountId: 'bankA', holdingId: 'h', date: '2027-01-06' }),
  tx({ id: 'pay', type: 'income', amount: 3_000_000, accountId: 'bankA', date: '2027-01-05', categoryId: 'salary' }),
];
const index = searchIndex(txs, { accounts, categories, instruments, holdings: [{ id: 'h', name: '엔비디아' }] });
const ids = (q: string) => search(index, q).map((t) => t.id);

describe('내역 검색', () => {
  it.each([
    ['스타벅스', ['star', 'starPay']], // 메모의 띄어쓰기 무시
    ['스타 벅스', ['star', 'starPay']],
    ['스타벅스 네페', ['starPay']], // 모두 맞아야, 수단 별칭
    ['kodex', ['refund']],
    ['급여', ['pay']],
    ['B은행', ['move']], // 받는 계좌
    ['엔비디아', ['buy']],
    ['맛있는|식당', ['lunch']], // 가져온 원래 내용
    ['12000', ['starPay', 'refund']], // 환불도 금액으로
    ['1.2만', ['starPay', 'refund']],
    ['1200', []], // 금액은 정확히
    ['2027-01-09', []], // importKey의 다른 칸은 찾지 않는다
    ['없는가게', []],
  ])('%s', (q, expected) => expect(ids(q)).toEqual(expected));

  it('빈 검색어면 전부', () => expect(ids('  ')).toHaveLength(txs.length));

  it('월별로 묶고 지출은 환불을 뺀 합, 이체·매매는 합계에 넣지 않는다', () => {
    expect(groupByMonth(txs).map((g) => [g.month, g.items.length, g.expense, g.income])).toEqual([
      ['2027-02', 1, 5_500, 0],
      ['2027-01', 6, 29_640, 3_000_000],
    ]);
  });
});
