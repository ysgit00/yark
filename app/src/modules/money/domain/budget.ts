// 예산: 월 총예산(고정비 카테고리 제외 지출의 한도) + 카테고리별 예산(선택). 이월 없음.
// 달마다 다를 수 있다: 설정 `budget@YYYY-MM` = {"total":…, "cats":{카테고리id:금액}}.
// 그 달 값이 없으면 가장 가까운 이전 달 값을 이어 쓰고, 그것도 없으면 기본값(설정 monthlyBudget + 카테고리 monthlyBudget).

import { addMonths, lastDay, monthOf } from './dates';
import type { Category, Transaction } from './types';

export interface MonthBudget {
  total: number | null;
  /** 카테고리 id → 예산 */
  cats: Record<string, number>;
  /** 이 값을 정한 달 (기본값이면 null) */
  from: string | null;
}

export const budgetKey = (month: string) => `budget@${month}`;

export function budgetFor(settings: Record<string, string | undefined>, categories: Category[], month: string): MonthBudget {
  const from = Object.keys(settings)
    .filter((k) => k.startsWith('budget@') && k.slice(7) <= month)
    .sort()
    .pop();
  if (from) {
    try {
      const v = JSON.parse(settings[from] ?? '{}') as { total?: number | null; cats?: Record<string, number> };
      return { total: Number(v.total) || null, cats: v.cats ?? {}, from: from.slice(7) };
    } catch {
      /* 깨진 값은 무시하고 기본값 */
    }
  }
  const cats = Object.fromEntries(categories.filter((c) => (c.monthlyBudget ?? 0) > 0).map((c) => [c.id, c.monthlyBudget!]));
  return { total: Number(settings.monthlyBudget) || null, cats, from: null };
}

/** 카테고리의 monthlyBudget을 그 달 예산으로 바꾼 목록 (예산 계산·표시용) */
export function withMonthBudgets(categories: Category[], b: MonthBudget): Category[] {
  return categories.map((c) => ({ ...c, monthlyBudget: b.cats[c.id] ?? null }));
}

/** 그 달 고정비를 뺀 지출 (환불·정산으로 받은 돈은 빠진다). upTo까지만 */
export function variableSpent(transactions: Transaction[], categories: Category[], month: string, upTo?: string): number {
  const fixed = new Set(categories.filter((c) => c.fixed).map((c) => c.id));
  return transactions
    .filter((t) => t.type === 'expense' && monthOf(t.date) === month && (!upTo || t.date <= upTo) && !(t.categoryId && fixed.has(t.categoryId)))
    .reduce((sum, t) => sum + t.amount, 0);
}

export interface BudgetStatus {
  total: number;
  spent: number;
  remaining: number;
  /** 남은 돈 ÷ 오늘 포함 남은 날 */
  perDay: number;
  rate: number;
  /** 예산의 80% 이상 쓴 카테고리, 많이 쓴 순 */
  warnings: { category: Category; rate: number }[];
}

/** 총예산이 없으면 null */
export function budgetStatus(transactions: Transaction[], categories: Category[], total: number | null, today: string): BudgetStatus | null {
  if (!total || total <= 0) return null;
  const month = monthOf(today);
  const spent = variableSpent(transactions, categories, month, today);
  const remaining = total - spent;
  const daysLeft = lastDay(month) - Number(today.slice(8, 10)) + 1;
  const byCategory = new Map<string, number>();
  for (const t of transactions) {
    if (t.type === 'expense' && t.categoryId && monthOf(t.date) === month && t.date <= today) byCategory.set(t.categoryId, (byCategory.get(t.categoryId) ?? 0) + t.amount);
  }
  const warnings = categories
    .filter((c) => !c.archived && !c.fixed && (c.monthlyBudget ?? 0) > 0)
    .map((c) => ({ category: c, rate: (byCategory.get(c.id) ?? 0) / c.monthlyBudget! }))
    .filter((w) => w.rate >= 0.8)
    .sort((a, b) => b.rate - a.rate);
  return { total, spent, remaining, perDay: Math.max(0, Math.floor(remaining / daysLeft)), rate: spent / total, warnings };
}

/** 지출 속도: 쓴 돈 ÷ (총예산 × 지난 날짜 비율). 1이면 딱 맞게 쓰는 중 */
export function budgetPace(transactions: Transaction[], categories: Category[], total: number | null, today: string): number | null {
  if (!total || total <= 0) return null;
  const month = monthOf(today);
  return variableSpent(transactions, categories, month, today) / (total * (Number(today.slice(8, 10)) / lastDay(month)));
}

/** 지난달 지출로 채울 예산: 총예산과 (지출이 있던 변동비) 카테고리별, 만 원 단위 올림 */
export function suggestBudgets(transactions: Transaction[], categories: Category[], today: string): { total: number; byCategory: Map<string, number> } {
  const month = addMonths(monthOf(today), -1);
  const up = (n: number) => Math.ceil(n / 10_000) * 10_000;
  const byCategory = new Map<string, number>();
  for (const c of categories) {
    if (c.kind !== 'expense' || c.archived || c.fixed) continue;
    const spent = transactions.filter((t) => t.type === 'expense' && t.categoryId === c.id && monthOf(t.date) === month).reduce((s, t) => s + t.amount, 0);
    if (spent > 0) byCategory.set(c.id, up(spent));
  }
  return { total: up(Math.max(0, variableSpent(transactions, categories, month))), byCategory };
}
