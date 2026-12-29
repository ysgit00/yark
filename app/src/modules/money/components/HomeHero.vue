<script setup lang="ts">
// 행성창: Y2K 창 안의 배경 장면 + 행성 + 가용 현금. 홈에서는 link로 창 전체가 가계부로 가는 버튼이 된다
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { STAGES } from '../domain/planet';
import { formatWon } from '../format';
import { budget, cash, planet, savedCount, todoCount } from '../useMoney';
import { drawPlanet, drawScene, PLANET_DOTS } from './pixel/art';
import { useSky } from '../../../core/pixel/scene';
import PixelArt from '../../../core/pixel/PixelArt.vue';

defineProps<{ link?: boolean }>();
defineEmits<{ open: [] }>();

const SCENE_H = 172;
const DOT = 1.5; // 장면과 행성의 도트 크기(px)
const PLANET_W = PLANET_DOTS.width * DOT;
const PLANET_H = PLANET_DOTS.height * DOT;

const sceneEl = ref<HTMLElement>();
const sceneW = ref(346);
const sky = useSky();
let observer: ResizeObserver | undefined;
onMounted(() => {
  observer = new ResizeObserver(([entry]) => (sceneW.value = Math.round(entry!.contentRect.width)));
  if (sceneEl.value) observer.observe(sceneEl.value);
});
onBeforeUnmount(() => observer?.disconnect());

const sceneArt = computed(() => drawScene(sky.value, Math.round(sceneW.value / DOT), Math.round(SCENE_H / DOT), planet.value.shower));
const planetArt = computed(() => drawPlanet(planet.value.stage, planet.value.surface, planet.value.progress));

const short = (n: number) => (n >= 100_000_000 ? `${n / 100_000_000}억` : n > 0 ? `${n / 10_000_000}천만` : '0원');
const lines = computed(() => {
  const p = planet.value;
  const next = STAGES[p.stage + 1];
  const out = [`${p.stage}단계 · ${STAGES[p.stage]!.name}`, next && p.remaining !== null ? `${short(next.min)}까지 ${formatWon(p.remaining)}` : '최고 단계'];
  if (p.pace !== null) {
    out.push(
      p.pace === Infinity ? '예산 초과' : p.pace < 0.9 ? `예산보다 ${Math.round((1 - p.pace) * 100)}% 덜 쓰는 중` : p.pace <= 1.1 ? '예산대로 쓰는 중' : `예산보다 ${Math.round((p.pace - 1) * 100)}% 빠름`,
    );
  }
  return out;
});

// 행성을 누르면 상태 한 줄 (5초)
const bubble = ref(false);
let bubbleTimer: ReturnType<typeof setTimeout> | undefined;
function toggleBubble() {
  bubble.value = !bubble.value;
  clearTimeout(bubbleTimer);
  if (bubble.value) bubbleTimer = setTimeout(() => (bubble.value = false), 5000);
}

// 저장하면 별 하나가 행성으로 날아가 흡수
const flying = ref(0);
watch(savedCount, () => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  flying.value++;
  const id = flying.value;
  setTimeout(() => flying.value === id && (flying.value = 0), 600);
});
</script>

<template>
  <section class="hero">
    <div class="win">
      <div class="win__bar">
        <span>my_planet.exe</span>
        <span class="win__btns" aria-hidden="true"><i>_</i><i>□</i><i>×</i></span>
      </div>
      <div ref="sceneEl" class="scene">
        <PixelArt :art="sceneArt.sky" :width="sceneW" :height="SCENE_H" />
        <PixelArt v-for="(g, i) in sceneArt.glow" :key="i" :art="g" :width="sceneW" :height="SCENE_H" class="layer glow" />
        <div class="layer clouds">
          <PixelArt v-for="i in 2" :key="i" :art="sceneArt.clouds" :width="sceneW" :height="SCENE_H" />
        </div>
        <PixelArt :art="sceneArt.land" :width="sceneW" :height="SCENE_H" class="layer" />
      </div>
      <div class="cash">
        <span class="cash__label">가용 현금</span>
        <span class="cash__value">{{ formatWon(cash) }}</span>
        <span v-if="budget" class="cash__day">오늘 쓸 돈 하루 {{ formatWon(budget.perDay) }}</span>
        <span v-if="link && todoCount" class="cash__todo">할 일 {{ todoCount }}</span>
      </div>
    </div>
    <!-- 행성은 창 밖으로 조금 삐져나오도록 창(clip-path) 바깥에 둔다 -->
    <button class="planet" type="button" :aria-label="lines.join(', ')" :tabindex="link ? -1 : undefined" @click="toggleBubble">
      <PixelArt :art="planetArt" :width="PLANET_W" :height="PLANET_H" />
    </button>
    <div v-if="bubble" class="bubble px-box" role="status">
      <span class="bubble__title">{{ lines[0] }}</span>
      <span v-for="l in lines.slice(1)" :key="l">{{ l }}</span>
    </div>
    <span v-if="flying" :key="flying" class="fly-star" aria-hidden="true" />
    <button v-if="link" type="button" class="win__cover" :aria-label="todoCount ? `가계부 열기, 할 일 ${todoCount}개` : '가계부 열기'" @click="$emit('open')" />
  </section>
</template>

<style scoped>
.hero { position: relative; margin: 12px 16px; }
.scene { position: relative; height: 172px; margin: 0 2px; overflow: hidden; }
/* 행성은 머무는 집: 땅은 그대로 두고 구름만 비행선창보다 훨씬 느리게 흐른다 */
.layer { position: absolute; left: 0; top: 0; }
.clouds { display: flex; width: max-content; animation: drift 120s linear infinite; }
.clouds > * { flex: none; }
.glow { animation: twinkle 7s steps(1) infinite; }
.glow + .glow { animation-delay: -3s; }
@keyframes drift { to { transform: translateX(-50%); } }
@keyframes twinkle { 0% { visibility: visible; } 80% { visibility: hidden; } 90% { visibility: visible; } }
.planet {
  position: absolute; left: -48px; top: 21px; z-index: 1; padding: 0; border: 0; background: none; cursor: pointer;
  animation: bob 2.4s steps(2) infinite alternate;
}
@keyframes bob { from { transform: translateY(2px); } to { transform: translateY(-2px); } }
.bubble__title { display: block; font-family: var(--title-font); font-size: 14px; }
.bubble {
  position: absolute; right: 12px; top: 142px; z-index: 2; padding: 6px 9px; display: flex; flex-direction: column;
  font-size: 11px; line-height: 1.5;
}
.fly-star {
  position: absolute; width: 8px; height: 8px; background: #ffe27a; box-shadow: 0 0 0 2px #fff3b0;
  left: 86px; top: 92px; z-index: 2; animation: fly 0.6s steps(8) forwards;
}
@keyframes fly {
  from { transform: translate(220px, -70px); opacity: 1; }
  80% { opacity: 1; }
  to { transform: translate(0, 0) scale(0.4); opacity: 0; }
}
.cash { padding: 10px 14px 12px; display: flex; flex-direction: column; gap: 3px; }
.cash__label { font-size: 11px; color: var(--ink-2); }
.cash__value { font-size: 24px; font-weight: 700; }
.cash__day { margin-top: 3px; font-size: 13px; color: var(--income); }
.cash__todo { margin-top: 3px; font-size: 13px; color: var(--pink-dark); }
@media (prefers-reduced-motion: reduce) {
  .planet, .clouds, .glow { animation: none; }
}
</style>
