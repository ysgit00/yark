<script setup lang="ts">
import { closeOnBack } from '../../../core/backLayer';
// 내역 가져오기: 은행·카드 앱에서 복사한 표를 붙여 넣으면 분류해서 보여주고, 고른 행만 저장한다.
import { showToast } from 'vant';
import { computed, reactive, ref, shallowRef } from 'vue';
import { go } from '../../../core/router';
import { rows, save, uuid } from '../../../core/store';
import { todayKST } from '../../../core/today';
import { balanceGap, buildCandidates, openingFromStatement, type Candidate, type ImportRule } from '../domain/importer';
import type { Draft } from '../domain/parser';
import { linkToSettlement, nameFromDesc, settlementLabel, suggestForRows } from '../domain/settlement';
import { parseStatement, type StatementRow } from '../domain/statement';
import { isLocked, unlock } from '../domain/secureMail';
import { dateInName, decodeStatement, isHtml, pickStatementTable, readTables } from '../domain/statementFile';
import { isCard, type Transaction } from '../domain/types';
import TxForm from '../components/TxForm.vue';
import { formatDate, formatWon } from '../format';
import { accountById, accounts, categories, categoryById, instruments, settings, settlements, transactions } from '../useMoney';

const STATUS: Record<Candidate['status'], string> = { new: '새 거래', amend: '금액 수정', duplicate: '중복', before_start: '시작일 전', ignored: '제외' };

const sourceId = ref(settings.value.defaultAccountId ?? accounts.value[0]?.id ?? '');
const text = ref('');
const parsed = shallowRef<{ rows: StatementRow[]; skipped: number[] } | null>(null);
/** importKey → 사용자가 고친 초안 / 체크 여부 */
const edits = reactive(new Map<string, Draft>());
const picked = reactive(new Map<string, boolean>());
const withOpening = ref(true);

/** 한 명세서에 카드가 여럿이면 하나만 골라 가져올 수 있다 (연결 계좌가 다를 때). ''이면 모두 */
const card = ref('');
const cards = computed(() => [...new Set((parsed.value?.rows ?? []).map((r) => r.card).filter((c) => !!c))] as string[]);
const used = computed(() => (parsed.value?.rows ?? []).filter((r) => !card.value || r.card === card.value));

const rules = computed(() => rows<ImportRule>('import_rules'));
const startDate = computed(() => settings.value.startDate ?? '0000-00-00');
const context = computed(() => ({
  sourceAccountId: sourceId.value,
  accounts: accounts.value,
  instruments: instruments.value,
  categories: categories.value,
  rules: rules.value,
  transactions: transactions.value,
  startDate: startDate.value,
  defaultExpenseCategoryId: settings.value.defaultExpenseCategoryId ?? null,
}));

// 들어온 돈(은행·페이 내역)이 정산 대기 중인 사람 몫이면 원결제의 환불로 연결해서 보여 준다 (눌러서 풀 수 있음)
const withSettlements = (list: Candidate[]): Candidate[] => {
  const source = accountById(sourceId.value);
  if (!source || isCard(source)) return list;
  const targets = list.filter((c) => c.status === 'new' && !edits.has(c.importKey) && (c.draft.type === 'income' || c.draft.type === 'expense'));
  const matches = suggestForRows(targets.map((c) => ({ date: c.row.date, amount: c.row.amount, text: c.row.desc })), settlements.value, transactions.value);
  const byKey = new Map(targets.map((c, i) => [c.importKey, matches[i]]));
  return list.map((c) => {
    const m = byKey.get(c.importKey);
    if (!m) return c;
    return {
      ...c,
      draft: linkToSettlement(c.draft, m, c.row.amount),
      reason: `정산 · ${settlementLabel(m.settlement, settlements.value)} · ${m.original?.memo ?? ''}`,
    };
  });
};

const candidates = computed(() =>
  parsed.value
    ? withSettlements(buildCandidates(used.value, context.value)).map((c) => ({ ...c, draft: edits.get(c.importKey) ?? c.draft }))
    : [],
);
const isPicked = (c: Candidate) => picked.get(c.importKey) ?? (c.status === 'new' || c.status === 'amend');
const chosen = computed(() => candidates.value.filter(isPicked));
const counts = computed(() => {
  const n: Record<string, number> = {};
  for (const c of candidates.value) n[c.status] = (n[c.status] ?? 0) + 1;
  return Object.entries(STATUS).filter(([k]) => n[k]).map(([k, label]) => `${label} ${n[k]}`).join(' · ');
});

const opening = computed(() => (parsed.value ? openingFromStatement(used.value, context.value) : null));

// 저장했을 때의 잔액을 미리 계산해 내역의 잔액과 비교
const preview = computed(() => {
  if (!parsed.value) return null;
  const extra: Transaction[] = chosen.value.map((c) => ({ ...c.draft, id: c.amends?.id ?? c.importKey, createdAt: '' }));
  if (opening.value !== null && withOpening.value) extra.push(openingTx());
  const replaced = new Set(chosen.value.map((c) => c.amends?.id));
  return balanceGap(used.value, sourceId.value, [...transactions.value.filter((t) => !replaced.has(t.id)), ...extra]);
});

function openingTx(): Transaction {
  return {
    id: uuid(), date: startDate.value, type: 'opening', amount: opening.value ?? 0, categoryId: null,
    accountId: sourceId.value, toAccountId: null, instrumentId: null, memo: '내역에서 가져온 개시 잔액',
    billingMonth: null, originalId: null, recurringId: null, importKey: null, createdAt: new Date().toISOString(),
  };
}

function analyze() {
  const result = parseStatement(text.value);
  if (result.error) return showToast(result.error);
  if (!result.rows.length) return showToast(result.skipped.length ? '날짜나 금액을 읽지 못했어요 (날짜에 연도가 있어야 해요)' : '거래 행을 찾지 못했어요');
  edits.clear();
  picked.clear();
  card.value = '';
  parsed.value = result;
}

/** 파일에서 이용내역 표를 찾아 붙여넣기 칸에 넣고 분석한다. 파일은 이 기기에서만 읽는다 */
async function openFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = ''; // 같은 파일을 다시 고를 수 있게
  if (!file) return;
  const content = decodeStatement(await file.arrayBuffer());
  const until = dateInName(file.name) ?? todayKST();
  if (isLocked(content)) locked.value = { content, until, password: '' };
  else useContent(content, until);
}

/** 비밀번호로 잠긴 명세서. 비밀번호는 저장하지 않는다 */
const locked = ref<{ content: string; until: string; password: string } | null>(null);

async function openLocked() {
  const file = locked.value;
  if (!file) return;
  const content = await unlock(file.content, file.password.trim());
  if (content === null) return showToast('비밀번호가 맞지 않아요');
  locked.value = null;
  useContent(content, file.until);
}

function useContent(content: string, until: string) {
  const table = isHtml(content) ? pickStatementTable(readTables(content), until) : content;
  if (!table) return showToast('이용내역 표를 찾지 못했어요. 비밀번호로 여는 명세서면 브라우저에서 연 뒤 표를 복사해 붙여 넣으세요');
  text.value = table;
  analyze();
}

function reset() {
  parsed.value = null;
  text.value = '';
}

function label(c: Candidate) {
  const d = c.draft;
  if (d.type === 'transfer') {
    const other = d.accountId === sourceId.value ? d.toAccountId : d.accountId;
    return `이체 ${d.accountId === sourceId.value ? '→' : '←'} ${accountById(other)?.name ?? '?'}`;
  }
  const cat = categoryById(d.categoryId);
  if (d.settlementId) return `정산 ${d.amount < 0 ? '받음' : '돌려줌'}${cat ? ` · ${cat.icon} ${cat.name}` : ''}`;
  return `${d.type === 'income' ? '수입' : d.amount < 0 ? '환불' : '지출'}${cat ? ` · ${cat.icon} ${cat.name}` : ''}`;
}

// 행을 눌러 고치기 → 같은 글자가 들어간 행을 앞으로도 그렇게 분류할지 묻는다
const editingKey = ref<string | null>(null);
const editingCandidate = computed(() => candidates.value.find((c) => c.importKey === editingKey.value));

// 규칙 제안: 매달 바뀌는 글자(회차, 월 등)는 지우고 저장할 수 있게 패턴을 고칠 수 있다
const ruleOffer = ref<{ key: string; draft: Draft; pattern: string } | null>(null);

function onEdited(draft: Draft) {
  const c = editingCandidate.value;
  editingKey.value = null;
  if (!c) return;
  edits.set(c.importKey, draft);
  picked.set(c.importKey, true);
  const changed = draft.type !== c.draft.type || draft.categoryId !== c.draft.categoryId || draft.toAccountId !== c.draft.toAccountId || draft.accountId !== c.draft.accountId;
  if (changed && (draft.type === 'expense' || draft.type === 'income' || draft.type === 'transfer')) {
    ruleOffer.value = { key: c.importKey, draft, pattern: c.row.desc || c.row.kind };
  }
}

async function saveRule() {
  const offer = ruleOffer.value;
  ruleOffer.value = null;
  const pattern = offer?.pattern.trim();
  if (!offer || !pattern) return;
  const d = offer.draft;
  const other = d.type === 'transfer' ? (d.accountId === sourceId.value ? d.toAccountId : d.accountId) : null;
  await save('import_rules', [{
    id: uuid(), pattern, type: d.type, accountId: other, categoryId: d.type === 'transfer' ? null : d.categoryId, sortOrder: 0,
  }]);
  // 규칙으로 다시 분류되므로 이 행의 개별 수정은 지워도 된다
  edits.delete(offer.key);
  showToast('규칙을 추가했어요');
}

async function commit() {
  const list = chosen.value;
  const addOpening = opening.value !== null && withOpening.value;
  if (!list.length && !addOpening) return showToast('저장할 행이 없어요');
  const now = Date.now();
  // 같은 날짜 안에서 원문 순서가 유지되도록 생성 시각을 1ms씩 늘린다
  // 금액 수정은 기존 거래를 그대로 두고 금액·importKey만 바꾼다
  const txs = list.map((c, i) =>
    c.amends ? { ...c.draft, id: c.amends.id, createdAt: c.amends.createdAt } : { ...c.draft, id: uuid(), createdAt: new Date(now + i).toISOString() },
  );
  if (addOpening) txs.unshift(openingTx());
  await save('transactions', txs);
  // 이름 없이 기다리던 정산 대상은 입금 내역의 이름으로 채운다
  const named = new Map<string, string>();
  for (const c of list) {
    const target = settlements.value.find((s) => s.id === c.draft.settlementId);
    const name = target && !target.name ? nameFromDesc(c.row.desc) : null;
    if (target && name && !named.has(target.id)) named.set(target.id, name);
  }
  if (named.size) await save('settlements', settlements.value.filter((s) => named.has(s.id)).map((s) => ({ ...s, name: named.get(s.id)! })));
  showToast(`${txs.length}건 저장했어요`);
  reset();
  go('history');
}

// 모바일 뒤로 가기 = 창 닫기
closeOnBack(() => editingCandidate.value !== undefined, () => (editingKey.value = null));

// 모바일 뒤로 가기 = 대화상자 닫기 (취소와 같음)
closeOnBack(() => locked.value !== null, () => (locked.value = null));
closeOnBack(() => ruleOffer.value !== null, () => (ruleOffer.value = null));
</script>

<template>
  <template v-if="!parsed">
    <van-cell-group inset title="어느 계좌·카드의 내역인가요?">
      <van-field label="계좌">
        <template #input>
          <select v-model="sourceId" class="native">
            <option v-for="a in accounts.filter((a) => !a.archived)" :key="a.id" :value="a.id">{{ a.name }}</option>
          </select>
        </template>
      </van-field>
    </van-cell-group>
    <label class="file px-box">
      <input type="file" accept=".html,.htm,.csv,.txt,text/html,text/csv,text/plain" class="file__input" @change="openFile" />
      <span class="file__title">명세서 파일 선택</span>
      <span class="file__note">카드사가 메일로 보낸 HTML, 은행에서 받은 CSV. 파일은 이 기기에서만 읽어요</span>
    </label>
    <van-cell-group inset title="또는 내역 붙여넣기 (제목 줄 포함)">
      <van-field v-model="text" type="textarea" rows="10" placeholder="거래일시  거래구분  기재내용  출금금액  입금금액  잔액&#10;2027.01.05 12:00:00  체크  ..." />
    </van-cell-group>
    <div class="actions"><van-button type="primary" block :disabled="!text.trim()" @click="analyze">분석</van-button></div>
    <p class="hint">
      은행·카드 앱이나 웹의 거래내역 표를 제목 줄까지 복사해 붙여 넣으세요. 저장 전에 분류를 확인하고 고칠 수 있어요.
      이미 가져온 행과 직접 입력한 거래(같은 금액, 날짜 ±1일)는 중복으로 표시돼요.
      직접 입력한 금액과 2% 안에서 다르면(카드 할인·포인트) 같은 결제로 보고 금액만 내역대로 고쳐요.
    </p>
  </template>

  <template v-else>
    <van-cell-group inset>
      <van-cell :title="accountById(sourceId)?.name" :label="counts" />
      <van-field v-if="cards.length > 1" label="카드">
        <template #input>
          <select v-model="card" class="native">
            <option value="">모두</option>
            <option v-for="c in cards" :key="c" :value="c">{{ c }}</option>
          </select>
        </template>
      </van-field>
      <van-cell v-if="parsed.skipped.length" title="읽지 못한 줄" :value="parsed.skipped.join(', ') + '번째'" />
      <van-cell v-if="opening !== null" :title="`개시 잔액 ${formatWon(opening)}`" :label="`${formatDate(startDate)} 기준, 내역의 첫 잔액에서 계산`">
        <template #right-icon><van-switch v-model="withOpening" size="20" /></template>
      </van-cell>
      <van-cell v-if="preview" title="저장 후 잔액" :label="`${formatDate(preview.date)} 내역 잔액 ${formatWon(preview.statement)}`">
        <template #value>
          <span v-if="preview.gap === 0" class="ok">일치</span>
          <span v-else class="warn">{{ formatWon(preview.gap) }} 차이</span>
        </template>
      </van-cell>
    </van-cell-group>

    <van-cell-group inset title="거래 (눌러서 고치기)">
      <van-cell v-for="c in candidates" :key="c.importKey" clickable class="row" :class="{ dim: !isPicked(c) }" @click="editingKey = c.importKey">
        <template #icon>
          <van-checkbox :model-value="isPicked(c)" class="check" @click.stop @update:model-value="picked.set(c.importKey, $event)" />
        </template>
        <template #title>
          <div>{{ c.row.desc || c.row.kind }}</div>
          <div class="muted">{{ formatDate(c.row.date) }} · {{ label(c) }}</div>
          <div class="muted">{{ c.status === 'new' ? c.reason : `${STATUS[c.status]}: ${c.reason}` }}</div>
        </template>
        <template #value>
          <span :class="{ plus: c.row.amount > 0 }">{{ formatWon(c.row.amount) }}</span>
        </template>
      </van-cell>
    </van-cell-group>

    <div class="actions">
      <van-button block @click="parsed = null">다시 붙여넣기</van-button>
      <van-button block type="primary" @click="commit">{{ chosen.length + (opening !== null && withOpening ? 1 : 0) }}건 저장</van-button>
    </div>
  </template>

  <van-dialog
    :show="ruleOffer !== null"
    title="앞으로도 이렇게 분류할까요?"
    show-cancel-button
    confirm-button-text="규칙 저장"
    cancel-button-text="이번만"
    @confirm="saveRule"
    @cancel="ruleOffer = null"
  >
    <template v-if="ruleOffer">
      <van-field v-model="ruleOffer.pattern" label="포함 글자" />
      <p class="hint">구분·내용에 이 글자가 들어간 행에 적용돼요. 매달 바뀌는 부분(회차 등)은 지워 주세요.</p>
    </template>
  </van-dialog>

  <van-dialog :show="locked !== null" title="잠긴 명세서" show-cancel-button confirm-button-text="열기" cancel-button-text="취소" @confirm="openLocked" @cancel="locked = null">
    <template v-if="locked">
      <van-field v-model="locked.password" type="password" label="비밀번호" autocomplete="off" placeholder="보통 생년월일 6자리" @keyup.enter="openLocked" />
      <p class="hint">이 기기에서만 풀고, 비밀번호는 저장하지 않아요.</p>
    </template>
  </van-dialog>

  <van-popup :show="editingCandidate !== undefined" position="bottom" round @click-overlay="editingKey = null">
    <TxForm :allow-split="false"
      v-if="editingCandidate"
      :key="editingCandidate.importKey"
      :draft="editingCandidate.draft"
      title="분류 고치기"
      @save="onEdited"
      @cancel="editingKey = null"
    />
  </van-popup>
</template>

<style scoped>
.actions { display: flex; gap: 12px; padding: 16px; }
.file { position: relative; display: flex; flex-direction: column; align-items: center; gap: 6px; margin: 16px; padding: 18px 12px; text-align: center; cursor: pointer; }
.file:active { background: #efe6ff; }
.file__input { position: absolute; inset: 0; width: 100%; opacity: 0; cursor: pointer; }
.file__title { font-family: var(--title-font); font-size: 14px; }
.file__note { font-size: 12px; line-height: 1.5; color: var(--ink-2); }
.hint { color: var(--van-text-color-3); font-size: 12px; padding: 0 16px; line-height: 1.6; }
.native { width: 100%; border: 0; background: transparent; font: inherit; color: inherit; text-align: right; }
.check { margin-right: 10px; }
.row :deep(.van-cell__value) { flex: none; margin-left: 8px; }
.muted { color: var(--van-text-color-3); font-size: 12px; }
.dim { opacity: 0.5; }
.plus { color: var(--income); }
.ok { color: var(--van-success-color); }
.warn { color: var(--van-danger-color); }
</style>
