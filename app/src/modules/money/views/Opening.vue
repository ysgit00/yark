<script setup lang="ts">
// 개시 잔액 한 번에 입력: #/opening (첫 실행 안내의 마지막 단계는 #/opening?first=1)
import { showToast } from 'vant';
import { computed, reactive, watch } from 'vue';
import { back, hashParams, replace } from '../../../core/router';
import { remove, save, uuid } from '../../../core/store';
import { editable, openingChanges, openingSlots, shownValue, type OpeningSlot } from '../domain/opening';
import { formatDate } from '../format';
import { accounts, cycles, settings, today, transactions } from '../useMoney';

const first = hashParams().get('first') === '1';
const startDate = computed(() => settings.value.startDate ?? today.value);
const slots = computed(() => openingSlots(accounts.value, cycles.value, transactions.value, startDate.value));

/** 칸 key → 입력 글자 (양수 기준). 새로 생긴 칸만 채우고 입력 중인 칸은 덮지 않는다 */
const values = reactive<Record<string, string>>({});
watch(
  slots,
  (list) => {
    for (const s of list) if (!(s.key in values)) values[s.key] = String(shownValue(s) ?? '');
  },
  { immediate: true },
);

const label = (s: OpeningSlot) => {
  if (s.billingMonth) return `${Number(s.billingMonth.slice(5))}월 결제분`;
  if (s.account.type === 'loan') return '남은 원금';
  if (s.account.type === 'brokerage') return '예수금';
  return '잔액';
};
const hint = (s: OpeningSlot) => {
  if (!editable(s)) return '여러 건이라 내역에서 고쳐 주세요';
  if (s.payDate) return `${formatDate(s.payDate)} 결제`;
  if (s.billingMonth) return '결제일 규칙이 없어요 (설정 → 결제일 규칙)';
  return '';
};

/** 계좌별로 묶어서 보여 준다 */
const groups = computed(() => {
  const map = new Map<string, OpeningSlot[]>();
  for (const s of slots.value) map.set(s.account.id, [...(map.get(s.account.id) ?? []), s]);
  return [...map.values()];
});

function submit() {
  const parsed: Record<string, number | null> = {};
  for (const s of slots.value) {
    const v = (values[s.key] ?? '').replace(/[,\s원]/g, '');
    if (v !== '' && !Number.isFinite(Number(v))) return showToast(`${s.account.name}: 숫자로 넣어 주세요`);
    parsed[s.key] = v === '' ? null : Number(v);
  }
  const { save: rows, remove: ids } = openingChanges(slots.value, parsed, startDate.value, uuid, new Date().toISOString());
  // 화면에 바로 반영되고 전송은 뒤에서 (실패하면 재시도 대기열)
  if (rows.length) save('transactions', rows);
  if (ids.length) remove('transactions', ids);
  showToast(rows.length || ids.length ? '저장했어요' : '바뀐 게 없어요');
  if (first) replace('home');
  else back(); // 설정에서 들어온다
}
</script>

<template>
  <div class="intro">
    <h2 v-if="first">마지막 단계: 시작일 잔액</h2>
    <p>
      <b>{{ formatDate(startDate) }}</b> 아침 기준 금액이에요. 카드·후불·대출은 <b>갚을 금액</b>을 양수로 넣으세요.
      비워 둔 칸은 0원으로 봐요. 나중에 설정 → 개시 잔액에서 다시 고칠 수 있어요.
    </p>
  </div>

  <van-cell-group v-for="g in groups" :key="g[0]!.account.id" inset :title="g[0]!.account.name">
    <van-field
      v-for="s in g" :key="s.key" v-model="values[s.key]" type="number" inputmode="numeric"
      placeholder="0" :disabled="!editable(s)" label-width="9em" input-align="right"
    >
      <template #label>
        <div>{{ label(s) }}</div>
        <div v-if="hint(s)" class="hint">{{ hint(s) }}</div>
      </template>
    </van-field>
  </van-cell-group>

  <div class="actions">
    <van-button block type="primary" @click="submit">{{ first ? '완료' : '저장' }}</van-button>
    <van-button v-if="first" block plain @click="replace('home')">나중에 하기</van-button>
  </div>
</template>

<style scoped>
.intro { padding: 16px 16px 0; }
.intro h2 { margin: 0 0 8px; font-size: 18px; }
.intro p { margin: 0; color: var(--van-text-color-2); font-size: 13px; line-height: 1.5; }
.hint { color: var(--van-text-color-3); font-size: 11px; line-height: 1.3; }
.actions { display: flex; flex-direction: column; gap: 8px; padding: 16px; }
</style>
