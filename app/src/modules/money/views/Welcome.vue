<script setup lang="ts">
// 첫 실행 안내: 계좌가 하나도 없는 서버에 처음 연결하면 홈 대신 뜬다 (App.vue)
// 1. 시작일 → 2. 계좌·카드 (저장) → 3. 개시 잔액 (#/opening?first=1)
import { showToast } from 'vant';
import { computed, reactive, ref } from 'vue';
import { replace } from '../../../core/router';
import { ACCOUNT_TYPES } from '../../../core/schema';
import { save, uuid } from '../../../core/store';
import { buildOnboarding, validateAccounts, type AccountInput } from '../domain/onboarding';
import { isCard } from '../domain/types';
import { categories, today } from '../useMoney';

const step = ref<1 | 2>(1);
const startDate = ref(today.value);

const list = ref<AccountInput[]>([]);
const blank = (): AccountInput => ({ key: uuid(), name: '', type: 'bank', linkedKey: null, payDay: 14, cutoffMonthOffset: -1, cutoffDay: 'end' });
const draft = reactive<AccountInput>(blank());
const draftIsCard = computed(() => isCard(draft));
/** 카드 대금을 낼 수 있는 계좌: 이미 추가한 입출금 계좌 */
const payable = computed(() => list.value.filter((a) => a.type === 'bank'));
const typeLabel = (t: string) => ACCOUNT_TYPES.find((o) => o.value === t)?.label ?? t;
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

function add() {
  const item = { ...draft, name: draft.name.trim(), payDay: Number(draft.payDay) };
  const problem = validateAccounts([...list.value, item]);
  if (problem) return showToast(problem);
  list.value.push(item);
  Object.assign(draft, blank(), { linkedKey: payable.value[0]?.key ?? null });
}

function drop(key: string) {
  list.value = list.value.filter((a) => a.key !== key).map((a) => (a.linkedKey === key ? { ...a, linkedKey: null } : a));
}

const describe = (a: AccountInput) => {
  if (!isCard(a)) return typeLabel(a.type);
  const from = list.value.find((x) => x.key === a.linkedKey)?.name;
  const cutoff = `${a.cutoffMonthOffset === -1 ? '전월' : '당월'} ${a.cutoffDay === 'end' ? '말일' : a.cutoffDay + '일'} 마감`;
  return `${typeLabel(a.type)} · 매월 ${a.payDay}일 결제 · ${cutoff}${from ? ` · ${from}에서` : ''}`;
};

async function finish() {
  // 이름까지 쓰고 '추가'를 안 누른 경우도 넣어 준다
  if (draft.name.trim()) {
    const before = list.value.length;
    add();
    if (list.value.length === before) return;
  }
  const problem = validateAccounts(list.value);
  if (problem) return showToast(problem);
  const rows = buildOnboarding(startDate.value, list.value, categories.value, uuid);
  // save는 화면에 바로 반영하고 전송은 뒤에서 한다(실패하면 재시도 대기열). 계좌가 생기는 순간 이 화면은 사라지므로
  // 전송을 기다리지 않고 다음 단계로 간다. settings가 참조하는 행을 먼저 넣는다
  if (rows.categories.length) save('categories', rows.categories);
  save('accounts', rows.accounts);
  if (rows.card_cycles.length) save('card_cycles', rows.card_cycles);
  save('settings', rows.settings);
  replace('opening?first=1');
}
</script>

<template>
  <div class="welcome">
    <div class="steps">{{ step }} / 3</div>

    <template v-if="step === 1">
      <h2>언제부터 기록할까요?</h2>
      <p>이날부터의 거래를 기록하고, 마지막 단계에서 이날 아침 기준 잔액을 넣어요. 월초(1일)로 하면 카드 청구 계산이 깔끔해요.</p>
      <van-cell-group inset>
        <van-field label="시작일"><template #input><input v-model="startDate" type="date" class="native" /></template></van-field>
      </van-cell-group>
      <div class="actions"><van-button block type="primary" :disabled="!startDate" @click="step = 2">다음</van-button></div>
    </template>

    <template v-else>
      <h2>계좌와 카드</h2>
      <p>입출금 통장을 먼저 넣으면 카드의 결제 계좌로 고를 수 있어요. 체크카드·간편결제·정기 지출은 나중에 설정에서 추가해요.</p>

      <van-cell-group v-if="list.length" inset title="추가한 계좌">
        <van-cell v-for="a in list" :key="a.key" :title="a.name" :label="describe(a)" center>
          <template #value><van-button size="mini" plain @click="drop(a.key)">빼기</van-button></template>
        </van-cell>
      </van-cell-group>

      <van-cell-group inset title="새 계좌">
        <van-field v-model="draft.name" label="이름" placeholder="예: 월급통장, 신한카드" @keyup.enter="add" />
        <van-field label="유형">
          <template #input>
            <select v-model="draft.type" class="native">
              <option v-for="o in ACCOUNT_TYPES" :key="o.value" :value="o.value">{{ o.label }}</option>
            </select>
          </template>
        </van-field>
        <template v-if="draftIsCard">
          <van-field label="결제 계좌">
            <template #input>
              <select v-model="draft.linkedKey" class="native">
                <option :value="null">없음</option>
                <option v-for="a in payable" :key="a.key" :value="a.key">{{ a.name }}</option>
              </select>
            </template>
          </van-field>
          <van-field v-model="draft.payDay" label="결제일" type="digit" input-align="right"><template #extra>일</template></van-field>
          <van-field label="이용 마감">
            <template #input>
              <select v-model="draft.cutoffMonthOffset" class="native">
                <option :value="-1">결제 전월</option>
                <option :value="0">결제 당월</option>
              </select>
              <select v-model="draft.cutoffDay" class="native">
                <option value="end">말일</option>
                <option v-for="d in DAYS" :key="d" :value="d">{{ d }}일</option>
              </select>
            </template>
          </van-field>
          <div class="field-note">카드사 앱의 '이용 기간'에서 끝나는 날을 확인하세요. 예: 1/1~1/31 이용분이 2/14 결제면 결제 전월 말일.</div>
        </template>
        <div class="actions inline"><van-button block plain @click="add">목록에 추가</van-button></div>
      </van-cell-group>

      <div class="actions">
        <van-button block type="primary" @click="finish">다음</van-button>
        <van-button block plain @click="step = 1">이전</van-button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.welcome { padding: 16px 0; }
.steps { padding: 0 16px; color: var(--van-text-color-3); font-size: 12px; }
h2 { margin: 4px 16px 8px; font-size: 18px; }
p { margin: 0 16px 12px; color: var(--van-text-color-2); font-size: 13px; line-height: 1.5; }
.native { width: 100%; border: 0; background-color: transparent; font: inherit; color: inherit; text-align: right; }
.field-note { padding: 0 16px 8px; color: var(--van-text-color-3); font-size: 11px; line-height: 1.4; }
.actions { display: flex; flex-direction: column; gap: 8px; padding: 16px; }
.actions.inline { padding: 8px 16px 12px; }
</style>
