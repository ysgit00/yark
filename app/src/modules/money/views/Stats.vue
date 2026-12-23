<script setup lang="ts">
import { closeOnBack, confirmDialog } from '../../../core/backLayer';
// 통계(월·연): 요약, 카테고리별 지출, 카드별 사용, 월별 추이. 계산은 domain/stats.ts
import { showToast } from 'vant';
import { computed, ref, watch } from 'vue';
import { save } from '../../../core/store';
import { budgetFor, budgetKey, suggestBudgets, variableSpent, type MonthBudget } from '../domain/budget';
import { go, route } from '../../../core/router';
import { addMonths } from '../domain/dates';
import { averageExpense, cardUsage, categoryBreakdown, inMonth, monthlyTrend, summarize, yearRange, yearTrend } from '../domain/stats';
import { formatWon } from '../format';
import { accounts, categories, categoryById, instruments, settings, today, transactions } from '../useMoney';
import CatIcon from '../../../core/pixel/CatIcon.vue';
import PixelIcon from '../../../core/pixel/PixelIcon.vue';

const isMonth = (s: string | undefined) => !!s && /^\d{4}-\d{2}$/.test(s);
const month = ref(isMonth(route.value[1]) ? route.value[1]! : today.value.slice(0, 7));
watch(route, (r) => r[0] === 'stats' && isMonth(r[1]) && showMonth(r[1]!));

/** 연간 보기의 연도. null이면 월간 */
const year = ref<string | null>(null);
const thisYear = computed(() => today.value.slice(0, 4));
function showMonth(m: string) {
  month.value = m;
  year.value = null;
}
const showYear = () => (year.value = month.value.slice(0, 4) < thisYear.value ? month.value.slice(0, 4) : thisYear.value);
/** 월간으로 돌아갈 때: 보던 달이 그 해면 그대로, 아니면 그 해의 마지막 달(올해면 이번 달) */
function leaveYear() {
  const y = year.value;
  if (y) showMonth(month.value.startsWith(y) ? month.value : y === thisYear.value ? today.value.slice(0, 7) : `${y}-12`);
}
function move(n: number) {
  if (year.value) year.value = String(Number(year.value) + n);
  else month.value = addMonths(month.value, n);
}

const startDate = computed(() => settings.value.startDate ?? '0000-00-00');
const label = (m: string) => `${Number(m.slice(0, 4))}년 ${Number(m.slice(5))}월`;
/** 이전 달·해가 기록 시작 이후인가 */
const canGoBack = computed(() =>
  year.value ? Number(year.value) > Number(startDate.value.slice(0, 4)) : addMonths(month.value, -1) >= startDate.value.slice(0, 7));

const range = computed(() => (year.value ? yearRange(year.value, today.value, startDate.value) : null));
const period = computed(() => range.value?.period ?? inMonth(month.value));
/** 비교할 기간: 지난달 또는 작년 같은 기간. 기록이 없으면 null */
const before = computed(() => (range.value ? range.value.previous : canGoBack.value ? inMonth(addMonths(month.value, -1)) : null));
const beforeLabel = computed(() => (!year.value ? '지난달' : year.value === thisYear.value ? '작년 같은 기간' : '작년'));
const average = computed(() => (range.value ? averageExpense(transactions.value, range.value.fullMonths) : null));

const summary = computed(() => summarize(transactions.value, accounts.value, period.value));
const previous = computed(() => (before.value ? summarize(transactions.value, accounts.value, before.value) : null));
const savingRate = computed(() => (summary.value.income > 0 ? Math.round((summary.value.saving / summary.value.income) * 100) : null));

const categoryRows = computed(() => categoryBreakdown(transactions.value, period.value, before.value ?? undefined));
const cards = computed(() => cardUsage(transactions.value, accounts.value, instruments.value, period.value, before.value ?? undefined));
const trend = computed(() =>
  year.value
    ? yearTrend(transactions.value, accounts.value, year.value)
    : monthlyTrend(transactions.value, accounts.value, month.value, 6, startDate.value));
/** 연간 추이에서 누를 수 없는 달: 기록 시작 전, 아직 오지 않은 달 */
const outside = (m: string) => m < startDate.value.slice(0, 7) || (!!year.value && m > today.value.slice(0, 7));
/** 월간에서만 그 달의 내역으로 (내역 화면은 월 단위) */
const openHistory = (path = '') => !year.value && go(`history/${month.value}${path}`);
const trendMax = computed(() => Math.max(1, ...trend.value.flatMap((t) => [t.income, t.expense])));

/** 지난달·작년 대비: 지출이 늘면 빨강(▲), 줄면 초록(▼) */
function delta(now: number, prev: number | undefined) {
  const d = now - (prev ?? 0);
  if (!before.value || d === 0) return null;
  return { text: `${d > 0 ? '▲' : '▼'} ${formatWon(Math.abs(d))}`, up: d > 0 };
}
const height = (v: number) => `${Math.max(0, (v / trendMax.value) * 100)}%`;

// ── 예산: 보고 있는 달의 총예산(고정비 제외)과 카테고리 예산. 고치면 그 달부터 적용 ──
const variable = computed(() => variableSpent(transactions.value, categories.value, month.value));
const pctOf = (spent: number, limit: number) => `${Math.round((spent / limit) * 100)}%`;
const mb = computed(() => budgetFor(settings.value, categories.value, month.value));
const totalBudget = computed(() => mb.value.total);
const budgetOf = (id: string | null) => (id ? mb.value.cats[id] ?? null : null);
/** 이전 달 값을 이어 쓰는 중이면 그 달 (예: '11월 값') */
const budgetNote = computed(() => (mb.value.from && mb.value.from !== month.value ? `${Number(mb.value.from.slice(5))}월 값` : undefined));
const monthlyCats = computed(() => categories.value.filter((c) => c.kind === 'expense' && !c.archived && !c.fixed));
async function saveBudget(next: Omit<MonthBudget, 'from'>) {
  const cats = Object.fromEntries(Object.entries(next.cats).filter(([, v]) => v > 0));
  await save('settings', [{ id: budgetKey(month.value), value: JSON.stringify({ total: next.total, cats }) }]);
  showToast(`${label(month.value)}부터 적용했어요`);
}
const won = (s: string) => Math.max(0, Math.round(Number(s) || 0));

const editingTotal = ref(false);
const totalInput = ref('');
function openTotal() {
  totalInput.value = totalBudget.value ? String(totalBudget.value) : '';
  editingTotal.value = true;
}
async function saveTotal() {
  editingTotal.value = false;
  await saveBudget({ total: won(totalInput.value) || null, cats: mb.value.cats });
}

const editingCats = ref(false);
const catInputs = ref<Record<string, string>>({});
function openCats() {
  catInputs.value = Object.fromEntries(monthlyCats.value.map((c) => [c.id, mb.value.cats[c.id] ? String(mb.value.cats[c.id]) : '']));
  editingCats.value = true;
}
/** 입력 중인 카테고리 예산 합 (총예산과 비교해 보여 주기만, 막지는 않음) */
const catSum = computed(() => Object.values(catInputs.value).reduce((sum, v) => sum + won(v), 0));
async function saveCats() {
  editingCats.value = false;
  const cats = { ...mb.value.cats };
  for (const [id, v] of Object.entries(catInputs.value)) cats[id] = won(v);
  await saveBudget({ total: mb.value.total, cats });
}

async function fillFromLastMonth() {
  const s = suggestBudgets(transactions.value, categories.value, `${month.value}-01`);
  if (!s.total) return showToast('지난달 지출이 없어요');
  const ok = await confirmDialog({
    message: `${label(addMonths(month.value, -1))} 지출로 ${label(month.value)} 총예산 ${formatWon(s.total)}과 카테고리 ${s.byCategory.size}개 예산을 채울까요? (만 원 단위 올림, 고정비 제외)`,
  });
  if (!ok) return;
  await saveBudget({ total: s.total, cats: { ...mb.value.cats, ...Object.fromEntries(s.byCategory) } });
}

// 모바일 뒤로 가기 = 대화상자 닫기 (취소와 같음)
closeOnBack(() => editingTotal.value, () => (editingTotal.value = false));
closeOnBack(() => editingCats.value, () => (editingCats.value = false));
</script>

<template>
  <div class="period">
    <div class="month">
      <van-button size="small" :aria-label="year ? '이전 해' : '이전 달'" :disabled="!canGoBack" @click="move(-1)"><PixelIcon name="left" :size="12" /></van-button>
      <span class="month__label">{{ year ? `${year}년` : label(month) }}</span>
      <van-button size="small" :aria-label="year ? '다음 해' : '다음 달'" :disabled="!!year && year >= thisYear" @click="move(1)"><PixelIcon name="right" :size="12" /></van-button>
    </div>
    <div class="mode" role="group" aria-label="통계 단위">
      <button type="button" :aria-pressed="!year" :class="{ on: !year }" @click="leaveYear">월</button>
      <button type="button" :aria-pressed="!!year" :class="{ on: !!year }" @click="!year && showYear()">연</button>
    </div>
  </div>

  <section class="summary" :class="{ static: year }">
    <div class="summary__item" :role="year ? undefined : 'button'" @click="openHistory('/type/income')">
      <div class="summary__label">수입</div>
      <div class="summary__value plus">{{ formatWon(summary.income) }}</div>
    </div>
    <div class="summary__item" :role="year ? undefined : 'button'" @click="openHistory('/type/expense')">
      <div class="summary__label">지출</div>
      <div class="summary__value">{{ formatWon(summary.expense) }}</div>
      <div v-if="average" class="muted">월평균 {{ formatWon(average.total) }}</div>
      <div v-if="delta(summary.expense, previous?.expense)" class="delta" :class="{ up: delta(summary.expense, previous?.expense)!.up }">
        {{ beforeLabel }} 대비 {{ delta(summary.expense, previous?.expense)!.text }}
      </div>
    </div>
    <div class="summary__item" :role="year ? undefined : 'button'" @click="openHistory('/type/saving')">
      <div class="summary__label">저축·상환</div>
      <div class="summary__value">{{ formatWon(summary.saving) }}</div>
      <div v-if="summary.saving < 0" class="muted">저축에서 꺼내 씀</div>
      <div v-else-if="savingRate !== null" class="muted">저축률 {{ savingRate }}%</div>
    </div>
    <div class="summary__item" :role="year ? undefined : 'button'" @click="openHistory()">
      <div class="summary__label">남은 돈</div>
      <div class="summary__value" :class="{ minus: summary.left < 0 }">{{ formatWon(summary.left) }}</div>
    </div>
  </section>

  <van-cell-group v-if="!year" inset title="예산">
    <van-cell title="월 총예산" :label="totalBudget ? `${formatWon(variable)} · ${pctOf(variable, totalBudget)}` : undefined" is-link @click="openTotal">
      <template #value>{{ totalBudget ? formatWon(totalBudget) : '없음' }}</template>
    </van-cell>
    <van-cell title="카테고리 예산" :label="budgetNote" is-link @click="openCats">
      <template #value>{{ Object.keys(mb.cats).length ? `${Object.keys(mb.cats).length}개` : '없음' }}</template>
    </van-cell>
    <van-cell title="지난달 지출로 채우기" is-link @click="fillFromLastMonth" />
  </van-cell-group>
  <van-dialog :show="editingTotal" :title="`${label(month)} 총예산`" show-cancel-button @confirm="saveTotal" @cancel="editingTotal = false">
    <van-field v-model="totalInput" type="digit" label="금액" placeholder="0이면 예산 끔" />
    <div class="dialog-note">{{ label(month) }}부터 적용</div>
  </van-dialog>
  <van-dialog :show="editingCats" :title="`${label(month)} 카테고리 예산`" show-cancel-button @confirm="saveCats" @cancel="editingCats = false">
    <div class="cat-budgets">
      <van-field v-for="c in monthlyCats" :key="c.id" v-model="catInputs[c.id]" type="digit" :label="c.name" placeholder="없음" />
    </div>
    <div class="dialog-sum" :class="{ minus: totalBudget && catSum > totalBudget }">
      카테고리 합 {{ formatWon(catSum) }}<template v-if="totalBudget"> / 총예산 {{ formatWon(totalBudget) }}</template>
      <div v-if="totalBudget && catSum > totalBudget" class="dialog-sum__warn">총예산보다 {{ formatWon(catSum - totalBudget) }} 많아요</div>
    </div>
    <div class="dialog-note">{{ label(month) }}부터 적용</div>
  </van-dialog>

  <van-cell-group inset title="카테고리별 지출">
    <van-cell v-if="!categoryRows.length" title="지출이 없어요" />
    <van-cell
      v-for="r in categoryRows" :key="r.categoryId ?? 'none'" :clickable="!year" class="row"
      @click="openHistory(`/category/${r.categoryId ?? 'none'}`)"
    >
      <template #title>
        <div class="row__head">
          <span class="row__name"><CatIcon :icon="categoryById(r.categoryId)?.icon" :size="18" />{{ categoryById(r.categoryId)?.name ?? '카테고리 없음' }}</span>
          <span class="muted">{{ r.share ? `${Math.round(r.share * 100)}%` : '' }}</span>
        </div>
        <div class="bar"><div class="bar__fill" :style="{ width: `${r.share * 100}%` }" /></div>
        <div v-if="average?.byCategory.get(r.categoryId)" class="muted">월평균 {{ formatWon(average.byCategory.get(r.categoryId)!) }}</div>
        <div v-if="!year && budgetOf(r.categoryId)" class="muted" :class="{ minus: r.amount > budgetOf(r.categoryId)! }">
          예산 {{ formatWon(budgetOf(r.categoryId)!) }} 중 {{ pctOf(r.amount, budgetOf(r.categoryId)!) }}
        </div>
      </template>
      <template #value>
        <div>{{ formatWon(r.amount) }}</div>
        <div v-if="delta(r.amount, r.previous)" class="delta" :class="{ up: delta(r.amount, r.previous)!.up }">{{ delta(r.amount, r.previous)!.text }}</div>
      </template>
    </van-cell>
  </van-cell-group>

  <van-cell-group v-if="cards.length" inset title="카드별 사용">
    <van-cell
      v-for="c in cards" :key="c.kind + c.id" :title="c.name" :clickable="!year"
      :label="before ? `${beforeLabel} ${formatWon(c.previous)}` : undefined"
      @click="openHistory(`/${c.kind}/${c.id}`)"
    >
      <template #value>{{ formatWon(c.amount) }}</template>
    </van-cell>
  </van-cell-group>

  <van-cell-group v-if="trend.length > 1" inset title="월별 추이">
    <div class="trend" :class="{ year }">
      <button v-for="t in trend" :key="t.month" type="button" class="trend__col" :class="{ on: !year && t.month === month }" :disabled="outside(t.month)" :aria-label="`${label(t.month)} 통계`" @click="showMonth(t.month)">
        <div class="trend__bars">
          <div class="trend__bar income" :style="{ height: height(t.income) }" />
          <div class="trend__bar expense" :style="{ height: height(t.expense) }" />
        </div>
        <div class="trend__label">{{ Number(t.month.slice(5)) }}{{ year ? '' : '월' }}</div>
      </button>
    </div>
    <div class="legend"><span class="dot income" /> 수입 <span class="dot expense" /> 지출</div>
  </van-cell-group>
</template>

<style scoped>
.period { display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; }
.mode { display: flex; }
.mode button { width: 40px; height: 32px; border: 0; background: #fff; color: var(--ink-2); font: inherit; font-size: 13px; box-shadow: inset 0 0 0 2px var(--ink), inset 0 -5px 0 #c9b8f5; cursor: pointer; }
.mode button + button { margin-left: -2px; }
/* 고른 쪽은 눌린 버튼처럼 그늘이 위로 */
.mode button.on { background: var(--pink); color: var(--ink); box-shadow: inset 0 0 0 2px var(--ink), inset 0 5px 0 #d9408a; }
.month { display: flex; align-items: center; gap: 8px; }
.month__label { font-family: var(--title-font); font-size: 14px; min-width: 100px; text-align: center; }
.summary { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding: 0 16px 4px; }
.summary__item { cursor: pointer; background: #fff; box-shadow: inset 0 0 0 2px var(--ink); padding: 12px; }
.summary.static .summary__item { cursor: default; }
.summary__label { color: var(--van-text-color-2); font-size: 12px; }
.summary__value { font-size: 18px; font-weight: 700; margin-top: 2px; }
.plus { color: var(--income); }
.minus { color: var(--pink-dark); }
.muted { color: var(--van-text-color-3); font-size: 12px; }
.delta { font-size: 12px; color: var(--income); }
.delta.up { color: var(--pink-dark); }
.row :deep(.van-cell__title) { flex: 2; }
.row__head { display: flex; justify-content: space-between; gap: 8px; }
.row__name { display: inline-flex; align-items: center; gap: 6px; }
.bar { height: 8px; background: #efe6ff; box-shadow: inset 0 0 0 1px var(--line); margin-top: 6px; overflow: hidden; }
.bar__fill { height: 100%; background: repeating-linear-gradient(90deg, var(--pink) 0 6px, #ff8cc0 6px 8px); }
.trend { display: flex; gap: 4px; height: 140px; padding: 12px 16px 4px; margin: 0 16px; background: #fff; box-shadow: inset 2px 0 0 var(--ink), inset -2px 0 0 var(--ink), inset 0 2px 0 var(--ink); }
.trend__col { flex: 1; display: flex; flex-direction: column; border: 0; background: transparent; padding: 0; }
.trend__col.on { background: #efe6ff; }
.trend__bars { flex: 1; display: flex; align-items: flex-end; justify-content: center; gap: 3px; }
.trend__bar { width: 10px; min-height: 1px; }
/* 12칸이 좁은 화면에 들어가게 */
.trend.year { gap: 0; padding-left: 8px; padding-right: 8px; }
.trend.year .trend__bars { gap: 2px; }
.trend.year .trend__bar { width: 7px; }
.trend__col:disabled { opacity: 0.4; }
.income { background: var(--mint); }
.expense { background: var(--pink); }
.trend__label { font-size: 12px; color: var(--van-text-color-2); padding: 4px 0; }
.legend { display: flex; align-items: center; gap: 4px; justify-content: flex-end; padding: 0 16px 12px; margin: 0 16px; background: #fff; box-shadow: inset 2px 0 0 var(--ink), inset -2px 0 0 var(--ink), inset 0 -2px 0 var(--ink); font-size: 12px; color: var(--van-text-color-2); }
.dot { width: 8px; height: 8px; display: inline-block; margin-left: 8px; }
.dialog-sum { padding: 10px 16px 0; font-size: 13px; }
.dialog-sum__warn { font-size: 12px; }
.dialog-note { padding: 4px 16px 12px; font-size: 12px; color: var(--van-text-color-2); }
.cat-budgets { max-height: 50vh; overflow-y: auto; }
</style>
