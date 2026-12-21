<script setup lang="ts">
import CatIcon from '../../../core/pixel/CatIcon.vue';
// 거래 입력·수정 폼. 직접 입력, 채팅 파싱 결과 확인, 제안 카드, 내역 수정, 가져오기 수정이 모두 이 폼을 거친다.
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
import { showToast } from 'vant';
import { save, uuid } from '../../../core/store';
import { estimateUnits, FX_USD, isUsSymbol, type Holding } from '../domain/holdings';
import type { Draft } from '../domain/parser';
import { linkToSettlement, settlementLabel, splitEvenly } from '../domain/settlement';
import { formatWon } from '../format';
import {
  accounts, categories, holdings, instruments, isCardAccount, isDebtAccount, openSettlements, priceMap, settlementStatusList, settlements,
  type SplitRow,
} from '../useMoney';

const props = withDefaults(
  defineProps<{
    draft: Draft;
    title?: string;
    /** 수정 중인 거래 id (기존 정산 대상을 불러온다) */
    txId?: string;
    /** 채팅에서 'N명'으로 시작한 정산 인원 */
    split?: number;
    /** 가져오기에서는 정산 나누기를 숨긴다 (들어온 돈 연결은 된다) */
    allowSplit?: boolean;
    /** 열자마자 정산 칸으로 스크롤 */
    focusSplit?: boolean;
  }>(),
  { allowSplit: true },
);
const emit = defineEmits<{ save: [draft: Draft, split: SplitRow[] | null | undefined]; cancel: [] }>();

// 카드·대출의 개시 잔액은 저장값이 음수(갚을 돈)지만 입력은 양수로 받는다
const flip = (d: Draft) => d.type === 'opening' && isDebtAccount(d.accountId);
// 정산으로 받은 돈(음수 지출)은 '수입 + 정산 연결'로 보여 준다
const linkedIn = !!props.draft.settlementId && props.draft.type === 'expense' && props.draft.amount < 0;
const form = reactive<Draft>({ ...props.draft, ...(linkedIn && { type: 'income' as const }) });
const initial = flip(props.draft) || linkedIn ? -props.draft.amount : props.draft.amount;
const amount = ref(initial ? String(initial) : ''); // 0이면 비워 두고 바로 입력
const value = computed(() => Math.round(Number(amount.value)) || 0);

const brokerages = computed(() => accounts.value.filter((a) => a.type === 'brokerage' && (!a.archived || a.id === form.accountId)));
// 첫 줄: 지출·수입·이체·투자. 투자를 고르면 아래에 매수·매도 (매매는 드물어서 한 단계 안쪽에)
const TYPES = computed(() => [
  ['expense', '지출'],
  ['income', '수입'],
  ['transfer', '이체'],
  ...(brokerages.value.length ? [['trade', '투자'] as const] : []),
  ...(props.draft.type === 'opening' ? [['opening', '개시 잔액'] as const] : []),
] as const);
const isTrade = computed(() => form.type === 'buy' || form.type === 'sell');
const typeOn = (v: string) => (v === 'trade' ? isTrade.value : form.type === v);
function pickType(v: string) {
  if (v !== 'trade') form.type = v as Draft['type'];
  else if (!isTrade.value) form.type = 'buy';
}

const activeAccounts = computed(() =>
  isTrade.value ? brokerages.value : accounts.value.filter((a) => !a.archived || a.id === form.accountId));

// ── 매수·매도: 종목, 수량, 달러 ──
const NEW = '__new';
const holdingId = ref<string | null>(props.draft.holdingId ?? null);
const accountHoldings = computed(() => holdings.value.filter((h) => h.accountId === form.accountId && (!h.archived || h.id === holdingId.value)));
const holding = computed(() => holdings.value.find((h) => h.id === holdingId.value));
const newName = ref('');
const newSymbol = ref('');
const qty = ref(props.draft.quantity ? String(props.draft.quantity) : '');
const usd = ref(props.draft.usd ? String(props.draft.usd) : '');
const isFund = computed(() => !!holding.value?.symbol?.startsWith('FUND:'));
/** 종목코드 입력: 6자리 → 국내(KRX:), 12자리 K… → 펀드(FUND:), 나머지는 그대로(AAPL, NYSE:MO) */
function toSymbol(code: string): string | null {
  const c = code.trim().toUpperCase();
  if (!c) return null;
  if (c.includes(':')) return c;
  if (/^[0-9][0-9A-Z]{5}$/.test(c)) return `KRX:${c}`;
  if (/^K[0-9A-Z]{11}$/.test(c)) return `FUND:${c}`;
  return c;
}
const tradeSymbol = computed(() => (holdingId.value === NEW ? toSymbol(newSymbol.value) : (holding.value?.symbol ?? null)));
const showUsd = computed(() => {
  const sym = tradeSymbol.value;
  return isTrade.value && (isUsSymbol(sym) || priceMap.value.get(sym ?? '')?.currency === 'USD' || /^[A-Z.]{1,5}$/.test(sym ?? ''));
});
watch(() => [form.type, form.accountId], () => {
  if (!isTrade.value) return;
  if (!brokerages.value.some((a) => a.id === form.accountId)) form.accountId = brokerages.value[0]?.id ?? form.accountId;
  if (holdingId.value !== NEW && !accountHoldings.value.some((h) => h.id === holdingId.value)) holdingId.value = accountHoldings.value[0]?.id ?? NEW;
}, { immediate: true });
const kindCategories = computed(() =>
  categories.value.filter((c) => c.kind === (form.type === 'income' ? 'income' : 'expense') && (!c.archived || c.id === form.categoryId)),
);
const hasCategory = computed(() => (form.type === 'expense' || form.type === 'income') && !linkId.value);
const amountLabel = computed(() =>
  flip(form) ? '갚을 금액' : form.type === 'income' ? '받은 금액' : form.type === 'buy' ? '원화 금액' : form.type === 'sell' ? '받은 원화' : '금액');

// 수입·지출 유형이 바뀌면 그 유형의 카테고리로
watch(() => form.type, () => {
  if (hasCategory.value && !kindCategories.value.some((c) => c.id === form.categoryId)) form.categoryId = kindCategories.value[0]?.id ?? null;
});

// ── 정산 연결: 받은 돈(수입) 또는 돌려준 돈(지출)을 어느 사람 몫으로 ──
const linkId = ref<string | null>(props.draft.settlementId ?? null);
const linkOptions = computed(() => {
  const list = settlementStatusList.value.filter((s) => s.original && (openSettlements.value.includes(s) || s.settlement.id === linkId.value));
  return list.map((s) => ({
    id: s.settlement.id,
    label: `${settlementLabel(s.settlement, settlements.value)} · ${s.original!.memo ?? ''} · 남은 ${formatWon(s.remaining)}`,
  }));
});
const showLink = computed(() => (form.type === 'income' || form.type === 'expense') && linkOptions.value.length > 0 && !splitOn.value);

// ── 정산 나누기: 내가 결제한 것을 여럿이 나눠 낼 때 ──
const existing = props.txId ? settlements.value.filter((s) => s.txId === props.txId) : [];
const splitOn = ref(existing.length > 0 || (props.split ?? 0) >= 2);
const people = ref(existing.length ? existing.length + 1 : Math.max(2, props.split ?? 2));
const others = reactive<{ id?: string; name: string; amount: string }[]>(
  existing.map((s) => ({ id: s.id, name: s.name ?? '', amount: String(s.amount) })),
);
let amountsTouched = existing.length > 0;
const showSplit = computed(() => props.allowSplit && form.type === 'expense' && !linkId.value && value.value > 0);
const myShare = computed(() => value.value - others.reduce((sum, o) => sum + (Number(o.amount) || 0), 0));

function resplit() {
  const shares = splitEvenly(value.value, people.value);
  while (others.length < shares.length) others.push({ name: '', amount: '' });
  others.splice(shares.length);
  if (!amountsTouched) shares.forEach((v, i) => (others[i]!.amount = String(v)));
}
watch([people, value, splitOn], () => splitOn.value && resplit(), { immediate: true });
function evenly() {
  amountsTouched = false;
  resplit();
}

// 금액이 비어 있으면 열리자마자 숫자 키패드
const amountInput = ref<HTMLInputElement>();
const splitEl = ref<{ $el: HTMLElement }>();
onMounted(() => {
  if (!amount.value) nextTick(() => amountInput.value?.focus());
  else if (props.focusSplit) nextTick(() => splitEl.value?.$el.scrollIntoView({ block: 'center' }));
});

/** 매수·매도 칸 → 거래 필드. 새 종목이면 holdings에 만든다. 못 채우면 null */
async function tradeFields(): Promise<Pick<Draft, 'holdingId' | 'quantity' | 'usd' | 'fx'> | null> {
  const dollars = showUsd.value ? Number(usd.value) || 0 : 0;
  if (!value.value && !dollars) return null;
  let h: Holding | undefined = holding.value;
  if (holdingId.value === NEW) {
    if (!newName.value.trim()) return showToast('종목 이름을 입력하세요'), null;
    h = {
      id: uuid(), accountId: form.accountId, name: newName.value.trim(), symbol: tradeSymbol.value, quantity: 0, costBasis: 0,
      manualValue: null, since: form.date, valuedAt: null, sortOrder: holdings.value.length, archived: false,
    };
  }
  if (!h) return showToast('종목을 고르세요'), null;
  const krw = value.value + Math.round(dollars * (priceMap.value.get(FX_USD)?.price ?? 0));
  // 펀드는 금액만 넣으면 최신 기준가로 좌수 추정. 주식은 수량이 있어야 한다
  const quantity = Number(qty.value) || (form.type === 'buy' ? estimateUnits(h, priceMap.value, krw) : null);
  if (!quantity && h.symbol && !h.symbol.startsWith('FUND:')) return showToast('수량을 입력하세요'), null;
  const fx = dollars ? (props.draft.fx ?? priceMap.value.get(FX_USD)?.price ?? null) : null;
  if (holdingId.value === NEW) await save('holdings', [h]);
  return { holdingId: h.id, quantity: quantity || null, usd: dollars || null, fx };
}

async function submit() {
  if (!form.accountId) return;
  const trade = isTrade.value ? await tradeFields() : { holdingId: null, quantity: null, usd: null, fx: null };
  if (!trade || (!isTrade.value && !value.value)) return;
  if (form.type === 'transfer' && (!form.toAccountId || form.toAccountId === form.accountId)) return;
  let out: Draft = {
    ...form,
    ...trade,
    amount: flip(form) ? -Math.abs(value.value) : value.value,
    categoryId: form.type === 'expense' || form.type === 'income' ? form.categoryId : null,
    toAccountId: form.type === 'transfer' ? form.toAccountId : null,
    instrumentId: form.type === 'expense' ? form.instrumentId : null,
    memo: form.memo?.trim() || null,
    billingMonth: form.billingMonth || null,
    settlementId: null,
    // 정산 연결을 풀면 원거래 연결도 푼다
    originalId: props.draft.settlementId ? null : form.originalId,
  };
  const status = showLink.value && linkId.value ? settlementStatusList.value.find((s) => s.settlement.id === linkId.value) : undefined;
  if (status) out = linkToSettlement(out, status, form.type === 'income' ? value.value : -value.value);

  let split: SplitRow[] | null | undefined;
  if (showSplit.value && splitOn.value) {
    split = others.map((o) => ({ id: o.id, name: o.name.trim() || null, amount: Math.round(Number(o.amount)) || 0 }));
  } else if (props.allowSplit && existing.length) split = null;
  emit('save', out, split);
}
</script>

<template>
  <div class="tx-form">
    <div class="tx-form__title">{{ title ?? '거래' }}</div>
    <div class="types">
      <button
        v-for="[v, label] in TYPES" :key="v" type="button" class="types__btn" :class="{ on: typeOn(v) }"
        @click="pickType(v)"
      >{{ label }}</button>
    </div>
    <!-- 창 탭: 고른 유형 탭과 이어진 칸 (투자면 매수·매도 + 금액) -->
    <div class="panel">
    <div v-if="isTrade" class="sides" role="radiogroup" aria-label="매수·매도">
      <button
        v-for="[v, label] in [['buy', '매수'], ['sell', '매도']] as const" :key="v" type="button" role="radio"
        class="sides__btn" :class="{ on: form.type === v }" :aria-checked="form.type === v" @click="form.type = v"
      >{{ label }}</button>
    </div>

    <label class="amount">
      <span class="amount__label">{{ amountLabel }}</span>
      <input ref="amountInput" v-model="amount" class="amount__input" inputmode="numeric" pattern="[0-9]*" placeholder="0" />
      <span class="amount__won">원</span>
    </label>
    </div>

    <van-cell-group v-if="isTrade" inset class="trade">
      <van-field label="종목">
        <template #input>
          <select v-model="holdingId" class="native">
            <option v-for="h in accountHoldings" :key="h.id" :value="h.id">{{ h.name }}</option>
            <option :value="NEW">+ 새 종목</option>
          </select>
        </template>
      </van-field>
      <template v-if="holdingId === NEW">
        <van-field v-model="newName" label="종목 이름" placeholder="예: TIGER 미국S&P500" />
        <van-field v-model="newSymbol" label="종목코드" placeholder="069500 · AAPL · 펀드 K55…" />
      </template>
      <van-field v-model="qty" type="number" :label="isFund ? '좌수' : '수량'" :placeholder="isFund && form.type === 'buy' ? '비우면 기준가로 추정' : '주'" />
      <van-field v-if="showUsd" v-model="usd" type="number" :label="form.type === 'buy' ? '쓴 달러' : '받은 달러'" placeholder="달러 예수금에서 (선택)" />
    </van-cell-group>

    <div v-if="hasCategory" class="chips">
      <button
        v-for="c in kindCategories" :key="c.id" type="button" class="chip" :class="{ on: form.categoryId === c.id }"
        @click="form.categoryId = c.id"
      ><CatIcon :icon="c.icon" :size="18" />{{ c.name }}</button>
    </div>

    <van-cell-group inset>
      <van-field v-if="showLink" label="정산">
        <template #input>
          <select v-model="linkId" class="native">
            <option :value="null">연결 안 함</option>
            <option v-for="o in linkOptions" :key="o.id" :value="o.id">{{ o.label }}</option>
          </select>
        </template>
      </van-field>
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
      <van-cell v-if="showSplit" title="정산 필요" label="나눠 내기로 한 결제">
        <template #right-icon><van-switch v-model="splitOn" size="20" /></template>
      </van-cell>
    </van-cell-group>

    <van-cell-group v-if="showSplit && splitOn" ref="splitEl" inset class="split">
      <van-cell title="인원 (나 포함)">
        <template #value><van-stepper v-model="people" min="2" max="20" integer /></template>
      </van-cell>
      <div v-for="(o, i) in others" :key="i" class="split__row">
        <input v-model="o.name" class="split__name" :placeholder="`${i + 1}번 (이름 선택)`" />
        <input v-model="o.amount" class="split__amount" inputmode="numeric" @input="amountsTouched = true" />
        <span>원</span>
      </div>
      <van-cell title="내 몫" :value="formatWon(myShare)">
        <template #label><span class="link" @click="evenly">1/N로 다시 나누기</span></template>
      </van-cell>
    </van-cell-group>

    <div class="tx-form__actions">
      <van-button block @click="emit('cancel')">취소</van-button>
      <van-button block type="primary" @click="submit">저장</van-button>
    </div>
  </div>
</template>

<style scoped>
.tx-form { padding: 16px 0 24px; max-height: 85vh; overflow-y: auto; }
.tx-form__title { font-weight: 600; font-size: 16px; padding: 0 16px 12px; }
/* 입력칸: 안으로 눌림 */
.tx-form :deep(.van-field__body) { padding: 4px 8px; background: #fbf8ff; box-shadow: inset 0 0 0 1px var(--line), inset 3px 3px 0 0 #e4daf8; }
.types { display: flex; align-items: flex-end; gap: 4px; padding: 0 16px; margin-bottom: -2px; position: relative; z-index: 1; }
.types__btn { flex: 1; margin-bottom: 2px; padding: 6px 0; border: 0; box-shadow: inset 0 0 0 2px var(--ink); background: #e9e4ff; font: inherit; font-size: 14px; color: var(--van-text-color-2); }
/* 고른 탭: 아래 테두리 없이 칸과 이어지고, 위에 분홍 줄 */
.types__btn.on { margin-bottom: 0; padding: 9px 0 10px; background: #fff; box-shadow: inset 2px 0 0 var(--ink), inset -2px 0 0 var(--ink), inset 0 2px 0 var(--ink), inset 0 5px 0 var(--pink); color: var(--ink); font-weight: 700; }
.panel { margin: 0 16px 12px; background: #fff; box-shadow: inset 0 0 0 2px var(--ink), 4px 4px 0 var(--shadow); }
.sides { display: flex; margin: 0 12px; padding-top: 10px; }
.sides__btn { box-shadow: inset 0 0 0 2px var(--ink); }
.sides__btn + .sides__btn { margin-left: -2px; }
.sides__btn { flex: 1; padding: 6px 0; border: 0; background: #fff; font: inherit; font-size: 13px; color: var(--van-text-color-2); }
.sides__btn.on { background: var(--ink); color: #fff; font-weight: 700; }
.amount { display: flex; align-items: baseline; gap: 6px; padding: 12px 14px; }
.amount__label { color: var(--van-text-color-2); font-size: 13px; white-space: nowrap; }
.amount__input { flex: 1; min-width: 0; border: 0; outline: none; text-align: right; font-size: 26px; font-weight: 700; background: transparent; }
.amount__won { font-size: 16px; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 16px 12px; }
.chip { display: inline-flex; align-items: center; gap: 5px; padding: 6px 10px; border: 0; box-shadow: inset 0 0 0 2px var(--line); background: #fff; color: var(--ink); font: inherit; font-size: 13px; }
.chip.on { box-shadow: inset 0 0 0 2px var(--ink); background: linear-gradient(180deg, #a8f0e4, var(--mint)); font-weight: 700; }
.split { margin-top: 12px; }
.trade { margin-bottom: 12px; }
.split__row { display: flex; align-items: center; gap: 8px; padding: 8px 16px; border-bottom: 1px solid #f2f2f2; font-size: 14px; }
.split__name { flex: 1; min-width: 0; border: 0; outline: none; font: inherit; }
.split__amount { width: 96px; border: 0; outline: none; font: inherit; text-align: right; }
.link { color: var(--van-primary-color); }
.tx-form__actions { display: flex; gap: 12px; padding: 16px; }
.native { width: 100%; border: 0; background: transparent; font: inherit; color: inherit; text-align: right; }
</style>
