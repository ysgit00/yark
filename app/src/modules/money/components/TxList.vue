<script setup lang="ts">
import CatIcon from '../../../core/pixel/CatIcon.vue';
import type { Transaction } from '../domain/types';
import { formatDate, formatWon } from '../format';
import { accountById, categoryById, holdings, instrumentById } from '../useMoney';

const holdingName = (id: string | null | undefined) => holdings.value.find((h) => h.id === id)?.name ?? '종목';
const qtyText = (tx: Transaction) => (tx.quantity ? ` ${tx.quantity.toLocaleString('ko-KR')}${holdings.value.find((h) => h.id === tx.holdingId)?.symbol?.startsWith('FUND:') ? '좌' : '주'}` : '');

defineProps<{ items: Transaction[]; swipe?: boolean; /** 항목이 없을 때 문구 */ empty?: string }>();
const emit = defineEmits<{ edit: [tx: Transaction]; refund: [tx: Transaction]; remove: [tx: Transaction] }>();

function title(tx: Transaction) {
  if (tx.type === 'transfer') return tx.memo ?? `${accountById(tx.accountId)?.name} → ${accountById(tx.toAccountId)?.name}`;
  if (tx.type === 'opening') return `개시 잔액${tx.billingMonth ? ` (${tx.billingMonth} 청구)` : ''}`;
  if (tx.type === 'adjust') return '잔액 맞춤';
  if (tx.type === 'buy' || tx.type === 'sell') return `${tx.type === 'buy' ? '매수' : '매도'} · ${holdingName(tx.holdingId)}${qtyText(tx)}`;
  return tx.memo ?? categoryById(tx.categoryId)?.name ?? '';
}

function sub(tx: Transaction) {
  const parts = [formatDate(tx.date)];
  if (tx.type === 'transfer') parts.push('이체');
  else if (tx.type === 'buy' || tx.type === 'sell') {
    parts.push(accountById(tx.accountId)?.name ?? '?');
    if (tx.usd) parts.push(`$${tx.usd}`);
  } else {
    const cat = categoryById(tx.categoryId);
    if (cat && tx.memo) parts.push(cat.name);
    const inst = instrumentById(tx.instrumentId);
    // 수단의 기본 계좌로 나간 경우(체크카드, 페이머니)는 수단 이름만
    if (!inst || inst.accountId !== tx.accountId) parts.push(accountById(tx.accountId)?.name ?? '?');
    if (inst) parts.push(inst.name);
  }
  return parts.join(' · ');
}

const icon = (tx: Transaction) =>
  tx.type === 'transfer' ? '🔁' : tx.type === 'buy' || tx.type === 'sell' ? '🪙' : tx.type === 'opening' || tx.type === 'adjust' ? '⚖️' : (categoryById(tx.categoryId)?.icon ?? '');

const amountText = (tx: Transaction) => {
  if (tx.type === 'expense') return (tx.amount < 0 ? '+' : '-') + formatWon(Math.abs(tx.amount));
  if (tx.type === 'income' || tx.type === 'sell') return '+' + formatWon(tx.amount);
  if (tx.type === 'buy') return '-' + formatWon(tx.amount);
  return formatWon(tx.amount);
};
const amountClass = (tx: Transaction) =>
  tx.type === 'income' || (tx.type === 'expense' && tx.amount < 0) ? 'plus' : tx.type === 'expense' ? 'minus' : '';
</script>

<template>
  <div v-if="items.length === 0" class="empty px-box">{{ empty ?? '아직 기록이 없어요' }}<span class="blink">_</span></div>
  <van-cell-group v-else inset>
    <van-swipe-cell v-for="tx in items" :key="tx.id" :disabled="!swipe">
      <van-cell :title="title(tx)" :label="sub(tx)" center clickable @click="emit('edit', tx)">
        <template #icon><CatIcon :icon="icon(tx)" class="icon" /></template>
        <template #value><span :class="['amount', amountClass(tx)]">{{ amountText(tx) }}</span></template>
      </van-cell>
      <template #right>
        <van-button v-if="tx.type === 'expense' && tx.amount > 0" square type="warning" text="환불" class="swipe-btn" @click="emit('refund', tx)" />
        <van-button square type="danger" text="삭제" class="swipe-btn" @click="emit('remove', tx)" />
      </template>
    </van-swipe-cell>
  </van-cell-group>
</template>

<style scoped>
.empty { margin: 0 16px; padding: 28px 14px; text-align: center; font-size: 13px; color: var(--ink-2); }
.icon { margin-right: 12px; }
.amount { font-weight: 600; color: var(--van-text-color); white-space: nowrap; }
.amount.minus { color: var(--van-text-color); }
.amount.plus { color: var(--income); }
.swipe-btn { height: 100%; border: 0; }
/* 숨겨진 밀기 버튼이 소수점 픽셀로 1px 비치는 것 방지 */
:deep(.van-swipe-cell__right) { transform: translate3d(calc(100% + 2px), 0, 0); }
</style>
