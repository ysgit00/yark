// 정산: 내가 결제한 것을 여럿이 나눠 낼 때, 사람별로 받을 돈과 받은 돈.
// 받은 돈은 원거래의 환불(음수 지출, originalId) + 누구 몫인지(settlementId). 돌려준 잔돈은 같은 사람의 양수 지출.

import { addDays } from './dates';
import type { Draft } from './parser';
import type { Settlement, Transaction } from './types';

/** 나를 포함한 people명이 total을 나눌 때 다른 사람들 몫. 1원 단위 나머지는 내 몫에 붙인다 */
export function splitEvenly(total: number, people: number): number[] {
  if (people < 2 || total <= 0) return [];
  return Array.from({ length: people - 1 }, () => Math.floor(total / people));
}

export interface SettlementStatus {
  settlement: Settlement;
  original: Transaction | undefined;
  received: number;
  /** 아직 받을 돈 (0 이상) */
  remaining: number;
  /** 더 받은 돈 (0 이상) */
  extra: number;
  done: boolean;
}

export function settlementStatuses(settlements: Settlement[], transactions: Transaction[]): SettlementStatus[] {
  const received = new Map<string, number>();
  for (const t of transactions) {
    if (t.settlementId && t.type === 'expense') received.set(t.settlementId, (received.get(t.settlementId) ?? 0) - t.amount);
  }
  const byId = new Map(transactions.map((t) => [t.id, t]));
  return settlements.map((s) => statusOf(s, byId.get(s.txId), received.get(s.id) ?? 0));
}

function statusOf(s: Settlement, original: Transaction | undefined, got: number): SettlementStatus {
  return {
    settlement: s,
    original,
    received: got,
    remaining: Math.max(0, s.amount - got),
    extra: Math.max(0, got - s.amount),
    done: s.closed || got >= s.amount,
  };
}

/** 화면 표시용 이름: 이름이 없으면 같은 결제 안에서의 순번 */
export function settlementLabel(s: Settlement, all: Settlement[]): string {
  if (s.name) return s.name;
  const index = all.filter((o) => o.txId === s.txId).findIndex((o) => o.id === s.id);
  return `${index + 1}번`;
}

// 내역·메모에서 사람 이름이 아닌 흔한 말
const NOT_NAME = new Set(['카카오페이', '네이버페이', '모바일', '입금', '출금', '이체', '송금', '정산', '받음', '보냄', '언니', '오빠', '누나', '형']);

/** 입금 내역에서 보낸 사람 이름: '홍길동(홍*동)', '김철수 언니(김*수)', '16 이영희 동아리(이*희)', '카카오페이머니 → 홍길동(홍*동)' */
export function nameFromDesc(desc: string | null): string | null {
  if (!desc) return null;
  const tokens = desc.replace(/\([^)]*\)/g, ' ').split(/[\s→>]+/);
  return tokens.find((t) => /^[가-힣]{2,4}$/.test(t) && !NOT_NAME.has(t)) ?? null;
}

/** 원거래 뒤 이 기간 안에 들어온 돈만 정산 후보로 본다 */
const WINDOW_DAYS = 60;

/**
 * 들어온 돈(amount > 0) 또는 나간 돈(amount < 0, 잔돈 돌려줌)에 맞는 정산 대상.
 * ① 이름이 내용에 있으면 그 사람 ② 들어온 돈이 남은 금액과 같으면 그 사람 ③ 들어온 돈이 남은 금액과 10% 안이고 그런 사람이 하나뿐이면.
 * 나간 돈은 이름이 맞을 때만 (이미 받은 사람에게 돌려주는 돈이라 완료된 사람도 본다).
 */
export function suggestSettlement(
  statuses: SettlementStatus[],
  row: { date: string; amount: number; text: string },
): SettlementStatus | null {
  const inWindow = (s: SettlementStatus) =>
    !!s.original && !s.settlement.closed && s.original.date <= row.date && row.date <= addDays(s.original.date, WINDOW_DAYS);
  const named = (s: SettlementStatus) => !!s.settlement.name && row.text.includes(s.settlement.name);
  if (row.amount < 0) return statuses.find((s) => inWindow(s) && named(s) && s.received > 0) ?? null;
  const open = statuses.filter((s) => inWindow(s) && !s.done);
  const byName = open.find(named);
  if (byName) return byName;
  const unnamed = open.filter((s) => !s.settlement.name);
  const exact = unnamed.find((s) => s.remaining === row.amount);
  if (exact) return exact;
  const near = unnamed.filter((s) => Math.abs(s.remaining - row.amount) <= s.remaining * 0.1);
  return near.length === 1 ? near[0]! : null;
}

/**
 * 내역 여러 행에 차례로 정산 추천. 앞 행이 연결되면 그 사람의 남은 금액이 줄어든 상태로 다음 행을 본다.
 * 결과는 행마다 추천된 정산 (없으면 null).
 */
export function suggestForRows(
  rows: { date: string; amount: number; text: string }[],
  settlements: Settlement[],
  transactions: Transaction[],
): (SettlementStatus | null)[] {
  // 상태는 한 번만 계산하고, 연결된 사람 것만 받은 금액을 늘려 바꾼다 (행마다 전체 거래를 다시 보지 않게)
  const statuses = settlementStatuses(settlements, transactions);
  return rows.map((row) => {
    const match = suggestSettlement(statuses, row);
    if (match) statuses[statuses.indexOf(match)] = statusOf(match.settlement, match.original, match.received + row.amount);
    return match;
  });
}

/**
 * 받은 돈·돌려준 돈 초안을 정산에 연결: 원거래 카테고리의 환불(받음) 또는 지출(돌려줌).
 * money는 계좌 기준 부호 (+ 들어옴, − 나감).
 */
export function linkToSettlement(draft: Draft, status: SettlementStatus, money: number): Draft {
  return {
    ...draft,
    type: 'expense',
    amount: -money,
    categoryId: status.original?.categoryId ?? draft.categoryId,
    toAccountId: null,
    originalId: status.settlement.txId,
    settlementId: status.settlement.id,
  };
}
