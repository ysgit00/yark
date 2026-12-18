<script setup lang="ts">
import { computed, ref } from 'vue';
import TxList from '../components/TxList.vue';
import { addMonths } from '../domain/dates';
import { openEdit, openRefund, removeTx } from '../editor';
import { formatWon } from '../format';
import { accounts, categories, today, transactions } from '../useMoney';

const month = ref(today.value.slice(0, 7));
const accountId = ref<string | null>(null);
const categoryId = ref<string | null>(null);

const items = computed(() =>
  transactions.value.filter(
    (t) =>
      t.date.startsWith(month.value) &&
      (!accountId.value || t.accountId === accountId.value || t.toAccountId === accountId.value) &&
      (!categoryId.value || t.categoryId === categoryId.value),
  ),
);
const total = (type: 'expense' | 'income') => items.value.filter((t) => t.type === type).reduce((s, t) => s + t.amount, 0);
const label = computed(() => `${Number(month.value.slice(0, 4))}년 ${Number(month.value.slice(5))}월`);
</script>

<template>
  <div class="month">
    <van-button icon="arrow-left" size="small" plain @click="month = addMonths(month, -1)" />
    <span class="month__label">{{ label }}</span>
    <van-button icon="arrow" size="small" plain @click="month = addMonths(month, 1)" />
  </div>

  <div class="filters">
    <select v-model="accountId">
      <option :value="null">모든 계좌</option>
      <option v-for="a in accounts" :key="a.id" :value="a.id">{{ a.name }}</option>
    </select>
    <select v-model="categoryId">
      <option :value="null">모든 카테고리</option>
      <option v-for="c in categories" :key="c.id" :value="c.id">{{ c.icon }} {{ c.name }}</option>
    </select>
  </div>

  <div class="totals">
    <span>지출 {{ formatWon(total('expense')) }}</span>
    <span>수입 {{ formatWon(total('income')) }}</span>
  </div>

  <TxList :items="items" swipe @edit="openEdit" @refund="openRefund" @remove="removeTx" />
</template>

<style scoped>
.month { display: flex; align-items: center; justify-content: center; gap: 16px; padding: 12px; }
.month__label { font-weight: 600; min-width: 100px; text-align: center; }
.filters { display: flex; gap: 8px; padding: 0 16px 8px; }
.filters select { flex: 1; padding: 6px; border: 1px solid #ddd; border-radius: 6px; background: #fff; font: inherit; }
.totals { display: flex; justify-content: space-between; padding: 4px 20px 12px; color: var(--van-text-color-2); font-size: 14px; }
</style>
