<script setup lang="ts">
// 책장(#/books): 읽는 중 + 해마다 한 칸. 칸 제목의 기체가 그해의 비행 기록이다
import { computed, ref } from 'vue';
import PixelArt from '../../../core/pixel/PixelArt.vue';
import PixelIcon from '../../../core/pixel/PixelIcon.vue';
import { go } from '../../../core/router';
import BookActions from '../components/BookActions.vue';
import BookSpine from '../components/BookSpine.vue';
import { voyageOf } from '../domain/voyage';
import { drawShip, SHIP_DOTS } from '../pixel/ships';
import { books, formatNumber, shelves } from '../useBooks';

const actions = ref<InstanceType<typeof BookActions>>();
const years = computed(() =>
  shelves.value.years.map((y) => {
    const voyage = voyageOf(books.value, y.year);
    return { ...y, voyage, ship: drawShip(voyage.stage) };
  }),
);
const percent = (page: number, pages: number | null) => (pages ? Math.min(100, (page / pages) * 100) : 0);
</script>

<template>
  <section v-if="shelves.reading.length" class="reading">
    <div class="section-title">읽는 중</div>
    <div v-for="b in shelves.reading" :key="b.id" class="now px-box">
      <button type="button" class="now__info" @click="go(`books/${b.id}`)">
        <span class="now__title">{{ b.title }}</span>
        <span v-if="b.author" class="muted">{{ b.author }}</span>
        <span v-if="b.pages" class="bar"><span class="bar__fill" :style="{ width: `${percent(b.currentPage, b.pages)}%` }" /></span>
        <span class="muted">{{ b.currentPage }}<template v-if="b.pages"> / {{ b.pages }}</template>쪽</span>
      </button>
      <van-button size="small" @click="actions?.record(b)">쪽수 기록</van-button>
    </div>
  </section>

  <section v-for="y in years" :key="y.year" class="year">
    <header class="year__head">
      <PixelArt :art="y.ship" :width="SHIP_DOTS.width * 0.5" :height="SHIP_DOTS.height * 0.5" class="year__ship" />
      <div>
        <div class="year__title">{{ y.year }} · {{ y.voyage.name }}</div>
        <div class="muted">{{ y.voyage.count }}권 · {{ formatNumber(y.voyage.km) }}km<template v-if="y === years[0] && y.voyage.remaining"> · 다음 기체까지 {{ y.voyage.remaining }}권</template></div>
      </div>
    </header>
    <div class="shelf"><BookSpine v-for="b in y.books" :key="b.id" :book="b" @click="go(`books/${b.id}`)" /></div>
  </section>

  <section v-if="shelves.undated.length" class="year">
    <div class="section-title">완독일 모름</div>
    <div class="shelf"><BookSpine v-for="b in shelves.undated" :key="b.id" :book="b" @click="go(`books/${b.id}`)" /></div>
  </section>

  <div class="add"><van-button block type="primary" @click="go('books/new')"><span class="btn-row"><PixelIcon name="plus" :size="14" />책 추가</span></van-button></div>
  <BookActions ref="actions" />
</template>

<style scoped>
.muted { color: var(--ink-2); font-size: 12px; }
.section-title { padding: 16px 16px 8px; font-size: 12px; }
.now { display: flex; align-items: center; gap: 12px; margin: 0 16px 12px; padding: 12px; }
.now__info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 5px; padding: 0; border: 0; background: none; font: inherit; color: inherit; text-align: left; }
.now__title { font-family: var(--title-font); font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.now .van-button { flex: none; }
.bar { height: 10px; background: #efe6ff; box-shadow: inset 0 0 0 2px var(--ink); overflow: hidden; }
.bar__fill { display: block; height: 100%; background: repeating-linear-gradient(90deg, var(--mint) 0 6px, #a8f0e4 6px 8px); }
.year { margin-top: 12px; }
.year__head { display: flex; align-items: center; gap: 4px; padding: 0 16px 4px 6px; }
.year__ship { flex: none; }
.year__title { font-family: var(--title-font); font-size: 14px; margin-bottom: 3px; }
/* 한 줄 = 책 183px + 선반 9px + 위 여백 12px. 책이 넘쳐 줄이 바뀌면 선반도 이어서 그린다 */
.shelf {
  display: flex; flex-wrap: wrap; align-content: flex-start; min-height: 204px; margin: 0 16px; padding: 0 8px 0 9.5px; box-sizing: border-box;
  background: linear-gradient(transparent 195px, var(--ink) 195px 196.5px, #a85a9a 196.5px 202.5px, var(--ink) 202.5px) 0 0 / 100% 204px;
}
.shelf > * { margin-top: 12px; margin-bottom: 9px; }
.add { padding: 20px 16px; }
</style>
