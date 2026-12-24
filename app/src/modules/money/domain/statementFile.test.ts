import { describe, expect, it } from 'vitest';
import { parseStatement } from './statement';
import { dateInName, decodeStatement, expand, isHtml, pickStatementTable, toText, type Cell, type Table } from './statementFile';

const c = (text: string, rowspan = 1, colspan = 1): Cell => ({ text, rowspan, colspan });
const row = (...texts: string[]) => texts.map((t) => c(t));

// 신한 체크카드 이메일 명세서 양식 (값은 지어낸 것)
const check: Table = {
  head: [
    [c('이용 일자', 2), c('이용 카드', 2), c('이용가맹점', 2), c('이용금액', 1, 4), c('입금하실 금액', 2), c('캐시백', 2), c('포인트 적립율 (마이 신한)', 2)],
    row('이용원금', '수수료', '할인금액', '입금완납 금액'),
  ],
  body: [
    row('27.01.05', '체크 123', '가나 택시', '4,800', '0', '0', '4,800', '0', '0', ''),
    row('27.01.09', '체크 456', '주식회사 다라', '12,000', '0', '0', '12,000', '0', '0', ''),
    [c('체크 소계', 1, 3), ...row('16,800', '0', '0', '16,800', '0', '0', '')],
  ],
};
// 신한 신용·후불교통 이메일 명세서 양식
const credit: Table = {
  head: [
    [c('이용 일자', 2), c('이용 카드', 2), c('이용가맹점', 2), c('이용금액', 2), c('할부 기간 / 회차', 2), c('이번달 내실금액', 1, 2), c('이용혜택', 1, 2), c('결제후 잔액', 2), c('포인트 적립율', 2)],
    row('원금', '수수료 (이자)', '구분', '금액'),
  ],
  body: [
    row('27.01.31', '본인 123', '모바일후불티머니이용 21건/월', '', '', '31,500', '', '', '', '', ''),
    row('27.01.12', '본인 123', '마바전자', '300,000', '3 / 1', '100,000', '', '할인', '500', '200,000', ''),
    [c('일시불 합계', 1, 5), ...row('131,500', '', '', '', '', '')],
  ],
};
// 롯데카드 이메일 명세서 양식: 날짜와 가게가 한 칸, 연도 없음
const lotte: Table = {
  head: [
    [c('이용내역', 2), c('이용총액', 2), c('할부 회차', 2), c('이번달 내실금액', 1, 2), c('적립예정 포인트', 2), c('혜택금액', 2), c('결제후 잔액', 2)],
    row('원금', '수수료 (이자)'),
  ],
  body: [
    row('12.30 가나마트', '20,000', '', '19,760', '', '', '할인 1.2 240', ''),
    row('1.2 （입금）미리 입금하신금액', '', '', '-19,760', '', '', '', ''),
    row('1.10 abcd12.com(USA)', '9.99', '', '14,300', '', '', '', ''),
    row('본인 일시불소계', '', '', '14,300', '', '', '240', ''),
  ],
};
const other: Table = { head: [], body: [row('일시불', '16,800'), row('할부', '0')] };

describe('명세서 파일', () => {
  it('합쳐진 칸을 편다', () => {
    expect(expand([[c('가', 2), c('나', 1, 2)], row('다', '라')])).toEqual([['가', '나', '나'], ['가', '다', '라']]);
  });

  it('두 줄 제목을 한 줄로 합친다', () => {
    expect(toText(check).split('\n')[0]!.split('\t').slice(2, 8)).toEqual([
      '이용가맹점', '이용금액 이용원금', '이용금액 수수료', '이용금액 할인금액', '이용금액 입금완납 금액', '입금하실 금액',
    ]);
  });

  it('체크카드 명세서: 입금완납은 입금이 아니라 사용, 소계는 빼고, 카드를 구분한다', () => {
    const { rows, skipped } = parseStatement(pickStatementTable([other, check], '2027-02-05')!);
    expect(skipped).toEqual([]);
    expect(rows.map((r) => [r.date, r.card, r.desc, r.amount])).toEqual([
      ['2027-01-05', '체크 123', '가나 택시', -4800],
      ['2027-01-09', '체크 456', '주식회사 다라', -12000],
    ]);
  });

  it('신용·후불교통 명세서: 이번달 내실 원금을 쓰고, 할부를 표시하고, 결제후 잔액은 통장 잔액이 아니다', () => {
    const { rows } = parseStatement(pickStatementTable([other, credit], '2027-02-05')!);
    expect(rows.map((r) => [r.desc, r.amount, r.installment, r.balance])).toEqual([
      ['모바일후불티머니이용 21건/월', -31500, undefined, null],
      ['마바전자', -100000, '3 / 1', null],
    ]);
  });

  it('롯데카드 명세서: 한 칸의 날짜와 가게를 나누고, 명세서 날짜로 연도를 정한다', () => {
    const { rows, skipped } = parseStatement(pickStatementTable([other, lotte], '2027-01-18')!);
    expect(skipped).toEqual([]);
    expect(rows.map((r) => [r.date, r.desc, r.amount])).toEqual([
      ['2026-12-30', '가나마트', -19760],
      ['2027-01-02', '（입금）미리 입금하신금액', 19760],
      ['2027-01-10', 'abcd12.com(USA)', -14300],
    ]);
  });

  it('날짜 칸이 따로 있고 연도만 없는 표도 읽는다', () => {
    const table: Table = { head: [row('이용일', '이용 가맹점', '이용금액')], body: [row('12.5', '다라', '3,000')] };
    expect(parseStatement(pickStatementTable([table], '2027-01-18')!).rows.map((r) => [r.date, r.amount])).toEqual([['2026-12-05', -3000]]);
  });

  it('파일 이름에서 명세서 날짜', () => {
    expect(dateInName('LOTTECARD_20261218-1.html')).toBe('2026-12-18');
    expect(dateInName('shcard_20270105_0002_168655342.html')).toBe('2027-01-05');
    expect(dateInName('명세서.html')).toBeNull();
  });

  it('이용내역 표가 없으면 null', () => expect(pickStatementTable([other], '2027-02-05')).toBeNull());

  it('EUC-KR과 UTF-8을 읽고 HTML인지 구분한다', () => {
    expect(decodeStatement(new Uint8Array([0xc4, 0xab, 0xb5, 0xe5]).buffer)).toBe('카드');
    expect(decodeStatement(new TextEncoder().encode('카드').buffer as ArrayBuffer)).toBe('카드');
    expect(isHtml('<!DOCTYPE html><html>')).toBe(true);
    expect(isHtml('거래일,내용,금액')).toBe(false);
  });
});
