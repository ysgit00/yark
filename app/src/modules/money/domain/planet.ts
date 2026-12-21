// 홈 행성의 상태: 모양 = 순자산 단계, 고리 = 다음 단계까지 진행, 표면색 = 예산 대비 지출 속도
import { balances } from './balance';
import { addDays, lastDay, monthOf } from './dates';
import type { Account, Category, Transaction } from './types';

export const STAGES = [
  { min: -Infinity, name: '소행성' },
  { min: 0, name: '바위 행성' },
  { min: 30_000_000, name: '대기 행성' },
  { min: 60_000_000, name: '고리 행성' },
  { min: 100_000_000, name: '달이 생긴 행성' },
  { min: 150_000_000, name: '고리 둘' },
  { min: 200_000_000, name: '불 켜진 행성' },
  { min: 300_000_000, name: '정거장 행성' },
  { min: 500_000_000, name: '작은 항성계' },
] as const;

export type Surface = 'clear' | 'normal' | 'warm' | 'hot';

export interface PlanetState {
  stage: number;
  netWorth: number;
  /** 다음 단계까지 0~1 (최고 단계는 1) */
  progress: number;
  /** 다음 단계까지 남은 금액 (최고 단계는 null) */
  remaining: number | null;
  surface: Surface;
  /** 예산 대비 속도 (예산이 없으면 null) */
  pace: number | null;
  /** 돈이 들어왔거나 단계가 오른 날 */
  shower: boolean;
}

export const stageOf = (netWorth: number) => STAGES.reduce((stage, s, i) => (netWorth >= s.min ? i : stage), 0);

/** 계좌별 보유 종목 평가 (asOf 시점) */
export type HoldingsAt = (asOf: string) => Map<string, number>;

/** 보관하지 않은 계좌의 asOf까지 잔액 + 보유 종목 평가 합 (자산 화면의 순자산과 같은 값) */
export function netWorthAt(accounts: Account[], transactions: Transaction[], asOf: string, holdingsAt?: HoldingsAt): number {
  const map = balances(transactions, asOf);
  const held = holdingsAt?.(asOf);
  return accounts.filter((a) => !a.archived).reduce((sum, a) => sum + (map.get(a.id) ?? 0) + (held?.get(a.id) ?? 0), 0);
}

/** 예산 있는 카테고리의 이번 달 지출 ÷ (예산 합 × 지난 날짜 비율) */
export function budgetPace(categories: Category[], transactions: Transaction[], today: string): number | null {
  const budgeted = new Map(categories.filter((c) => c.kind === 'expense' && !c.archived && (c.monthlyBudget ?? 0) > 0).map((c) => [c.id, c.monthlyBudget!]));
  if (!budgeted.size) return null;
  const month = monthOf(today);
  const spent = transactions
    .filter((t) => t.type === 'expense' && monthOf(t.date) === month && t.date <= today && t.categoryId && budgeted.has(t.categoryId))
    .reduce((sum, t) => sum + t.amount, 0);
  const total = [...budgeted.values()].reduce((a, b) => a + b, 0);
  if (spent > total) return Infinity;
  return spent / (total * (Number(today.slice(8, 10)) / lastDay(month)));
}

export function surfaceOf(pace: number | null): Surface {
  if (pace === null) return 'normal';
  if (pace < 0.9) return 'clear';
  if (pace <= 1.1) return 'normal';
  if (pace <= 1.3) return 'warm';
  return 'hot';
}

export function planetState(accounts: Account[], categories: Category[], transactions: Transaction[], today: string, holdingsAt?: HoldingsAt): PlanetState {
  const netWorth = netWorthAt(accounts, transactions, today, holdingsAt);
  const now = stageOf(netWorth);
  // 오를 때는 바로, 내릴 때는 월말 기준: 지난달 말 단계 아래로는 내려가지 않는다
  const lastMonthEnd = addDays(monthOf(today) + '-01', -1);
  const stage = Math.max(now, stageOf(netWorthAt(accounts, transactions, lastMonthEnd, holdingsAt)));
  const next = STAGES[stage + 1];
  const floor = STAGES[stage]!.min;
  const progress = !next ? 1 : floor === -Infinity ? 0 : Math.min(1, Math.max(0, (netWorth - floor) / (next.min - floor)));
  const remaining = next ? Math.max(0, next.min - netWorth) : null;
  const pace = budgetPace(categories, transactions, today);
  const cameIn = transactions.some((t) => t.date === today && ((t.type === 'income' && t.amount > 0) || (t.type === 'expense' && t.amount < 0 && t.settlementId)));
  const rose = now > stageOf(netWorthAt(accounts, transactions, addDays(today, -1), holdingsAt));
  return { stage, netWorth, progress, remaining, surface: surfaceOf(pace), pace, shower: cameIn || rose };
}

/** 시간대별 하늘: 아침 6~11시, 낮 11~17시, 저녁 17~20시, 밤 */
export type Sky = 'morning' | 'day' | 'evening' | 'night';
export const skyOf = (hour: number): Sky => (hour >= 6 && hour < 11 ? 'morning' : hour >= 11 && hour < 17 ? 'day' : hour >= 17 && hour < 20 ? 'evening' : 'night');
