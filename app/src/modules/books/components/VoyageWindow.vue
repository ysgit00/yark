<script setup lang="ts">
// 비행선창: 그해의 기체와 권수·거리·연료. 홈에서는 어디를 눌러도 책장으로 가고(link), 책장에서는 글을 줄여 낮게 둔다
import { computed } from 'vue';
import { voyageOf } from '../domain/voyage';
import { books, formatNumber, finishedToday, isReading, thisYear } from '../useBooks';
import VoyageScene from './VoyageScene.vue';

const props = defineProps<{ year?: string; link?: boolean }>();
defineEmits<{ open: [] }>();
const voyage = computed(() => voyageOf(books.value, props.year ?? thisYear.value));
/** 지난해의 기체는 불이 꺼져 있고 연료도 없다 */
const current = computed(() => voyage.value.year === thisYear.value);
</script>

<template>
  <section class="voyage-win win">
    <div class="win__bar">
      <span>my_voyage.exe</span>
      <span class="win__btns" aria-hidden="true"><i>_</i><i>□</i><i>×</i></span>
    </div>
    <div class="scene"><VoyageScene :stage="voyage.stage" :on="current && isReading" :shower="current && finishedToday" /></div>
    <div class="info">
      <template v-if="link">
        <span class="info__label">{{ voyage.year }}년 항해 · {{ voyage.name }}</span>
        <span class="info__value">{{ voyage.count }}권 · {{ formatNumber(voyage.km) }}km</span>
      </template>
      <span v-else class="info__line"><b>{{ voyage.name }}</b>{{ voyage.count }}권 · {{ formatNumber(voyage.km) }}km</span>
      <span v-if="current && voyage.remaining" class="fuel">
        연료
        <span class="fuel__cells" aria-hidden="true"><i v-for="i in voyage.total" :key="i" :class="{ full: i <= voyage.filled }" /></span>
        다음 기체까지 {{ voyage.remaining }}권
      </span>
      <!-- 해를 넘겨도 창 높이가 같아야 아래의 화살표가 움직이지 않는다 -->
      <span v-else-if="!link" class="fuel">{{ voyage.year }}년 항해 {{ current ? '중' : '완료' }}</span>
    </div>
    <button v-if="link" type="button" class="win__cover" aria-label="책장 열기" @click="$emit('open')" />
  </section>
</template>

<style scoped>
.voyage-win { position: relative; margin: 18px 16px 12px; }
.scene { margin: 0 2px; }
.info { padding: 9px 14px 11px; display: flex; flex-direction: column; gap: 4px; }
.info__label { font-size: 11px; color: var(--ink-2); }
.info__value { font-size: 18px; font-weight: 700; }
.info__line { display: flex; justify-content: space-between; font-size: 13px; }
.info__line b { font-family: var(--title-font); font-weight: 400; font-size: 14px; }
.fuel { display: flex; align-items: center; gap: 6px; font-size: 12px; }
.fuel__cells { display: inline-flex; gap: 2px; }
.fuel__cells i { width: 13px; height: 10px; background: #efe6ff; box-shadow: inset 0 0 0 2px var(--ink); }
.fuel__cells i.full { background: var(--mint); }
</style>
