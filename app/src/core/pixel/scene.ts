// 행성창과 비행선창이 함께 쓰는 하늘과 땅: 시간대별 색, 별, 줄무늬 태양, 구름 띠, 산맥, 원근 격자
import { onBeforeUnmount, onMounted, ref } from 'vue';
import type { Canvas } from './canvas';

/** 시간대별 하늘: 아침 6~11시, 낮 11~17시, 저녁 17~20시, 밤 */
export type Sky = 'morning' | 'day' | 'evening' | 'night';
export const skyOf = (hour: number): Sky => (hour >= 6 && hour < 11 ? 'morning' : hour >= 11 && hour < 17 ? 'day' : hour >= 17 && hour < 20 ? 'evening' : 'night');

/** 지금 시간대의 하늘 (5분마다 확인) */
export function useSky() {
  const now = () => skyOf(new Date().getHours());
  const sky = ref(now());
  let clock: ReturnType<typeof setInterval> | undefined;
  onMounted(() => (clock = setInterval(() => (sky.value = now()), 5 * 60_000)));
  onBeforeUnmount(() => clearInterval(clock));
  return sky;
}

export interface SkyPalette {
  bands: string[]; sun: string[]; mb: string; mbr: string; mf: string; mfr: string; floor: string; grid: string; gridFar: string;
  cloud: string; cloudS: string; stars: number; moon: string; moonS: string; meteor: boolean; sunOn: boolean;
}
export const SKIES: Record<Sky, SkyPalette> = {
  morning: { bands: ['#7FC4FF', '#94D0FF', '#AEDCFF', '#C9E6FF', '#E3EDFF', '#FFE6DC', '#FFD2BE', '#FFC1A4'], sun: ['#FFFBE0', '#FFF1B0', '#FFE08A', '#FFCB7A', '#FFB37A'], mb: '#9C8CE6', mbr: '#FFFFFF', mf: '#7462C9', mfr: '#FFD2E6', floor: '#5B48B0', grid: '#FFFFFF', gridFar: '#B9AEF0', cloud: '#FFFFFF', cloudS: '#FFE3EC', stars: 0, moon: '#FFFFFF', moonS: '#DDE6FF', meteor: false, sunOn: true },
  day: { bands: ['#7A6BFF', '#8676FF', '#9584FF', '#A594FF', '#B6A5FF', '#C8B7FF', '#DCCBFF', '#EBDDFF'], sun: ['#FFFFFF', '#FFF8D6', '#FFEFA8', '#FFE27A', '#FFD36B'], mb: '#8A74E8', mbr: '#FFFFFF', mf: '#6750D0', mfr: '#FFC3E6', floor: '#4F38A8', grid: '#FF8FD8', gridFar: '#9E7FE0', cloud: '#FFFFFF', cloudS: '#E9DDFF', stars: 10, moon: '#FFFFFF', moonS: '#E2D9FF', meteor: false, sunOn: true },
  evening: { bands: ['#4B2FB0', '#6A3CC8', '#8E45CF', '#B54FCB', '#DB5DC0', '#F772B0', '#FF8FA8', '#FFB09A'], sun: ['#FFF0A0', '#FFD27A', '#FFB070', '#FF8A6E', '#FF6E8A'], mb: '#7A3FB8', mbr: '#FF9CD0', mf: '#4A2290', mfr: '#FF6FB5', floor: '#2E1462', grid: '#FF5FC0', gridFar: '#B14DB5', cloud: '#FFC3D8', cloudS: '#E88AC0', stars: 40, moon: '#F3E9FF', moonS: '#C9B6EE', meteor: true, sunOn: true },
  night: { bands: ['#0D0726', '#130A33', '#190D40', '#21114E', '#2A165E', '#341B6E', '#40217F', '#4E2890'], sun: ['#FFF6D8', '#F3E6C4', '#E6D6B0', '#D8C69E', '#C9B68E'], mb: '#2B1660', mbr: '#7F5CFF', mf: '#1C0E45', mfr: '#FF5FC0', floor: '#120830', grid: '#FF4FB8', gridFar: '#7A2E9A', cloud: '#3A2475', cloudS: '#2C1A5E', stars: 90, moon: '#FFF6D8', moonS: '#CFC3A8', meteor: true, sunOn: false },
};

/** 늘 같은 그림이 나오는 난수 */
export const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

const put = (c: Canvas, x: number, y: number, col: string) => c.put(x, y, col, Math.round);

/** 위에서 h까지 색 띠, 경계는 점을 섞는다 */
export function skyBands(c: Canvas, bands: string[], h: number) {
  c.rect(0, 0, c.W, h, (x, y) => {
    const t = (y / h) * bands.length, b = Math.floor(t), f = t - b;
    return bands[Math.min(bands.length - 1, b + ((f > 0.7 && (x + y) % 2 === 0) || (f > 0.85 && (x + y) % 2 === 1) ? 1 : 0))]!;
  });
}
/** glow를 주면 큰 별의 십자 빛을 그 판들에 번갈아 나눠 그린다 (깜빡이게 할 때) */
export function stars(c: Canvas, density: number, h: number, rnd: () => number, glow = [c]) {
  let n = 0;
  for (let i = 0; i < (density * c.W) / 230; i++) {
    const x = Math.floor(rnd() * c.W), y = Math.floor(rnd() * h), big = rnd() < 0.14;
    put(c, x, y, '#FFFFFF');
    if (!big) continue;
    const on = glow[n++ % glow.length]!;
    [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([a, b]) => put(on, x + a!, y + b!, '#E9DDFF'));
  }
}
/** 지평선에 걸린 줄무늬 태양, 밤엔 초승달 */
export function sunOrMoon(c: Canvas, P: SkyPalette, sx: number, hz: number, sr: number) {
  if (P.sunOn) {
    for (let y = Math.floor(hz - sr); y < hz; y++) {
      const k = (hz - y) / sr;
      if ([0.1, 0.2, 0.31, 0.43].some((gp, i) => k > gp && k <= gp + 0.015 * (5 - i) + 0.02)) continue;
      const band = P.sun[Math.min(P.sun.length - 1, Math.floor((1 - k) * P.sun.length))]!;
      for (let x = Math.floor(sx - sr); x <= sx + sr; x++) {
        const dx = x + 0.5 - sx, dy = y + 0.5 - hz;
        if (dx * dx + dy * dy <= sr * sr) put(c, x, y, band);
      }
    }
    return;
  }
  const cy = hz - sr * 1.1, cr = sr * 0.55;
  c.ellipse(sx, cy, cr, cr, (x, y) => ((x + 0.5 - sx - cr * 0.45) ** 2 + (y + 0.5 - cy - cr * 0.2) ** 2 > cr * cr * 0.8 ? P.sun[0]! : null));
}
export function cloudBand(c: Canvas, P: SkyPalette, x0: number, x1: number, cy: number, thick: number) {
  const y = Math.round(cy);
  for (let x = Math.round(x0); x <= x1; x++) {
    put(c, x, y, P.cloud);
    if (thick > 1) put(c, x, y + 1, P.cloudS);
  }
  for (let x = Math.round(x0) + 4; x <= x1 - 6; x++) put(c, x, y - 1, P.cloud);
}
export function meteor(c: Canvas, P: SkyPalette, x: number, y: number, len: number) {
  for (let i = 0; i < len; i++) put(c, x - i, y - i * 0.45, i < 2 ? '#FFFFFF' : i < len / 2 ? P.cloud : P.cloudS);
}
/** 지평선 hz 위로 산맥 두 겹(태양 주변은 낮게), 아래로 원근 격자. size는 산과 격자의 크기 기준 */
export function land(c: Canvas, P: SkyPalette, hz: number, size: number, sx: number, sr: number) {
  const { W, H } = c;
  const ridge = (fn: (x: number) => number, body: string, top: string) => {
    for (let x = 0; x < W; x++) {
      const t = Math.round(fn(x));
      for (let y = t; y < hz; y++) put(c, x, y, y === t ? top : body);
    }
  };
  ridge((x) => hz - (size * 0.1 + size * 0.05 * Math.sin(x / 9) + size * 0.035 * Math.sin(x / 4.3 + 1)) * Math.min(1, Math.abs(x - sx) / (sr * 1.5)), P.mb, P.mbr);
  ridge((x) => hz - (size * 0.04 + size * 0.04 * Math.sin(x / 6 + 2) + size * 0.02 * Math.sin(x / 2.7)) * Math.min(1, Math.abs(x - sx) / (sr * 2)), P.mf, P.mfr);
  const depth = size * 0.36;
  c.rect(0, hz, W, H - hz, P.floor);
  const gridColor = (y: number) => (y - hz < depth * 0.2 ? P.gridFar : P.grid);
  [1, 3, 6, 10, 15, 21, 28, 36, 45, 55].forEach((o) => {
    const y = hz + Math.round((o * depth) / 42);
    c.rect(0, y, W, 1, gridColor(y));
  });
  // 세로선: 옆으로 누운 선도 끊기지 않게 다음 줄까지 잇고, 선끼리 뭉칠 만큼 좁은 곳은 비운다
  const gap = Math.max(10, W / 13);
  for (let i = -26; i <= 26; i++) for (let y = hz + 1; y < H; y++) {
    if ((y - hz) * 0.32 < Math.abs(i)) continue;
    const a = Math.round(sx + (i * gap * (y - hz)) / depth), b = Math.round(sx + (i * gap * (y + 1 - hz)) / depth);
    c.rect(Math.min(a, i < 0 ? b + 1 : a), y, Math.max(1, Math.abs(b - a)), 1, gridColor(y));
  }
  c.rect(0, hz, W, 1, P.sun[1]!);
}
