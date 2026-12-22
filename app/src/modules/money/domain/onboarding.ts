// 첫 실행 안내에서 입력받은 것 → 저장할 행들. 화면과 떼어 두어 테스트한다

import { DEFAULT_CATEGORIES, DEFAULT_EXPENSE_CATEGORY } from '../defaults';
import { monthOf } from './dates';
import { isCard, type Account, type AccountType, type CardCycle, type Category, type DayOfMonth } from './types';

export interface AccountInput {
  /** 화면에서 행을 구분하는 임시 키 (결제 계좌 고르기에 쓴다) */
  key: string;
  name: string;
  type: AccountType;
  /** 카드·후불: 대금이 빠져나가는 계좌의 key */
  linkedKey: string | null;
  payDay: number;
  /** 마감일이 결제월 기준 몇 달 전인지 (-1 = 전월) */
  cutoffMonthOffset: number;
  cutoffDay: DayOfMonth;
}

export interface OnboardingRows {
  accounts: Account[];
  card_cycles: CardCycle[];
  categories: Category[];
  settings: { id: string; value: string }[];
}

/** 입력 검사. 문제가 있으면 사용자에게 보여 줄 문장, 없으면 null */
export function validateAccounts(inputs: AccountInput[]): string | null {
  if (inputs.length === 0) return '계좌를 하나 이상 추가해 주세요';
  const names = new Set<string>();
  for (const a of inputs) {
    if (!a.name.trim()) return '이름이 빈 계좌가 있어요';
    if (names.has(a.name.trim())) return `'${a.name}' 이름이 겹쳐요`;
    names.add(a.name.trim());
    if (isCard(a)) {
      if (!Number.isInteger(a.payDay) || a.payDay < 1 || a.payDay > 31) return `${a.name}: 결제일은 1~31일이에요`;
      if (a.cutoffDay !== 'end' && (!Number.isInteger(a.cutoffDay) || a.cutoffDay < 1 || a.cutoffDay > 31)) return `${a.name}: 마감일은 1~31일 또는 말일이에요`;
    }
  }
  return null;
}

/**
 * existingCategories가 있으면 카테고리는 새로 만들지 않는다 (시트에서 직접 넣었거나 seed로 넣은 경우).
 * 채팅 기본 계좌는 첫 입출금 계좌, 없으면 첫 계좌.
 */
export function buildOnboarding(
  startDate: string,
  inputs: AccountInput[],
  existingCategories: Category[],
  uuid: () => string,
): OnboardingRows {
  const ids = new Map(inputs.map((a) => [a.key, uuid()]));
  const accounts: Account[] = inputs.map((a, i) => ({
    id: ids.get(a.key)!,
    name: a.name.trim(),
    type: a.type,
    aliases: [],
    number: null,
    linkedAccountId: isCard(a) && a.linkedKey ? (ids.get(a.linkedKey) ?? null) : null,
    maturityDate: null,
    sortOrder: i + 1,
    archived: false,
  }));

  const card_cycles: CardCycle[] = inputs.filter(isCard).map((a) => ({
    id: uuid(),
    accountId: ids.get(a.key)!,
    fromBillingMonth: monthOf(startDate),
    payDay: a.payDay,
    cutoffMonthOffset: a.cutoffMonthOffset,
    cutoffDay: a.cutoffDay,
  }));

  const categories: Category[] = existingCategories.length
    ? []
    : DEFAULT_CATEGORIES.map(([kind, name, icon, keywords], i) => ({
        id: uuid(),
        kind,
        name,
        icon,
        keywords: keywords ? keywords.split(',') : [],
        monthlyBudget: null,
        sortOrder: i + 1,
        archived: false,
      }));
  const fallback = [...existingCategories, ...categories].find((c) => c.kind === 'expense' && c.name === DEFAULT_EXPENSE_CATEGORY);

  const defaultAccount = accounts.find((a) => a.type === 'bank') ?? accounts[0]!;
  const settings = [
    { id: 'startDate', value: startDate },
    { id: 'defaultAccountId', value: defaultAccount.id },
    ...(fallback ? [{ id: 'defaultExpenseCategoryId', value: fallback.id }] : []),
  ];

  return { accounts, card_cycles, categories, settings };
}
