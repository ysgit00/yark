<script setup lang="ts">
import { closeOnBack } from '../../../core/backLayer';
import { showToast } from 'vant';
import { api } from '../../../core/api';
import { load } from '../../../core/store';
import { computed, ref } from 'vue';
import { go, replace } from '../../../core/router';
import { adjustmentFor } from '../domain/balance';
import { holdingValue, type Holding } from '../domain/holdings';
import { isCard, isDebt, type Account } from '../domain/types';
import { openNew } from '../editor';
import { formatWon } from '../format';
import { accounts, balanceMap, cards, emptyDraft, holdingMap, holdings, newCyclePath, positions, priceMap, saveTransaction, staleList, today } from '../useMoney';
import PixelIcon from '../../../core/pixel/PixelIcon.vue';

const active = computed(() => accounts.value.filter((a) => !a.archived));
/** 원장 잔액 (증권 계좌는 예수금) */
const balance = (a: Account) => balanceMap.value.get(a.id) ?? 0;
/** 예수금 + 보유 종목 평가 */
const total = (a: Account) => balance(a) + (holdingMap.value.get(a.id) ?? 0);
/** 매매를 반영한 보유 종목 (보유 수량이 0이 된 종목은 숨긴다) */
const held = (a: Account) =>
  positions.value.map((p) => p.holding).filter((h) => h.accountId === a.id && !h.archived && (h.quantity !== 0 || !h.symbol));
/** 스냅샷 이후 판 종목의 실현 손익 합 (모르는 종목은 뺀다) */
const realized = (a: Account) =>
  positions.value.filter((p) => p.holding.accountId === a.id).reduce((sum, p) => sum + (p.realized ?? 0), 0);
const valueOf = (h: Holding) => holdingValue(h, priceMap.value, today.value, today.value);
/** 매입 총액을 아는 종목만으로 낸 손익 */
function gain(list: Holding[]) {
  let cost = 0;
  let value = 0;
  for (const h of list) {
    const v = valueOf(h);
    if (h.costBasis && v !== null) {
      cost += h.costBasis;
      value += v;
    }
  }
  return cost ? { amount: value - cost, rate: (value - cost) / cost } : null;
}
const signed = (n: number) => (n > 0 ? '+' : '') + formatWon(n);
const pct = (r: number) => `${r > 0 ? '+' : ''}${(r * 100).toFixed(1)}%`;

const refreshing = ref(false);
async function refresh() {
  refreshing.value = true;
  try {
    const r = await api.refreshPrices();
    await load();
    showToast(r.errors.length ? `시세 ${r.updated}개 받음, ${r.errors.length}개 실패` : `시세 ${r.updated}개 받았어요`);
  } catch (e) {
    showToast(`시세를 못 받았어요: ${(e as Error).message}`);
  } finally {
    refreshing.value = false;
  }
}
const groups = computed(() => [
  { title: '입출금', items: active.value.filter((a) => a.type === 'bank') },
  { title: '카드·후불', items: active.value.filter((a) => a.type === 'credit_card' || a.type === 'postpaid') },
  { title: '예적금·증권', items: active.value.filter((a) => ['deposit', 'savings', 'brokerage'].includes(a.type)) },
  { title: '기타 자산', items: active.value.filter((a) => a.type === 'other') },
  { title: '대출', items: active.value.filter((a) => a.type === 'loan') },
].filter((g) => g.items.length));
const netWorth = computed(() => active.value.reduce((sum, a) => sum + total(a), 0));
const cardDue = (a: Account) => cards.value.find((c) => c.account.id === a.id);
const noCycle = (a: Account) => cardDue(a)?.unscheduled != null;

// 계좌를 누르면 정보만 보여 주고, 고치는 일은 버튼을 눌러야 시작한다
const selected = ref<Account | null>(null);
async function copyNumber(n: string) {
  try {
    await navigator.clipboard.writeText(n);
    showToast('계좌번호를 복사했어요');
  } catch {
    showToast(n);
  }
}
/** 화면에 보이는 금액: 빚은 갚을 돈을 양수로 */
const shown = (a: Account, value: number) => (isDebt(a) ? -value || 0 : value);
const balanceLabel = (a: Account) => (isCard(a) ? '갚을 금액' : a.type === 'loan' ? '남은 원금' : held(a).length ? '예수금' : '잔액');

/** 정보 수정: 계좌 창의 기록 자리에 수정 화면을 넣어, 뒤로 가기 한 번(저장도 같음)이면 자산 탭으로 돌아온다 */
const editInfo = (a: Account) => replace(`settings/accounts/${a.id}`);

const adjusting = ref(false);
const actual = ref('');
function startAdjust() {
  actual.value = '';
  adjusting.value = true;
}
/** 입력한 실제 금액과의 차이. 카드·대출은 갚을 돈을 양수로 입력받아 음수 잔액과 비교 */
const adjustment = computed(() => {
  const a = selected.value;
  const text = String(actual.value).trim();
  if (!a || text === '' || !Number.isFinite(Number(text))) return null;
  const target = isDebt(a) ? -Math.abs(Number(text)) : Number(text);
  return { target, delta: adjustmentFor(balance(a), target) };
});
function closeAccount() {
  adjusting.value = false;
  selected.value = null;
}

/** 증권 계좌에서: 그 계좌가 선택된 매수 폼 */
function tradeFor(a: Account) {
  selected.value = null;
  openNew(emptyDraft({ type: 'buy', accountId: a.id, categoryId: null }), `${a.name} 매수·매도`);
}

async function adjust() {
  const a = selected.value;
  const delta = adjustment.value?.delta;
  if (!a || delta === undefined) return;
  closeAccount();
  if (delta === 0) return showToast('이미 맞아요');
  await saveTransaction(emptyDraft({ type: 'adjust', accountId: a.id, amount: delta, categoryId: null, memo: '잔액 맞춤' }));
  showToast(`${signed(isDebt(a) ? -delta : delta)} 맞췄어요`);
}

// 모바일 뒤로 가기: 금액 입력 → 계좌 정보 → 닫힘
closeOnBack(() => selected.value !== null, closeAccount);
closeOnBack(() => adjusting.value, () => (adjusting.value = false));
</script>

<template>
  <section class="hero">
    <div class="hero__label">순자산</div>
    <div class="hero__value">{{ formatWon(netWorth) }}</div>
  </section>

  <div v-if="staleList.length" class="stale px-box" role="status">
    시세가 며칠째 안 들어온 종목: {{ staleList.map((h) => h.name).join(', ') }}
  </div>

  <van-cell-group v-for="g in groups" :key="g.title" inset :title="g.title">
    <van-cell v-for="a in g.items" :key="a.id" :title="a.name" clickable @click="selected = a">
      <template #value>
        <div>{{ formatWon(isDebt(a) ? -balance(a) || 0 : total(a)) }}</div>
        <div v-if="held(a).length" class="muted">
          예수금 {{ formatWon(balance(a)) }}<template v-if="gain(held(a))">
            · <span :class="gain(held(a))!.amount >= 0 ? 'up' : 'down'">{{ pct(gain(held(a))!.rate) }}</span></template>
        </div>
        <div v-if="noCycle(a)" class="down small">결제일 규칙이 없어요</div>
        <div v-else-if="cardDue(a)" class="muted">
          이번 달 {{ formatWon(cardDue(a)!.dueThisMonth) }} · 다음 달 {{ formatWon(cardDue(a)!.dueNextMonth) }}
        </div>
      </template>
    </van-cell>
  </van-cell-group>

  <div class="add">
    <van-button v-if="holdings.length" block :loading="refreshing" @click="refresh">시세 새로고침</van-button>
    <van-button block @click="go('import')"><span class="btn-row"><PixelIcon name="doc" :size="14" />내역 가져오기</span></van-button>
    <van-button block @click="go('settings/accounts/new')"><span class="btn-row"><PixelIcon name="plus" :size="14" />계좌·카드 추가</span></van-button>
  </div>

  <van-dialog
    :show="selected !== null" :title="selected?.name"
    :show-cancel-button="adjusting" :confirm-button-text="adjusting ? '맞추기' : '닫기'" :confirm-button-disabled="adjusting && !adjustment"
    @confirm="adjusting ? adjust() : closeAccount()" @cancel="adjusting = false"
  >
    <template v-if="selected && !adjusting">
      <button v-if="selected.number" type="button" class="acct-no" @click="copyNumber(selected.number)">
        {{ selected.number }} <span class="muted">복사</span>
      </button>
      <div v-if="held(selected).length" class="held">
        <div v-for="h in held(selected)" :key="h.id" class="held__row">
          <span class="held__name">{{ h.name }}</span>
          <span class="held__value">
            {{ valueOf(h) === null ? '시세 없음' : formatWon(valueOf(h)!) }}
            <span v-if="h.costBasis && valueOf(h) !== null" :class="['held__gain', valueOf(h)! >= h.costBasis ? 'up' : 'down']">
              {{ pct((valueOf(h)! - h.costBasis) / h.costBasis) }}
            </span>
          </span>
        </div>
        <div v-if="gain(held(selected))" class="held__row held__sum">
          <span>평가 손익</span><span :class="gain(held(selected))!.amount >= 0 ? 'up' : 'down'">{{ signed(gain(held(selected))!.amount) }}</span>
        </div>
        <div v-if="realized(selected)" class="held__row held__sum">
          <span>실현 손익</span><span :class="realized(selected) >= 0 ? 'up' : 'down'">{{ signed(realized(selected)) }}</span>
        </div>
      </div>
      <div class="balance">
        <div class="balance__row"><span>{{ balanceLabel(selected) }}</span><b>{{ formatWon(shown(selected, balance(selected))) }}</b></div>
        <div v-if="held(selected).length" class="balance__row"><span>평가 합계</span><b>{{ formatWon(total(selected)) }}</b></div>
      </div>
      <div class="dialog-actions">
        <van-button v-if="selected.type === 'brokerage'" size="small" type="primary" class="wide" @click="tradeFor(selected)">매수·매도 기록</van-button>
        <van-button v-if="noCycle(selected)" size="small" type="primary" class="wide" @click="replace(newCyclePath(selected.id))">결제일 규칙 추가</van-button>
        <van-button size="small" @click="startAdjust">잔액 맞추기</van-button>
        <van-button size="small" @click="editInfo(selected)">정보 수정</van-button>
      </div>
    </template>
    <template v-else-if="selected">
      <van-field v-model="actual" type="number" autofocus label-width="auto" placeholder="앱·통장에 보이는 금액" :label="`실제 ${balanceLabel(selected)}`" />
      <div class="preview" role="status">
        <template v-if="adjustment">
          {{ formatWon(shown(selected, balance(selected))) }} → {{ formatWon(shown(selected, adjustment.target)) }}
          <div>{{ adjustment.delta === 0 ? '이미 맞아요' : `차이 ${signed(shown(selected, adjustment.delta))}` }}</div>
        </template>
        <template v-else>지금 {{ formatWon(shown(selected, balance(selected))) }}</template>
      </div>
    </template>
  </van-dialog>
</template>

<style scoped>
.acct-no { display: block; width: 100%; padding: 4px 16px 10px; border: 0; background: none; font: inherit; font-size: 13px; color: var(--ink); text-align: center; }
.hero { padding: 20px 16px 8px; }
.hero__label { color: var(--van-text-color-2); font-size: 13px; }
.hero__value { font-size: 28px; font-weight: 700; margin-top: 4px; }
.muted { color: var(--van-text-color-3); font-size: 12px; }
.small { font-size: 12px; }
.add { padding: 16px; display: flex; flex-direction: column; gap: 8px; }
.balance { padding: 0 16px; font-size: 13px; }
.balance__row { display: flex; justify-content: space-between; padding: 4px 0; }
.dialog-actions { padding: 12px 16px 16px; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.dialog-actions .wide { grid-column: 1 / -1; }
.preview { padding: 8px 16px 16px; font-size: 13px; line-height: 1.6; text-align: center; color: var(--van-text-color-2); }
.stale { margin: 8px 16px 0; padding: 10px 12px; font-size: 12px; color: var(--pink-dark); }
.up { color: var(--income); }
.down { color: var(--pink-dark); }
.held { max-height: 40vh; overflow-y: auto; padding: 0 16px 8px; font-size: 12px; }
.held__row { display: flex; justify-content: space-between; gap: 8px; padding: 5px 0; border-bottom: 2px dotted var(--line); }
.held__name { flex: 1; min-width: 0; }
.held__value { text-align: right; white-space: nowrap; }
.held__gain { margin-left: 4px; }
.held__sum { border-bottom: 0; }
</style>
