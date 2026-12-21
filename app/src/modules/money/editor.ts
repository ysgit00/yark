// 어느 화면에서든 거래 폼을 여는 공용 상태 (TxEditor.vue가 앱에 한 번 마운트됨)
import { confirmDialog } from '../../core/backLayer';
import { showToast } from 'vant';
import { shallowRef } from 'vue';
import { remove } from '../../core/store';
import type { Draft } from './domain/parser';
import type { Transaction } from './domain/types';
import { commitTransaction, settlements, today, type SplitRow } from './useMoney';

export interface Editing {
  draft: Draft;
  id?: string;
  title: string;
  after?: () => unknown;
  /** 열자마자 정산 칸으로 스크롤 */
  focusSplit?: boolean;
}

export const editing = shallowRef<Editing | null>(null);

const toDraft = ({ id: _id, createdAt: _c, ...rest }: Transaction): Draft => rest;

export const openNew = (draft: Draft, title = '거래 추가', after?: () => unknown) => (editing.value = { draft, title, after });
export const openEdit = (tx: Transaction) => (editing.value = { draft: toDraft(tx), id: tx.id, title: '거래 수정' });
/** 받을 돈에서: 원결제를 열고 정산 칸(사람별 이름·금액)으로 */
export const openSettlementEdit = (tx: Transaction) => (editing.value = { draft: toDraft(tx), id: tx.id, title: '정산 수정', focusSplit: true });
export const openRefund = (tx: Transaction) =>
  (editing.value = {
    draft: { ...toDraft(tx), amount: -tx.amount, date: today.value, originalId: tx.id, recurringId: null, importKey: null },
    title: '환불·취소 (금액 확인)',
  });

export async function submitEditing(draft: Draft, split?: SplitRow[] | null) {
  const current = editing.value;
  editing.value = null;
  if (!current) return;
  await commitTransaction(draft, current.id, split);
  await current.after?.();
  showToast('저장했어요');
}

export async function removeTx(tx: Transaction) {
  const ok = await confirmDialog({ message: '이 거래를 삭제할까요?' });
  if (!ok) return;
  await remove('transactions', [tx.id]);
  // 이 결제를 나눠 낼 사람들도 지운다 (이미 받은 돈 거래는 남는다)
  const own = settlements.value.filter((s) => s.txId === tx.id).map((s) => s.id);
  if (own.length) await remove('settlements', own);
}
