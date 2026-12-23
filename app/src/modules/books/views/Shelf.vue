<script lang="ts">
import { ref } from 'vue';

// 책 화면에 다녀와도 보던 해가 그대로이도록 화면 밖에 둔다. null이면 올해
const picked = ref<string | null>(null);
const VIEW_KEY = 'yark:books-view';
const asList = ref(localStorage.getItem(VIEW_KEY) === 'list');
/** 책을 열 때의 스크롤 위치. 돌아오면 한 번 되돌린다 */
let leftAt = 0;
</script>

<script setup lang="ts">
// 책장(#/books): 읽는 중 + 고른 해의 책. 책장(책등)이나 목록으로 본다
import { computed, nextTick, onMounted } from 'vue';
import PixelArt from '../../../core/pixel/PixelArt.vue';
import PixelIcon from '../../../core/pixel/PixelIcon.vue';
import { go } from '../../../core/router';
import BookActions from '../components/BookActions.vue';
import BookRow from '../components/BookRow.vue';
import BookSpine from '../components/BookSpine.vue';
import { byline } from '../domain/edit';
import { ALL, listOf, periodsOf, UNDATED } from '../domain/shelf';
import { voyageOf } from '../domain/voyage';
import { drawShip, SHIP_DOTS } from '../pixel/ships';
import { books, formatNumber, shelves, thisYear } from '../useBooks';
import { coverUrl } from '../yes24';

const actions = ref<InstanceType<typeof BookActions>>();
const percent = (page: number, pages: number | null) => (pages ? Math.min(100, (page / pages) * 100) : 0);

const periods = computed(() => periodsOf(shelves.value, asList.value));
/** 고른 기간이 없어졌으면(책을 지웠거나, 전체를 보다 책장으로 바꿨거나) 올해 */
const period = computed({
  get: () => (picked.value && periods.value.includes(picked.value) ? picked.value : thisYear.value),
  set: (p) => (picked.value = p),
});
const index = computed(() => periods.value.indexOf(period.value));
const move = (n: number) => (period.value = periods.value[index.value + n]!);
const label = (p: string) => (p === ALL ? '전체' : p === UNDATED ? '완독일 모름' : `${p}년`);
function show(list: boolean) {
  asList.value = list;
  localStorage.setItem(VIEW_KEY, list ? 'list' : 'shelf');
}

function open(id: string) {
  leftAt = window.scrollY;
  go(`books/${id}`);
}
onMounted(async () => {
  const y = leftAt;
  leftAt = 0;
  await nextTick();
  if (y) window.scrollTo(0, y);
});

const groups = computed(() => listOf(shelves.value, period.value));
const shelf = computed(() => (period.value === UNDATED ? shelves.value.undated : shelves.value.years.find((y) => y.year === period.value)?.books ?? []));
const voyage = computed(() => (/^\d/.test(period.value) ? voyageOf(books.value, period.value) : null));
const ship = computed(() => voyage.value && drawShip(voyage.value.stage));
const count = computed(() => groups.value.reduce((n, g) => n + g.books.length, 0));
</script>

<template>
  <section v-if="shelves.reading.length" class="reading">
    <div class="section-title">읽는 중</div>
    <div v-for="b in shelves.reading" :key="b.id" class="now px-box">
      <img v-if="b.itemId" :src="coverUrl(b.itemId)" alt="" class="now__cover" />
      <button type="button" class="now__info" @click="open(b.id)">
        <span class="now__title">{{ b.title }}</span>
        <span v-if="byline(b)" class="muted">{{ byline(b) }}</span>
        <span v-if="b.pages" class="bar"><span class="bar__fill" :style="{ width: `${percent(b.currentPage, b.pages)}%` }" /></span>
        <span class="muted">{{ b.currentPage }}<template v-if="b.pages"> / {{ b.pages }}</template>쪽</span>
      </button>
      <van-button size="small" @click="actions?.record(b)">쪽수 기록</van-button>
    </div>
  </section>

  <div class="tools">
    <div class="period">
      <van-button size="small" aria-label="이전 해" :disabled="index >= periods.length - 1" @click="move(1)"><PixelIcon name="left" :size="12" /></van-button>
      <select v-model="period" class="period__label" aria-label="기간">
        <option v-for="p in periods" :key="p" :value="p">{{ label(p) }}</option>
      </select>
      <van-button size="small" aria-label="다음 해" :disabled="index <= 0" @click="move(-1)"><PixelIcon name="right" :size="12" /></van-button>
    </div>
    <div class="seg" role="group" aria-label="보기">
      <button type="button" :class="{ on: !asList }" :aria-pressed="!asList" @click="show(false)">책장</button>
      <button type="button" :class="{ on: asList }" :aria-pressed="asList" @click="show(true)">목록</button>
    </div>
    <van-button size="small" type="primary" class="add" aria-label="책 추가" @click="go('books/new')"><span class="btn-row"><PixelIcon name="plus" :size="14" />추가</span></van-button>
  </div>

  <header class="head px-box">
    <template v-if="voyage && ship">
      <PixelArt :art="ship" :width="(SHIP_DOTS.width * 2) / 3" :height="(SHIP_DOTS.height * 2) / 3" class="head__ship" />
      <div>
        <div class="head__title">{{ voyage.name }}</div>
        <div class="muted">{{ voyage.count }}권 · {{ formatNumber(voyage.km) }}km</div>
        <div v-if="period === thisYear && voyage.remaining" class="muted">다음 기체까지 {{ voyage.remaining }}권</div>
      </div>
    </template>
    <div v-else class="head__title head__count">{{ label(period) }} · {{ count }}권</div>
  </header>

  <div v-if="!asList" class="shelf"><BookSpine v-for="b in shelf" :key="b.id" :book="b" @click="open(b.id)" /></div>
  <template v-else>
    <section v-for="g in groups" :key="g.period" class="group">
      <div v-if="period === ALL" class="section-title">{{ label(g.period) }} · {{ g.books.length }}권</div>
      <div class="list px-box"><BookRow v-for="b in g.books" :key="b.id" :book="b" @click="open(b.id)" /></div>
    </section>
  </template>
  <p v-if="!count" class="empty muted">{{ books.length ? '아직 완독한 책이 없어요' : '+를 눌러 첫 책을 추가하세요' }}</p>
  <BookActions ref="actions" />
</template>

<style scoped>
.muted { color: var(--ink-2); font-size: 12px; }
.section-title { padding: 16px 16px 8px; font-size: 12px; }
.now { display: flex; align-items: center; gap: 12px; margin: 0 16px 12px; padding: 12px; }
.now__cover { flex: none; width: 48px; height: 70px; object-fit: cover; box-shadow: 0 0 0 1.5px var(--ink); }
.now__info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; padding: 0; border: 0; background: none; font: inherit; color: inherit; text-align: left; }
.now__title { font-family: var(--title-font); font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.now .van-button { flex: none; }
.bar { height: 10px; background: #efe6ff; box-shadow: inset 0 0 0 2px var(--ink); overflow: hidden; }
.bar__fill { display: block; height: 100%; background: repeating-linear-gradient(90deg, var(--mint) 0 6px, #a8f0e4 6px 8px); }
.tools { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; padding: 14px 16px 0; }
.period { display: flex; align-items: center; gap: 2px; margin-right: auto; }
.period .van-button { width: 32px; height: 36px; padding: 0; }
.tools .seg button { height: 36px; }
.period__label { min-width: 68px; height: 32px; padding: 0 4px; border: 0; background: none; color: inherit; font-family: var(--title-font); font-size: 14px; text-align: center; text-align-last: center; appearance: none; cursor: pointer; }
.add { height: 36px; padding: 0 12px; font-size: 13px; }
.head { display: flex; align-items: center; gap: 10px; margin: 12px 16px 8px; padding: 6px 12px 6px 8px; }
.head__ship { flex: none; }
.head__title { font-family: var(--title-font); font-size: 14px; }
.head .muted { margin-top: 4px; }
.head__count { padding: 8px 6px; }
.list { margin: 0 16px 4px; }
.empty { margin: 0; padding: 16px; text-align: center; }
/* 한 줄 = 책 183px + 선반 9px + 위 여백 12px. 책이 넘쳐 줄이 바뀌면 선반도 이어서 그린다 */
.shelf {
  display: flex; flex-wrap: wrap; align-content: flex-start; min-height: 204px; margin: 0 16px; padding: 0 8px 0 9.5px; box-sizing: border-box;
  background: linear-gradient(transparent 195px, var(--ink) 195px 196.5px, #a85a9a 196.5px 202.5px, var(--ink) 202.5px) 0 0 / 100% 204px;
}
.shelf > * { margin-top: 12px; margin-bottom: 9px; }
</style>
