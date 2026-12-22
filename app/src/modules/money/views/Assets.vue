<script setup lang="ts">
import { closeOnBack } from '../../../core/backLayer';
import { showToast } from 'vant';
import { api } from '../../../core/api';
import { load } from '../../../core/store';
import { computed, ref } from 'vue';
import { go } from '../../../core/router';
import { adjustmentFor } from '../domain/balance';
import { holdingValue, type Holding } from '../domain/holdings';
import { isCard, isDebt, type Account } from '../domain/types';
import { openNew } from '../editor';
import { formatWon } from '../format';
import { accounts, balanceMap, cards, emptyDraft, holdingMap, holdings, positions, priceMap, saveTransaction, settings, staleList, today } from '../useMoney';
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

// 계좌를 누르면: 개시 잔액 입력 또는 실제 잔액 맞추기
const selected = ref<Account | null>(null);
async function copyNumber(n: string) {
  try {
    await navigator.clipboard.writeText(n);
    showToast('계좌번호를 복사했어요');
  } catch {
    showToast(n);
  }
}
const actual = ref('');

/** 증권 계좌에서: 그 계좌가 선택된 매수 폼 */
function tradeFor(a: Account) {
  selected.value = null;
  openNew(emptyDraft({ type: 'buy', accountId: a.id, categoryId: null }), `${a.name} 매수·매도`);
}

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

// 모바일 뒤로 가기 = 대화상자 닫기 (취소와 같음)
closeOnBack(() => selected.value !== null, () => (selected.value = null));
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
        <div v-if="cardDue(a)" class="muted">
          이번 달 {{ formatWon(cardDue(a)!.dueThisMonth) }} · 다음 달 {{ formatWon(cardDue(a)!.dueNextMonth) }}
        </div>
      </template>
    </van-cell>
  </van-cell-group>

  <div class="add">
    <van-button v-if="holdings.length" block :loading="refreshing" @click="refresh">시세 새로고침</van-button>
    <van-button block @click="go('import')"><span class="btn-row"><PixelIcon name="doc" :size="14" />내역 가져오기</span></van-button>
    <van-button block @click="go('settings/accounts/new')"><span class="btn-row"><PixelIcon name="plus" :size="14" />계좌·카드 추가</span></van-button>
    <van-button block @click="go('opening')">개시 잔액 한 번에 입력</van-button>
  </div>

  <van-dialog :show="selected !== null" :title="selected?.name" show-cancel-button confirm-button-text="잔액 맞추기" @confirm="adjust" @cancel="selected = null">
    <button v-if="selected?.number" type="button" class="acct-no" @click="copyNumber(selected.number)">
      {{ selected.number }} <span class="muted">복사</span>
    </button>
    <div v-if="selected && held(selected).length" class="held">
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
    <van-field
      v-model="actual" type="number" placeholder="앱·통장에 보이는 금액"
      :label="selected && isDebt(selected) ? (isCard(selected) ? '실제 갚을 금액' : '남은 원금') : selected && held(selected).length ? '실제 예수금' : '실제 잔액'"
    />
    <div class="dialog-link">
      <van-button v-if="selected?.type === 'brokerage'" size="small" type="primary" plain @click="tradeFor(selected)">매수·매도 기록</van-button>
      <van-button size="small" plain @click="selected && openingFor(selected)">개시 잔액 입력</van-button>
    </div>
  </van-dialog>
</template>

<style scoped>
.acct-no { display: block; width: 100%; padding: 4px 16px 10px; border: 0; background: none; font: inherit; font-size: 13px; color: var(--ink); text-align: center; }
.hero { padding: 20px 16px 8px; }
.hero__label { color: var(--van-text-color-2); font-size: 13px; }
.hero__value { font-size: 28px; font-weight: 700; margin-top: 4px; }
.muted { color: var(--van-text-color-3); font-size: 12px; }
.add { padding: 16px; display: flex; flex-direction: column; gap: 8px; }
.dialog-link { padding: 8px 16px 16px; display: flex; gap: 8px; justify-content: center; }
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
