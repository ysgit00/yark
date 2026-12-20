<script setup lang="ts">
// 거래 입력·수정 폼. 채팅 파싱 결과, 제안 카드, 내역 수정이 모두 이 폼을 거친다.
import { computed, reactive, ref } from 'vue';
import type { Draft } from '../domain/parser';
import { accounts, categories, instruments, isCardAccount, isDebtAccount } from '../useMoney';

const props = defineProps<{ draft: Draft; title?: string }>();
const emit = defineEmits<{ save: [draft: Draft]; cancel: [] }>();

// 카드의 개시 잔액은 저장값이 음수(갚을 돈)지만 입력은 양수로 받는다
const flip = (d: Draft) => d.type === 'opening' && isDebtAccount(d.accountId);
const form = reactive<Draft>({ ...props.draft });
const initial = flip(props.draft) ? -props.draft.amount : props.draft.amount;
const amount = ref(initial ? String(initial) : ''); // 0이면 비워 두고 바로 입력

const TYPES = [
  ['expense', '지출'],
  ['income', '수입'],
  ['transfer', '이체'],
  ['opening', '개시 잔액'],
] as const;

const activeAccounts = computed(() => accounts.value.filter((a) => !a.archived || a.id === form.accountId));
const kindCategories = computed(() =>
  categories.value.filter((c) => c.kind === (form.type === 'income' ? 'income' : 'expense') && (!c.archived || c.id === form.categoryId)),
);
const hasCategory = computed(() => form.type === 'expense' || form.type === 'income');
const amountLabel = computed(() =>
  flip(form) ? '갚을 금액' : '금액',
);

function submit() {
  const value = Math.round(Number(amount.value));
  if (!value || !form.accountId) return;
  if (form.type === 'transfer' && (!form.toAccountId || form.toAccountId === form.accountId)) return;
  const out: Draft = {
    ...form,
    amount: flip(form) ? -Math.abs(value) : value,
    categoryId: hasCategory.value ? form.categoryId : null,
    toAccountId: form.type === 'transfer' ? form.toAccountId : null,
    memo: form.memo?.trim() || null,
    billingMonth: form.billingMonth || null,
  };
  emit('save', out);
}
</script>

<template>
  <div class="tx-form">
    <div class="tx-form__title">{{ title ?? '거래' }}</div>
    <van-radio-group v-model="form.type" direction="horizontal" class="tx-form__types">
      <van-radio v-for="[value, label] in TYPES" :key="value" :name="value">{{ label }}</van-radio>
    </van-radio-group>

    <van-cell-group inset>
      <van-field v-model="amount" type="number" :label="amountLabel" placeholder="0" input-align="right" />
      <van-field label="날짜">
        <template #input><input v-model="form.date" type="date" class="native" /></template>
      </van-field>
      <van-field :label="form.type === 'transfer' ? '보내는 계좌' : '계좌'">
        <template #input>
          <select v-model="form.accountId" class="native">
            <option v-for="a in activeAccounts" :key="a.id" :value="a.id">{{ a.name }}</option>
          </select>
        </template>
      </van-field>
      <van-field v-if="form.type === 'transfer'" label="받는 계좌">
        <template #input>
          <select v-model="form.toAccountId" class="native">
            <option :value="null">선택</option>
            <option v-for="a in activeAccounts" :key="a.id" :value="a.id">{{ a.name }}</option>
          </select>
        </template>
      </van-field>
      <van-field v-if="hasCategory" label="카테고리">
        <template #input>
          <select v-model="form.categoryId" class="native">
            <option :value="null">없음</option>
            <option v-for="c in kindCategories" :key="c.id" :value="c.id">{{ c.icon }} {{ c.name }}</option>
          </select>
        </template>
      </van-field>
      <van-field v-if="form.type === 'expense'" label="결제수단">
        <template #input>
          <select v-model="form.instrumentId" class="native">
            <option :value="null">없음</option>
            <option v-for="i in instruments" :key="i.id" :value="i.id">{{ i.name }}</option>
          </select>
        </template>
      </van-field>
      <van-field :model-value="form.memo ?? ''" label="메모" placeholder="내용" @update:model-value="form.memo = $event" />
      <van-field v-if="isCardAccount(form.accountId)" label="청구월 지정">
        <template #input><input v-model="form.billingMonth" type="month" class="native" /></template>
      </van-field>
    </van-cell-group>

    <div class="tx-form__actions">
      <van-button block @click="emit('cancel')">취소</van-button>
      <van-button block type="primary" @click="submit">저장</van-button>
    </div>
  </div>
</template>

<style scoped>
.tx-form { padding: 16px 0 24px; }
.tx-form__title { font-weight: 600; font-size: 16px; padding: 0 16px 12px; }
.tx-form__types { padding: 0 16px 12px; gap: 8px 0; flex-wrap: wrap; }
.tx-form__actions { display: flex; gap: 12px; padding: 16px; }
.native { width: 100%; border: 0; background: transparent; font: inherit; color: inherit; text-align: right; }
</style>
