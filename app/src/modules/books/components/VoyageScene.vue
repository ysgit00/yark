<script setup lang="ts">
// 비행선 장면: 멈춘 하늘 + 흐르는 가까운 배경 + 기체. 평소에는 천천히 떠가고, on이면(읽는 중인 책이 있으면) 불이 켜지고 빨라진다
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import PixelArt from '../../../core/pixel/PixelArt.vue';
import { useSky } from '../../../core/pixel/scene';
import { drawShip, frameMs, POSES, SHIP_DOTS } from '../pixel/ships';
import { drawFar, drawNear, flowsDown } from '../pixel/sky';

const props = defineProps<{ stage: number; on: boolean; shower?: boolean }>();
const DOT = 1.5; // 행성과 같은 도트 크기(px)
const H = 120;

const sky = useSky();
const el = ref<HTMLElement>();
const width = ref(324);
let observer: ResizeObserver | undefined;
onMounted(() => {
  observer = new ResizeObserver(([entry]) => (width.value = Math.round(entry!.contentRect.width) || width.value));
  if (el.value) observer.observe(el.value);
});
onBeforeUnmount(() => observer?.disconnect());

const dots = computed(() => Math.round(width.value / DOT));
const far = computed(() => drawFar(props.stage, dots.value, H / DOT, sky.value, props.shower));
const near = computed(() => drawNear(props.stage, dots.value, H / DOT, sky.value));
const frames = computed(() => (props.on ? [drawShip(props.stage, true, 0), drawShip(props.stage, true, 1)] : [drawShip(props.stage)]));
const down = computed(() => flowsDown(props.stage));
const shipStyle = computed(() => {
  const { x, y } = POSES[props.stage]!;
  return {
    left: `${Math.round(x * dots.value - SHIP_DOTS.width / 2) * DOT}px`,
    top: `${Math.round((y * H) / DOT - SHIP_DOTS.height / 2) * DOT}px`,
    '--ms': `${frameMs(props.stage) * 2}ms`,
  };
});
</script>

<template>
  <div ref="el" class="voyage" :class="{ on }" :style="{ height: `${H}px`, '--w': `${width}px`, '--h': `${H}px` }">
    <PixelArt :art="far" :width="width" :height="H" />
    <div class="near" :class="{ down }">
      <PixelArt v-for="i in down ? 4 : 2" :key="i" :art="near" :width="width" :height="H" />
    </div>
    <div class="ship" :style="shipStyle">
      <PixelArt v-for="(f, i) in frames" :key="i" :art="f" :width="SHIP_DOTS.width * DOT" :height="SHIP_DOTS.height * DOT" :class="`frame${i}`" />
    </div>
  </div>
</template>

<style scoped>
.voyage { position: relative; overflow: hidden; }
.near { position: absolute; left: 0; top: 0; width: calc(var(--w) * 2); display: flex; flex-wrap: wrap; }
.near.down { top: calc(var(--h) * -1); }
.near > * { flex: none; }
.ship { position: absolute; }
.ship > * { position: absolute; left: 0; top: 0; }
.frame1 { visibility: hidden; }
.near { animation: flow 45s linear infinite; }
.near.down { animation: flow-down 30s linear infinite; }
.ship { animation: bob 4s steps(4) infinite alternate; }
.on .near { animation-duration: 14s; }
.on .near.down { animation-duration: 9s; }
.on .ship { animation-duration: 2.4s; }
.on .frame0 { animation: swap var(--ms) steps(1) infinite; }
.on .frame1 { animation: swap var(--ms) steps(1) calc(var(--ms) / -2) infinite; }
@keyframes flow { to { transform: translateX(calc(var(--w) * -1)); } }
@keyframes flow-down { to { transform: translate(calc(var(--w) * -1), var(--h)); } }
@keyframes bob { from { transform: translateY(3px); } to { transform: translateY(-3px); } }
@keyframes swap { 0% { visibility: visible; } 50% { visibility: hidden; } }
@media (prefers-reduced-motion: reduce) { .voyage * { animation: none !important; } }
</style>
