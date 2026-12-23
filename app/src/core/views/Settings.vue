<script setup lang="ts">
import { confirmDialog } from '../backLayer';
// 스키마 기반 범용 설정 화면: #/settings → 테이블 목록, #/settings/<table> → 행 목록, #/settings/<table>/<id|new> → 편집
import { showToast } from 'vant';
import { computed, reactive, watch } from 'vue';
import { connectionLink, getConnection } from '../api';
import { back, go, hashParams, route } from '../router';
import { SETTING_LABELS, TABLES, type Field, type Row } from '../schema';
import { load, remove, rows, save, store, uuid } from '../store';
import { today } from '../today';
import CatIcon from '../pixel/CatIcon.vue';
import { PICKABLE_ICONS } from '../pixel/icons';
import PixelIcon from '../pixel/PixelIcon.vue';

const tableName = computed(() => route.value[1]);
const rowId = computed(() => route.value[2]);
const def = computed(() => (tableName.value ? TABLES[tableName.value] : undefined));
const thisMonth = computed(() => today.value.slice(0, 7));
const lookup = (table: string, id: string | null) => (id ? rows(table).find((r) => r.id === id) : undefined);

const managed = Object.values(TABLES).filter((t) => t.managed);
/** 고를 수 있는 픽셀 아이콘 + (예전에 넣은 다른 이모지가 있으면) 그것도 */
const iconChoices = (current: unknown) =>
  typeof current === 'string' && current && !PICKABLE_ICONS.includes(current) ? [current, ...PICKABLE_ICONS] : PICKABLE_ICONS;
// settings의 'key@YYYY-MM' 행(월별 예산 등)은 각 화면에서 고치므로 목록에서 뺀다
const list = computed(() =>
  def.value
    ? rows(def.value.name).filter((r) => def.value!.name !== 'settings' || !String(r.id).includes('@')).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    : [],
);

/** 정렬 순서가 있는 표: ▲▼로 옮기면 1부터 다시 번호를 매겨 바뀐 행만 저장 */
const sortable = computed(() => Boolean(def.value?.fields.some((f) => f.key === 'sortOrder')));
async function move(index: number, dir: -1 | 1) {
  const next = [...list.value];
  const j = index + dir;
  if (!def.value || j < 0 || j >= next.length) return;
  [next[index], next[j]] = [next[j]!, next[index]!];
  const changed = next.map((r, i) => ({ ...r, sortOrder: i + 1 })).filter((r, i) => list.value.find((x) => x.id === r.id)?.sortOrder !== i + 1);
  await save(def.value.name, changed);
}

// ---------- 편집 ----------
const form = reactive<Record<string, any>>({});
const isNew = computed(() => rowId.value === 'new');
const current = computed(() => (def.value && rowId.value && !isNew.value ? lookup(def.value.name, rowId.value) : undefined));
const locked = computed(() => Boolean(current.value && def.value?.locked?.(current.value, thisMonth.value)));

/** settings 행은 키에 따라 값의 입력 방식이 다르다 */
function fieldsFor(): Field[] {
  if (!def.value) return [];
  if (def.value.name !== 'settings') return def.value.fields;
  const key = rowId.value ?? '';
  const label = SETTING_LABELS[key] ?? key;
  if (key.endsWith('AccountId')) return [{ key: 'value', label, type: 'ref', ref: 'accounts' }];
  if (key.endsWith('CategoryId')) return [{ key: 'value', label, type: 'ref', ref: 'categories' }];
  if (key.endsWith('Date')) return [{ key: 'value', label, type: 'date' }];
  return [{ key: 'value', label, type: 'text' }];
}
const fields = computed(fieldsFor);

watch(
  [def, rowId],
  () => {
    for (const k of Object.keys(form)) delete form[k];
    const preset = isNew.value ? hashParams() : null; // 다른 화면에서 채워 보낸 값: new?accountId=…
    for (const f of fields.value) {
      const v = current.value ? current.value[f.key] : (preset?.get(f.key) ?? f.default ?? null);
      form[f.key] = f.type === 'list' ? (v ?? []).join(', ') : v;
    }
  },
  { immediate: true },
);

async function submit() {
  if (!def.value) return;
  const row: Row = { ...(current.value ?? {}), id: current.value?.id ?? uuid() };
  // 타입 변환(목록·숫자·말일)은 save가 schema.normalize로 한다
  for (const f of fields.value) row[f.key] = form[f.key] === '' ? null : form[f.key];
  await save(def.value.name, [row]);
  showToast('저장했어요');
  back();
}

/** 다른 행이 이 행을 참조하면 삭제 불가 (보관만) */
function referenced(table: string, id: string) {
  return Object.values(TABLES).some((t) =>
    t.fields.some((f) => f.type === 'ref' && f.ref === table && rows(t.name).some((r) => r[f.key] === id)),
  ) || rows('settings').some((r) => r.value === id);
}

async function del() {
  const d = def.value;
  const row = current.value;
  if (!d || !row) return;
  if (referenced(d.name, row.id)) return showToast('사용 중이라 삭제할 수 없어요. 보관을 켜 주세요');
  const ok = await confirmDialog({ message: '삭제할까요?' });
  if (!ok) return;
  await remove(d.name, [row.id]);
  back();
}

const refOptions = (f: Field) =>
  rows(f.ref!).filter((r) => !r.archived).map((r) => ({ value: r.id, label: TABLES[f.ref!]?.title(r, lookup) ?? r.id }));
const connection = getConnection();

async function copyToken() {
  if (!connection) return;
  try {
    await navigator.clipboard.writeText(connection.token);
    showToast('토큰을 복사했어요');
  } catch {
    showToast('복사하지 못했어요');
  }
}

/** 다른 기기에서 열면 바로 연결되는 링크를 공유(휴대폰) 또는 복사 */
async function shareLink() {
  if (!connection) return;
  const ok = await confirmDialog({
    title: '다른 기기 연결',
    message: '이 링크를 연 기기는 가계부를 읽고 쓸 수 있어요. 내 기기로만 보내 주세요.',
    confirmButtonText: '링크 보내기',
  });
  if (!ok) return;
  const url = connectionLink(connection);
  if (navigator.share) {
    // 공유 창을 닫은 것(AbortError)은 실패가 아니다
    return navigator.share({ title: 'yark 연결', url }).catch(() => {});
  }
  try {
    await navigator.clipboard.writeText(url);
    showToast('링크를 복사했어요');
  } catch {
    showToast('복사하지 못했어요');
  }
}
</script>

<template>
  <!-- 테이블 목록 -->
  <template v-if="!def">
    <van-cell-group inset title="관리">
      <van-cell v-for="t in managed" :key="t.name" :title="t.label" is-link @click="go(`settings/${t.name}`)" />
      <van-cell title="개시 잔액" label="기록 시작일 아침의 금액" is-link @click="go('opening')" />
    </van-cell-group>
    <van-cell-group inset title="연결">
      <van-cell title="API" :label="connection?.url.slice(0, 60) + '…'" is-link @click="go('setup')" />
      <van-cell title="다른 기기 연결" label="링크를 열면 그 기기도 바로 연결돼요" is-link @click="shareLink" />
      <van-cell title="API 토큰 복사" label="펀드 시세(Vercel)·seed 스크립트 설정용" is-link @click="copyToken" />
      <van-cell title="다시 불러오기" :value="store.loading ? '불러오는 중' : ''" is-link @click="load" />
    </van-cell-group>
  </template>

  <!-- 행 목록 -->
  <template v-else-if="!rowId">
    <van-cell-group inset :title="def.label">
      <van-cell v-for="(r, i) in list" :key="r.id" :title="def.title(r, lookup)" is-link center @click="go(`settings/${def.name}/${r.id}`)">
        <template v-if="'icon' in r" #icon><CatIcon :icon="r.icon" :size="20" class="list-icon" /></template>
        <template #value>
          <span class="row-end">
            <van-tag v-if="r.archived" plain>보관</van-tag>
            <van-tag v-else-if="def.locked?.(r, thisMonth)" plain type="primary">적용 중</van-tag>
            <!-- 행을 누르면 편집으로 가므로, 버튼 줄에서 클릭이 행까지 올라가지 않게 막는다 -->
            <span v-if="sortable" class="row-end" @click.stop>
              <van-button size="mini" plain aria-label="위로" :disabled="i === 0" @click="move(i, -1)"><PixelIcon name="up" :size="10" /></van-button>
              <van-button size="mini" plain aria-label="아래로" :disabled="i === list.length - 1" @click="move(i, 1)"><PixelIcon name="down" :size="10" /></van-button>
            </span>
          </span>
        </template>
      </van-cell>
    </van-cell-group>
    <div v-if="def.name !== 'settings'" class="actions">
      <van-button block @click="go(`settings/${def.name}/new`)"><span class="btn-row"><PixelIcon name="plus" :size="14" />추가</span></van-button>
    </div>
  </template>

  <!-- 편집 -->
  <template v-else>
    <van-notice-bar v-if="locked" wrapable :scrollable="false" text="이미 적용된 결제일 규칙은 바꿀 수 없어요. 결제일이 바뀌면 '적용 시작 청구월'을 새로 정해 규칙을 추가하세요." />
    <van-cell-group inset :title="isNew ? `${def.label} 추가` : def.label">
      <template v-for="f in fields" :key="f.key">
        <van-cell v-if="f.type === 'boolean'" :title="f.label">
          <template #value><van-switch v-model="form[f.key]" size="20" :disabled="locked" /></template>
        </van-cell>
        <van-cell v-else-if="f.type === 'icon'" :title="f.label" class="icon-field">
          <template #label>
            <div class="icon-grid" role="radiogroup" :aria-label="f.label">
              <button
                v-for="e in iconChoices(form[f.key])" :key="e" type="button" role="radio" :aria-checked="form[f.key] === e"
                :aria-label="e" class="icon-grid__btn" :class="{ on: form[f.key] === e }" @click="form[f.key] = e"
              ><CatIcon :icon="e" :size="24" /></button>
            </div>
          </template>
        </van-cell>
        <van-field v-else :label="f.label">
          <template #input>
            <select v-if="f.type === 'enum'" v-model="form[f.key]" class="native" :disabled="locked">
              <option v-for="o in f.options" :key="o.value" :value="o.value">{{ o.label }}</option>
            </select>
            <select v-else-if="f.type === 'ref'" v-model="form[f.key]" class="native" :disabled="locked">
              <option :value="null">없음</option>
              <option v-for="o in refOptions(f)" :key="o.value" :value="o.value">{{ o.label }}</option>
            </select>
            <input
              v-else
              v-model="form[f.key]"
              class="native"
              :disabled="locked"
              :type="f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : f.type === 'month' ? 'month' : 'text'"
              :placeholder="f.type === 'list' ? '쉼표로 구분' : f.type === 'day' ? '숫자 또는 end(말일)' : ''"
            />
          </template>
        </van-field>
      </template>
    </van-cell-group>
    <div v-if="!locked" class="actions">
      <van-button block type="primary" @click="submit">저장</van-button>
      <van-button v-if="!isNew && def.name !== 'settings'" block plain type="danger" @click="del">삭제</van-button>
    </div>
  </template>
</template>

<style scoped>
.list-icon { margin-right: 10px; }
.row-end { display: inline-flex; align-items: center; gap: 4px; }
.row-end .van-button { width: 28px; height: 28px; padding: 0; }
.icon-grid { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.icon-grid__btn { display: flex; padding: 5px; border: 0; background: #fff; box-shadow: inset 0 0 0 2px var(--line); }
.icon-grid__btn.on { background: linear-gradient(180deg, #a8f0e4, var(--mint)); box-shadow: inset 0 0 0 2px var(--ink); }
.actions { display: flex; flex-direction: column; gap: 8px; padding: 16px; }
.native { width: 100%; border: 0; background-color: transparent; font: inherit; color: inherit; text-align: right; }
</style>
