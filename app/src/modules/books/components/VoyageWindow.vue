<script setup lang="ts">
// 홈의 비행선창: 올해의 기체와 권수·거리·연료. 어디를 눌러도 책장으로 간다
import { formatNumber, finishedToday, isReading, voyage } from '../useBooks';
import VoyageScene from './VoyageScene.vue';

defineEmits<{ open: [] }>();
</script>

<template>
  <section class="voyage-win win">
    <div class="win__bar">
      <span>my_voyage.exe</span>
      <span class="win__btns" aria-hidden="true"><i>_</i><i>□</i><i>×</i></span>
    </div>
    <div class="scene"><VoyageScene :stage="voyage.stage" :on="isReading" :shower="finishedToday" /></div>
    <div class="info">
      <span class="info__label">{{ voyage.year }}년 항해 · {{ voyage.name }}</span>
      <span class="info__value">{{ voyage.count }}권 · {{ formatNumber(voyage.km) }}km</span>
      <span v-if="voyage.remaining" class="fuel">
        연료
        <span class="fuel__cells" aria-hidden="true"><i v-for="i in voyage.total" :key="i" :class="{ full: i <= voyage.filled }" /></span>
        다음 기체까지 {{ voyage.remaining }}권
      </span>
    </div>
    <button type="button" class="win__cover" aria-label="책장 열기" @click="$emit('open')" />
  </section>
</template>

<style scoped>
.voyage-win { position: relative; margin: 18px 16px 12px; }
.scene { margin: 0 2px; }
.info { padding: 9px 14px 11px; display: flex; flex-direction: column; gap: 4px; }
.info__label { font-size: 11px; color: var(--ink-2); }
.info__value { font-size: 18px; font-weight: 700; }
.fuel { display: flex; align-items: center; gap: 6px; font-size: 12px; }
.fuel__cells { display: inline-flex; gap: 2px; }
.fuel__cells i { width: 13px; height: 10px; background: #efe6ff; box-shadow: inset 0 0 0 2px var(--ink); }
.fuel__cells i.full { background: var(--mint); }
</style>
