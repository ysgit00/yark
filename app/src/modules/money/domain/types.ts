// 시트 행을 정규화한 도메인 타입. 날짜는 'YYYY-MM-DD', 월은 'YYYY-MM' 문자열, 금액은 원 단위 정수.

export type AccountType = 'bank' | 'deposit' | 'savings' | 'credit_card' | 'postpaid' | 'brokerage' | 'loan' | 'other';

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  aliases: string[];
  /** 계좌번호 (시트에만 있다) */
  number: string | null;
  /** 카드·후불: 대금 결제계좌, 페이머니: 충전계좌 */
  linkedAccountId: string | null;
  maturityDate: string | null;
  sortOrder: number;
  archived: boolean;
}

export interface Instrument {
  id: string;
  name: string;
  kind: 'check_card' | 'easy_pay';
  /** 이 수단만 적었을 때 돈이 빠져나가는 계좌 */
  accountId: string;
  aliases: string[];
  sortOrder: number;
  archived: boolean;
}

export type DayOfMonth = number | 'end';

export interface CardCycle {
  id: string;
  accountId: string;
  /** 이 청구월부터 적용 */
  fromBillingMonth: string;
  payDay: number;
  /** 마감일이 청구월 기준 몇 달 전인지 (-1 = 전월) */
  cutoffMonthOffset: number;
  cutoffDay: DayOfMonth;
}

export interface Category {
  id: string;
  kind: 'expense' | 'income';
  name: string;
  icon: string;
  keywords: string[];
  monthlyBudget: number | null;
  /** 고정비(통신·주거 등): 총예산에서 뺀다 */
  fixed?: boolean;
  sortOrder: number;
  archived: boolean;
}

export type TxType = 'expense' | 'income' | 'transfer' | 'opening' | 'adjust' | 'buy' | 'sell';

export interface Transaction {
  id: string;
  date: string;
  type: TxType;
  /** expense는 양수가 지출, 음수가 환불. opening·adjust는 잔액에 더할 값(카드 부채는 음수) */
  amount: number;
  categoryId: string | null;
  accountId: string;
  toAccountId: string | null;
  instrumentId: string | null;
  memo: string | null;
  /** 카드 청구월을 직접 지정할 때만 (개시 잔액, 카드사 처리 지연) */
  billingMonth: string | null;
  originalId: string | null;
  recurringId: string | null;
  /** 내역 가져오기로 만든 거래: 원문 행 식별자 (같은 행을 다시 가져오지 않게) */
  importKey?: string | null;
  /** 정산으로 받은 돈(음수 지출)·돌려준 돈(양수 지출)이 누구 몫인지 */
  settlementId?: string | null;
  /** 매수·매도: 종목, 수량(펀드는 좌수). amount는 원화 정산금액(수수료·세금 포함) */
  holdingId?: string | null;
  quantity?: number | null;
  /** 해외주식: 매수에 쓴 달러 예수금, 매도로 받은 달러. fx는 입력 시 환율 */
  usd?: number | null;
  fx?: number | null;
  createdAt: string;
}

/** 결제 한 건을 여럿이 나눌 때 한 사람 몫. 받은 금액·남은 금액은 settlementId로 연결된 거래에서 계산한다 */
export interface Settlement {
  id: string;
  /** 내가 결제한 원거래 */
  txId: string;
  /** 비워 두면 돈을 받아 연결할 때 입금 내역의 이름으로 채운다 */
  name: string | null;
  amount: number;
  /** 덜 받았어도 끝낸 것 */
  closed: boolean;
}

export interface Recurring {
  id: string;
  name: string;
  /** null이면 등록할 때 금액을 물어본다 */
  amount: number | null;
  dayOfMonth: DayOfMonth;
  accountId: string;
  instrumentId: string | null;
  categoryId: string | null;
  memo: string | null;
  active: boolean;
  skippedMonths: string[];
}

export const isCard = (a: Pick<Account, 'type'>) => a.type === 'credit_card' || a.type === 'postpaid';
/** 잔액이 음수로 쌓이는 빚: 카드·후불·대출. 화면에서는 갚을 금액을 양수로 보여 주고 입력받는다 */
export const isDebt = (a: Pick<Account, 'type'>) => isCard(a) || a.type === 'loan';
