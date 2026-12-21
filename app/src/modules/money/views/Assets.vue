<script setup lang="ts">
import { showToast } from 'vant';
import { computed, ref } from 'vue';
import { go } from '../../../core/router';
import { adjustmentFor } from '../domain/balance';
import { isCard, isDebt, type Account } from '../domain/types';
import { openNew } from '../editor';
import { formatWon } from '../format';
import { accounts, balanceMap, cards, emptyDraft, saveTransaction, settings, today } from '../useMoney';
import PixelIcon from '../../../core/pixel/PixelIcon.vue';

const active = computed(() => accounts.value.filter((a) => !a.archived));
const balance = (a: Account) => balanceMap.value.get(a.id) ?? 0;
const groups = computed(() => [
  { title: '입출금', items: active.value.filter((a) => a.type === 'bank') },
  { title: '카드·후불', items: active.value.filter((a) => a.type === 'credit_card' || a.type === 'postpaid') },
  { title: '예적금·증권', items: active.value.filter((a) => ['deposit', 'savings', 'brokerage'].includes(a.type)) },
  { title: '기타 자산', items: active.value.filter((a) => a.type === 'other') },
  { title: '대출', items: active.value.filter((a) => a.type === 'loan') },
].filter((g) => g.items.length));
const netWorth = computed(() => active.value.reduce((sum, a) => sum + balance(a), 0));
const cardDue = (a: Account) => cards.value.find((c) => c.account.id === a.id);

// 계좌를 누르면: 개시 잔액 입력 또는 실제 잔액 맞추기
const selected = ref<Account | null>(null);
const actual = ref('');

function openingFor(a: Account) {
  selected.value = null;
  const start = settings.value.startDate ?? today.value;
  openNew(
    emptyDraft({ type: 'opening', accountId: a.id, date: start, categoryId: null, billingMonth: isCard(a) ? start.slice(0, 7) : null }),
    isCard(a) ? `${a.name} 미결제 금액 (청구월별로 한 건씩)` : a.type === 'loan' ? `${a.name} 남은 원금` : `${a.name} 개시 잔액`,
  );
}

async function adjust() {
  const a = selected.value;
  if (!a || actual.value.trim() === '') return;
  // 카드·대출은 갚을 돈을 양수로 입력받아 음수 잔액과 비교
  const value = Number(actual.value);
  const target = isDebt(a) ? -Math.abs(value) : value;
  const delta = adjustmentFor(balance(a), target);
  selected.value = null;
  actual.value = '';
  if (delta === 0) return showToast('이미 맞아요');
  await saveTransaction(emptyDraft({ type: 'adjust', accountId: a.id, amount: delta, categoryId: null, memo: '잔액 맞춤' }));
  showToast(`${formatWon(delta)} 맞췄어요`);
}
</script>

<template>
  <section class="hero">
    <div class="hero__label">순자산</div>
    <div class="hero__value">{{ formatWon(netWorth) }}</div>
  </section>

  <van-cell-group v-for="g in groups" :key="g.title" inset :title="g.title">
    <van-cell v-for="a in g.items" :key="a.id" :title="a.name" clickable @click="selected = a">
      <template #value>
        <div>{{ formatWon(isDebt(a) ? -balance(a) || 0 : balance(a)) }}</div>
        <div v-if="cardDue(a)" class="muted">
          이번 달 {{ formatWon(cardDue(a)!.dueThisMonth) }} · 다음 달 {{ formatWon(cardDue(a)!.dueNextMonth) }}
        </div>
      </template>
    </van-cell>
  </van-cell-group>

  <div class="add">
    <van-button block @click="go('import')"><span class="btn-row"><PixelIcon name="doc" :size="14" />내역 가져오기</span></van-button>
    <van-button block @click="go('settings/accounts/new')"><span class="btn-row"><PixelIcon name="plus" :size="14" />계좌·카드 추가</span></van-button>
  </div>

  <van-dialog :show="selected !== null" :title="selected?.name" show-cancel-button confirm-button-text="잔액 맞추기" @confirm="adjust" @cancel="selected = null">
    <van-field v-model="actual" type="number" :label="selected && isDebt(selected) ? (isCard(selected) ? '실제 갚을 금액' : '남은 원금') : '실제 잔액'" placeholder="앱·통장에 보이는 금액" />
    <div class="dialog-link"><van-button size="small" plain @click="selected && openingFor(selected)">개시 잔액 입력</van-button></div>
  </van-dialog>
</template>

<style scoped>
.hero { padding: 20px 16px 8px; }
.hero__label { color: var(--van-text-color-2); font-size: 13px; }
.hero__value { font-size: 28px; font-weight: 700; margin-top: 4px; }
.muted { color: var(--van-text-color-3); font-size: 12px; }
.add { padding: 16px; display: flex; flex-direction: column; gap: 8px; }
.dialog-link { padding: 8px 16px 16px; text-align: center; }
</style>
