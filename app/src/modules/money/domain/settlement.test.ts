import { describe, expect, it } from 'vitest';
import { emptyDraftFixture, tx } from './fixtures';
import { linkToSettlement, nameFromDesc, settlementLabel, settlementStatuses, splitEvenly, suggestForRows, suggestSettlement } from './settlement';
import type { Settlement } from './types';

const st = (id: string, txId: string, amount: number, name: string | null = null, closed = false): Settlement => ({ id, txId, name, amount, closed });

describe('정산', () => {
  it('1/N: 다른 사람 몫은 내림, 나머지는 내 몫', () => {
    expect(splitEvenly(98300, 2)).toEqual([49150]);
    expect(splitEvenly(70000, 3)).toEqual([23333, 23333]);
    expect(splitEvenly(10000, 1)).toEqual([]);
  });

  it('받은 돈(음수 지출)과 돌려준 돈(양수 지출)으로 남은 금액·더 받은 금액을 계산', () => {
    const meal = tx({ id: 'meal', type: 'expense', amount: 98300, accountId: 'cardC', date: '2027-01-09' });
    const got = tx({ type: 'expense', amount: -50000, accountId: 'naverMoney', settlementId: 's1', originalId: 'meal' });
    const back = tx({ type: 'expense', amount: 850, accountId: 'naverMoney', settlementId: 's1', originalId: 'meal' });
    const [a] = settlementStatuses([st('s1', 'meal', 49150)], [meal, got]);
    expect(a).toMatchObject({ received: 50000, remaining: 0, extra: 850, done: true, original: { id: 'meal' } });
    const [b] = settlementStatuses([st('s1', 'meal', 49150)], [meal, got, back]);
    expect(b).toMatchObject({ received: 49150, extra: 0, done: true });
    const [c] = settlementStatuses([st('s1', 'meal', 49150)], [meal]);
    expect(c).toMatchObject({ received: 0, remaining: 49150, done: false });
    expect(settlementStatuses([st('s1', 'meal', 49150, null, true)], [meal])[0]!.done).toBe(true);
  });

  it('이름이 없으면 같은 결제 안 순번으로 표시', () => {
    const all = [st('a', 'm', 1), st('b', 'm', 1, '홍길동'), st('c', 'm', 1), st('d', 'x', 1)];
    expect(all.map((s) => settlementLabel(s, all))).toEqual(['1번', '홍길동', '3번', '1번']);
  });

  it('입금 내역에서 보낸 사람 이름을 뽑는다', () => {
    expect(nameFromDesc('홍길동(홍*동)')).toBe('홍길동');
    expect(nameFromDesc('김철수 언니(김*수)')).toBe('김철수');
    expect(nameFromDesc('16 이영희 동아리(이*희)')).toBe('이영희');
    expect(nameFromDesc('카카오페이머니 → 홍길동(홍*동)')).toBe('홍길동');
    expect(nameFromDesc('12000')).toBeNull();
    expect(nameFromDesc(null)).toBeNull();
  });

  describe('들어온 돈에 맞는 정산 추천', () => {
    const meal = tx({ id: 'meal', type: 'expense', amount: 98300, accountId: 'cardC', date: '2027-01-09', categoryId: 'food' });
    const cake = tx({ id: 'cake', type: 'expense', amount: 70000, accountId: 'cardC', date: '2027-01-02' });
    const list = (settlements: Settlement[], extra = []) => settlementStatuses(settlements, [meal, cake, ...extra]);
    const row = (amount: number, text = '', date = '2027-01-10') => ({ amount, text, date });

    it('이름이 맞는 사람이 먼저, 없으면 남은 금액이 같은 사람, 10% 안이면 하나뿐일 때만', () => {
      const s = list([st('a', 'meal', 49150, '홍길동'), st('b', 'cake', 23333), st('c', 'cake', 23333)]);
      expect(suggestSettlement(s, row(50000, '홍길동(홍*동)'))?.settlement.id).toBe('a');
      expect(suggestSettlement(s, row(23333, '박민수'))?.settlement.id).toBe('b');
      // 23,333원 두 사람 중 누군지 모름 → 금액이 조금 다르면 추천하지 않음
      expect(suggestSettlement(s, row(24000, '박민수'))).toBeNull();
      const one = list([st('a', 'meal', 49150)]);
      expect(suggestSettlement(one, row(50000, '누군가'))?.settlement.id).toBe('a');
      expect(suggestSettlement(one, row(60000, '누군가'))).toBeNull();
    });

    it('원거래 전이나 60일 뒤, 끝낸 정산은 추천하지 않는다', () => {
      const s = list([st('a', 'meal', 49150)]);
      expect(suggestSettlement(s, row(49150, '', '2027-01-08'))).toBeNull();
      expect(suggestSettlement(s, row(49150, '', '2027-03-20'))).toBeNull();
      expect(suggestSettlement(list([st('a', 'meal', 49150, null, true)]), row(49150))).toBeNull();
    });

    it('나간 돈(잔돈 돌려줌)은 이름이 맞고 이미 받은 사람만', () => {
      const got = tx({ type: 'expense', amount: -50000, accountId: 'naverMoney', settlementId: 'a' });
      const s = list([st('a', 'meal', 49150, '홍길동')], [got] as never);
      expect(suggestSettlement(s, row(-850, '카카오페이머니 → 홍길동(홍*동)'))?.settlement.id).toBe('a');
      expect(suggestSettlement(list([st('a', 'meal', 49150, '홍길동')]), row(-850, '→ 홍길동'))).toBeNull();
    });

    it('여러 행: 앞 행에서 다 받은 사람은 다음 행에 다시 추천하지 않는다', () => {
      const s = [st('b', 'cake', 23333), st('c', 'cake', 23333)];
      const got = suggestForRows([row(23333, 'A'), row(23333, 'B'), row(23333, 'C')], s, [meal, cake]);
      expect(got.map((m) => m?.settlement.id ?? null)).toEqual(['b', 'c', null]);
    });

    it('연결하면 원거래 카테고리의 환불(받음)·지출(돌려줌)이 된다', () => {
      const [s] = list([st('a', 'meal', 49150)]);
      const base = emptyDraftFixture({ type: 'income', amount: 50000, accountId: 'naverMoney', categoryId: 'etcIncome' });
      expect(linkToSettlement(base, s!, 50000)).toMatchObject({ type: 'expense', amount: -50000, categoryId: 'food', originalId: 'meal', settlementId: 'a', accountId: 'naverMoney' });
      expect(linkToSettlement(base, s!, -850)).toMatchObject({ type: 'expense', amount: 850, settlementId: 'a' });
    });
  });
});
