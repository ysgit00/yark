// 홈 그림: 행성과 배경 장면
import type { Surface } from '../../domain/planet';
import { Canvas } from '../../../../core/pixel/canvas';
import { HALO, MINT, MOON, ORANGE, PINK, RED, ROCK, VIOLET, type Material } from '../../../../core/pixel/materials';
import { cloudBand, land, meteor, random, SKIES, skyBands, stars, sunOrMoon, type Sky } from '../../../../core/pixel/scene';
import type { Art } from '../../../../core/pixel/PixelArt.vue';

// ── 행성 ───────────────────────────────────────────────
const SURFACES: Record<Surface, Material> = { clear: MINT, normal: VIOLET, warm: ORANGE, hot: RED };

export const PLANET_DOTS = { width: 184, height: 100 };
const TILT = (-18 * Math.PI) / 180; // 고리·줄무늬 기울기

/** 184×100 도트 행성(몸통 지름 최대 70도트). stage 0~8, progress 0~1 = 고리(0~2단계는 점선 궤도)가 채워진 정도 */
export function drawPlanet(stage: number, surface: Surface, progress: number): Art {
  const { width: W, height: H } = PLANET_DOTS;
  const cx = W / 2, cy = H / 2;
  const k = 35 / 18; // 선 굵기·무늬 크기 배율
  const P = stage === 0 ? ROCK : SURFACES[surface];
  const r = Math.round([12, 14, 16, 18, 18, 18, 18, 18, 18][stage]! * k);
  const cos = Math.cos(TILT), sin = Math.sin(TILT);
  /** 기울인 좌표: u = 고리 방향, v = 고리에 수직 */
  const tilt = (dx: number, dy: number) => [dx * cos + dy * sin, -dx * sin + dy * cos] as const;
  const c = new Canvas(W, H);
  const inBody = (x: number, y: number) => {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
    if (stage === 0) {
      const t = Math.atan2(dy, dx);
      const re = r + 2 * k * (0.9 * Math.sin(3 * t) + 0.6 * Math.cos(5 * t));
      return dx * dx + dy * dy * 1.3 <= re * re;
    }
    return dx * dx + dy * dy <= r * r;
  };
  const rings: { rx: number; ry: number; prog: number; dotted: boolean }[] = [];
  if (stage >= 3) rings.push({ rx: r * 1.75, ry: r * 0.42, prog: stage >= 5 ? 1 : progress, dotted: false });
  if (stage >= 5) rings.push({ rx: r * 2.15, ry: r * 0.55, prog: progress, dotted: false });
  if (stage < 3) rings.push({ rx: r * 1.9, ry: r * 0.5, prog: progress, dotted: true });
  const half = 0.84 * k; // 고리 반폭(도트)
  const ringAt = (x: number, y: number, front: boolean): string | null => {
    const [u, v] = tilt(x + 0.5 - cx, y + 0.5 - cy);
    if (front ? v < 0 : v >= 0) return null;
    for (const ring of rings) {
      const e = Math.sqrt((u * u) / (ring.rx * ring.rx) + (v * v) / (ring.ry * ring.ry));
      if (Math.abs(e - 1) >= half / ring.ry) continue;
      if (ring.dotted && (Math.floor(x / 3) + Math.floor(y / 3)) % 2) return null;
      const f = (Math.PI - Math.atan2(v / ring.ry, u / ring.rx)) / (2 * Math.PI); // 왼쪽에서 앞쪽(아래)으로 채워짐
      if (f > ring.prog) return ring.dotted ? '#FFFFFF40' : '#FFFFFF59';
      return ring.dotted ? '#FFFFFF' : e > 1 ? '#FFA3CB' : '#FF5FA2';
    }
    return null;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy);
    if (stage >= 2 && d > r && d <= r + 3) c.put(x, y, HALO);
    const back = ringAt(x, y, false);
    if (back && !inBody(x, y)) c.put(x, y, back);
    if (!inBody(x, y)) continue;
    const [, v] = tilt(dx, dy);
    let col = P.body;
    if (stage >= 1 && Math.floor((v + r) / (3 * k)) % 3 === 1) col = P.band;
    const sh = dx * 0.7 + dy * 0.7 - r * 0.35;
    if (sh > 0 || (sh > -1.6 * k && (x + y) % 2 === 0)) col = P.shade;
    const hr = (dx + r * 0.45) ** 2 + (dy + r * 0.45) ** 2;
    if (hr < (r * 0.22) ** 2 || (hr < (r * 0.3) ** 2 && (x + y) % 2 === 0)) col = P.hi;
    if (!inBody(x - 1, y) || !inBody(x + 1, y) || !inBody(x, y - 1) || !inBody(x, y + 1)) col = P.edge;
    c.put(x, y, col);
  }
  const B = Math.round(2 * k); // 작은 무늬 한 칸
  const block = (x: number, y: number, col: string, n = B) => { for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) c.put(x + a, y + b, col); };
  if (stage <= 1) [[-2, 1], [2, -2], [-1, -3]].forEach(([a, b]) => block(cx + a! * 2 * k, cy + b! * 2 * k, P.shade));
  if (stage >= 6) [[3, 2], [5, 0], [2, 5], [4, 4], [6, 3], [1, 6], [-1, 7], [5, 3], [3, 6]].forEach(([a, b], i) => block(cx + (a! * 2 + (i % 2)) * k, cy + b! * 2 * k, '#FFE27A', 2));
  if (surface === 'hot' && stage >= 1) {
    const m = r / 18;
    [[-11, -2], [10, -3], [-1, -11], [3, -10], [11, 2]].forEach(([a, b]) => block(cx + a! * 2 * m, cy + b! * 2 * m, '#FFB36B'));
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const f = ringAt(x, y, true);
    if (f) c.put(x, y, f);
  }
  const disc = (ox: number, oy: number, rr: number, m: Material) => {
    const inside = (x: number, y: number) => (x + 0.5 - ox) ** 2 + (y + 0.5 - oy) ** 2 <= rr * rr;
    for (let y = Math.floor(oy - rr); y <= oy + rr; y++) for (let x = Math.floor(ox - rr); x <= ox + rr; x++) {
      if (!inside(x, y)) continue;
      const dx = x + 0.5 - ox, dy = y + 0.5 - oy;
      const edgeHere = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
      c.put(x, y, edgeHere ? m.edge : dx + dy > rr * 0.4 ? m.shade : m.body);
    }
  };
  if (stage >= 4) {
    const mx = cx + r * 2.2, my = cy - r * 0.95;
    disc(mx, my, 4.4 * k, MOON);
    block(mx - 3 * k, my - 2 * k, MOON.shade);
  }
  if (stage >= 7) {
    const sx = Math.round(cx - r * 2.2), sy = Math.round(cy - r * 1.0);
    [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([a, b]) => block(sx + a! * B, sy + b! * B, '#FFFFFF'));
    [[-2, 0], [-3, 0], [-2, 1], [-3, 1], [3, 0], [4, 0], [3, 1], [4, 1]].forEach(([a, b]) => block(sx + a! * B, sy + b! * B, '#5FC7E8'));
    block(sx + B / 2, sy - B * 1.5, '#FFE27A');
  }
  if (stage >= 8) disc(cx + r * 2.3, cy + r * 0.95, 5.2 * k, PINK);
  return c.toArt();
}

// ── 배경 장면 ───────────────────────────────────────────
/** 노을 하늘·줄무늬 태양·산맥·원근 격자 장면. W×H 도트. shower면 유성을 여러 개.
 *  뒤에서부터 하늘, 깜빡이는 별빛 둘, 흐르는 구름(가로로 이어진다), 땅 */
export function drawScene(sky: Sky, W: number, H: number, shower = false): { sky: Art; glow: Art[]; clouds: Art; land: Art } {
  const P = SKIES[sky];
  const c = new Canvas(W, H), glow = [new Canvas(W, H), new Canvas(W, H)], clouds = new Canvas(W, H), ground = new Canvas(W, H);
  const hz = Math.round(H * 0.64), sx = W * 0.78, sr = H * 0.27;
  skyBands(c, P.bands, hz);
  stars(c, P.stars, hz * 0.8, random(7), glow);
  const open = c.g.map((row) => [...row]);
  // 작은 달
  const mx = W * 0.93, my = H * 0.13, mr = Math.max(2.5, H * 0.035);
  c.ellipse(mx, my, mr, mr, (x, y) => (x + 0.5 - mx + y + 0.5 - my > mr * 0.5 ? P.moonS : P.moon));
  sunOrMoon(c, P, sx, hz, sr);
  if (P.meteor || shower) meteor(c, P, W * 0.33, H * 0.1, 16);
  if (shower) [[0.15, 0.2], [0.5, 0.06], [0.62, 0.24], [0.86, 0.12], [0.28, 0.34], [0.95, 0.3]].forEach(([fx, fy]) => meteor(c, P, W * fx!, H * fy!, 10));
  // 해·달·유성에 가린 별빛은 지운다
  open.forEach((row, y) => row.forEach((col, x) => col !== c.get(x, y) && glow.forEach((g) => g.put(x, y, null))));
  ([[0.47, 0.44, 0.86, 2], [0.53, 0.55, 0.78, 1], [0.27, 0.04, 0.24, 1], [0.36, 0.72, 0.98, 1], [0.58, 0.2, 0.42, 1]] as const)
    .forEach(([fy, x0, x1, th]) => cloudBand(clouds, P, W * x0, W * x1, hz * fy * 1.25, th));
  land(ground, P, hz, H, sx, sr);
  return { sky: c.toArt(), glow: glow.map((g) => g.toArt()), clouds: clouds.toArt(), land: ground.toArt() };
}
