// 픽셀 그림: 도트 판에 색을 칠하고, 같은 색이 이어진 가로 구간을 SVG path로 묶는다
import type { Sky, Surface } from '../../domain/planet';

import type { Art } from '../../../../core/pixel/PixelArt.vue';

class Canvas {
  readonly g: (string | null)[][];
  constructor(readonly W: number, readonly H: number) {
    this.g = Array.from({ length: H }, () => Array<string | null>(W).fill(null));
  }
  put(x: number, y: number, c: string | null, round = Math.floor) {
    x = round(x);
    y = round(y);
    if (x >= 0 && x < this.W && y >= 0 && y < this.H) this.g[y]![x] = c;
  }
  get(x: number, y: number) {
    return this.g[y]?.[x] ?? null;
  }
  toArt(): Art {
    const byColor = new Map<string, string>();
    this.g.forEach((row, y) => {
      let x = 0;
      while (x < this.W) {
        const c = row[x];
        if (!c) { x++; continue; }
        const s = x;
        while (x < this.W && row[x] === c) x++;
        byColor.set(c, (byColor.get(c) ?? '') + `M${s} ${y}h${x - s}v1h-${x - s}z`);
      }
    });
    return { width: this.W, height: this.H, layers: [...byColor].map(([fill, d]) => ({ fill, d })) };
  }
}

// ── 행성 ───────────────────────────────────────────────
const SURFACES: Record<Surface, { body: string; shade: string; hi: string; band: string; edge: string }> = {
  clear: { body: '#7FE6D6', shade: '#3FB7AE', hi: '#E6FFFA', band: '#62D2C2', edge: '#1F7F78' },
  normal: { body: '#B7A2FF', shade: '#8468E8', hi: '#EFE8FF', band: '#A08AF5', edge: '#4E33B0' },
  warm: { body: '#FFB36B', shade: '#E07A3A', hi: '#FFE7C9', band: '#F39A52', edge: '#A8481A' },
  hot: { body: '#FF6B6B', shade: '#C93A3A', hi: '#FFD0D0', band: '#E95252', edge: '#8E2020' },
};
const ASTEROID = { body: '#A39DB8', shade: '#6E6785', hi: '#D7D2E6', band: '#8E87A6', edge: '#4A4460' };

export const PLANET_DOTS = { width: 184, height: 100 };
const TILT = (-18 * Math.PI) / 180; // 고리·줄무늬 기울기

/** 184×100 도트 행성(몸통 지름 최대 70도트). stage 0~8, progress 0~1 = 고리(0~2단계는 점선 궤도)가 채워진 정도 */
export function drawPlanet(stage: number, surface: Surface, progress: number): Art {
  const { width: W, height: H } = PLANET_DOTS;
  const cx = W / 2, cy = H / 2;
  const k = 35 / 18; // 선 굵기·무늬 크기 배율
  const P = stage === 0 ? ASTEROID : SURFACES[surface];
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
    if (stage >= 2 && d > r && d <= r + 3) c.put(x, y, '#FFFFFF66');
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
  const disc = (ox: number, oy: number, rr: number, col: string, cs: string, edge: string) => {
    const inside = (x: number, y: number) => (x + 0.5 - ox) ** 2 + (y + 0.5 - oy) ** 2 <= rr * rr;
    for (let y = Math.floor(oy - rr); y <= oy + rr; y++) for (let x = Math.floor(ox - rr); x <= ox + rr; x++) {
      if (!inside(x, y)) continue;
      const dx = x + 0.5 - ox, dy = y + 0.5 - oy;
      const edgeHere = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1);
      c.put(x, y, edgeHere ? edge : dx + dy > rr * 0.4 ? cs : col);
    }
  };
  if (stage >= 4) {
    const mx = cx + r * 2.2, my = cy - r * 0.95;
    disc(mx, my, 4.4 * k, '#ECE8FF', '#B9B0D9', '#6E62A0');
    block(mx - 3 * k, my - 2 * k, '#B9B0D9');
  }
  if (stage >= 7) {
    const sx = Math.round(cx - r * 2.2), sy = Math.round(cy - r * 1.0);
    [[0, 0], [1, 0], [0, 1], [1, 1]].forEach(([a, b]) => block(sx + a! * B, sy + b! * B, '#FFFFFF'));
    [[-2, 0], [-3, 0], [-2, 1], [-3, 1], [3, 0], [4, 0], [3, 1], [4, 1]].forEach(([a, b]) => block(sx + a! * B, sy + b! * B, '#5FC7E8'));
    block(sx + B / 2, sy - B * 1.5, '#FFE27A');
  }
  if (stage >= 8) disc(cx + r * 2.3, cy + r * 0.95, 5.2 * k, '#FF8CC0', '#D9408A', '#A3175A');
  return c.toArt();
}

// ── 배경 장면 ───────────────────────────────────────────
interface SkyPalette {
  bands: string[]; sun: string[]; mb: string; mbr: string; mf: string; mfr: string; floor: string; grid: string; gridFar: string;
  cloud: string; cloudS: string; stars: number; moon: string; moonS: string; meteor: boolean; sunOn: boolean;
}
const SKIES: Record<Sky, SkyPalette> = {
  morning: { bands: ['#7FC4FF', '#94D0FF', '#AEDCFF', '#C9E6FF', '#E3EDFF', '#FFE6DC', '#FFD2BE', '#FFC1A4'], sun: ['#FFFBE0', '#FFF1B0', '#FFE08A', '#FFCB7A', '#FFB37A'], mb: '#9C8CE6', mbr: '#FFFFFF', mf: '#7462C9', mfr: '#FFD2E6', floor: '#5B48B0', grid: '#FFFFFF', gridFar: '#B9AEF0', cloud: '#FFFFFF', cloudS: '#FFE3EC', stars: 0, moon: '#FFFFFF', moonS: '#DDE6FF', meteor: false, sunOn: true },
  day: { bands: ['#7A6BFF', '#8676FF', '#9584FF', '#A594FF', '#B6A5FF', '#C8B7FF', '#DCCBFF', '#EBDDFF'], sun: ['#FFFFFF', '#FFF8D6', '#FFEFA8', '#FFE27A', '#FFD36B'], mb: '#8A74E8', mbr: '#FFFFFF', mf: '#6750D0', mfr: '#FFC3E6', floor: '#4F38A8', grid: '#FF8FD8', gridFar: '#9E7FE0', cloud: '#FFFFFF', cloudS: '#E9DDFF', stars: 10, moon: '#FFFFFF', moonS: '#E2D9FF', meteor: false, sunOn: true },
  evening: { bands: ['#4B2FB0', '#6A3CC8', '#8E45CF', '#B54FCB', '#DB5DC0', '#F772B0', '#FF8FA8', '#FFB09A'], sun: ['#FFF0A0', '#FFD27A', '#FFB070', '#FF8A6E', '#FF6E8A'], mb: '#7A3FB8', mbr: '#FF9CD0', mf: '#4A2290', mfr: '#FF6FB5', floor: '#2E1462', grid: '#FF5FC0', gridFar: '#B14DB5', cloud: '#FFC3D8', cloudS: '#E88AC0', stars: 40, moon: '#F3E9FF', moonS: '#C9B6EE', meteor: true, sunOn: true },
  night: { bands: ['#0D0726', '#130A33', '#190D40', '#21114E', '#2A165E', '#341B6E', '#40217F', '#4E2890'], sun: ['#FFF6D8', '#F3E6C4', '#E6D6B0', '#D8C69E', '#C9B68E'], mb: '#2B1660', mbr: '#7F5CFF', mf: '#1C0E45', mfr: '#FF5FC0', floor: '#120830', grid: '#FF4FB8', gridFar: '#7A2E9A', cloud: '#3A2475', cloudS: '#2C1A5E', stars: 90, moon: '#FFF6D8', moonS: '#CFC3A8', meteor: true, sunOn: false },
};

/** 노을 하늘·줄무늬 태양·산맥·원근 격자 장면. W×H 도트. shower면 유성을 여러 개 */
export function drawScene(sky: Sky, W: number, H: number, shower = false): Art {
  const P = SKIES[sky];
  const c = new Canvas(W, H);
  const put = (x: number, y: number, k: string) => c.put(x, y, k, Math.round);
  const hz = Math.round(H * 0.64);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // 하늘: 색 띠, 경계는 점을 섞는다
  const nb = P.bands.length;
  for (let y = 0; y < hz; y++) for (let x = 0; x < W; x++) {
    const t = (y / hz) * nb;
    let b = Math.floor(t);
    const fr = t - b;
    if ((fr > 0.7 && (x + y) % 2 === 0) || (fr > 0.85 && (x + y) % 2 === 1)) b += 1;
    put(x, y, P.bands[Math.min(nb - 1, b)]!);
  }
  // 별
  for (let i = 0; i < (P.stars * W) / 230; i++) {
    const x = Math.floor(rnd() * W), y = Math.floor(rnd() * hz * 0.8), big = rnd() < 0.14;
    put(x, y, '#FFFFFF');
    if (big) [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([a, b]) => put(x + a!, y + b!, '#E9DDFF'));
  }
  // 작은 달
  const mx = W * 0.93, my = H * 0.13, mr = Math.max(2.5, H * 0.035);
  for (let y = Math.floor(my - mr); y <= my + mr; y++) for (let x = Math.floor(mx - mr); x <= mx + mr; x++) {
    const dx = x + 0.5 - mx, dy = y + 0.5 - my;
    if (dx * dx + dy * dy <= mr * mr) put(x, y, dx + dy > mr * 0.5 ? P.moonS : P.moon);
  }
  // 줄무늬 태양, 밤엔 초승달
  const sx = W * 0.78, sr = H * 0.27;
  if (P.sunOn) {
    for (let y = Math.floor(hz - sr); y < hz; y++) {
      const k = (hz - y) / sr;
      if ([0.1, 0.2, 0.31, 0.43].some((gp, i) => k > gp && k <= gp + 0.015 * (5 - i) + 0.02)) continue;
      const band = P.sun[Math.min(P.sun.length - 1, Math.floor((1 - k) * P.sun.length))]!;
      for (let x = Math.floor(sx - sr); x <= sx + sr; x++) {
        const dx = x + 0.5 - sx, dy = y + 0.5 - hz;
        if (dx * dx + dy * dy <= sr * sr) put(x, y, band);
      }
    }
  } else {
    const cy = hz - sr * 1.1, cr = sr * 0.55;
    for (let y = Math.floor(cy - cr); y <= cy + cr; y++) for (let x = Math.floor(sx - cr); x <= sx + cr; x++) {
      const dx = x + 0.5 - sx, dy = y + 0.5 - cy, ex = dx - cr * 0.45, ey = dy - cr * 0.2;
      if (dx * dx + dy * dy <= cr * cr && ex * ex + ey * ey > cr * cr * 0.8) put(x, y, P.sun[0]!);
    }
  }
  // 구름 띠
  ([[0.47, 0.44, 0.86, 2], [0.53, 0.55, 0.78, 1], [0.27, 0.04, 0.24, 1], [0.36, 0.72, 0.98, 1], [0.58, 0.2, 0.42, 1]] as const).forEach(([fy, x0, x1, th]) => {
    const y = Math.round(hz * fy * 1.25);
    for (let x = Math.round(W * x0); x <= W * x1; x++) {
      put(x, y, P.cloud);
      if (th > 1) put(x, y + 1, P.cloudS);
    }
    for (let x = Math.round(W * x0) + 4; x <= W * x1 - 6; x++) put(x, y - 1, P.cloud);
  });
  // 유성
  const meteor = (x0: number, y0: number, len: number) => {
    for (let i = 0; i < len; i++) put(x0 - i, y0 - i * 0.45, i < 2 ? '#FFFFFF' : i < len / 2 ? P.cloud : P.cloudS);
  };
  if (P.meteor || shower) meteor(W * 0.33, H * 0.1, 16);
  if (shower) [[0.15, 0.2], [0.5, 0.06], [0.62, 0.24], [0.86, 0.12], [0.28, 0.34], [0.95, 0.3]].forEach(([fx, fy]) => meteor(W * fx!, H * fy!, 10));
  // 산맥 두 겹 (태양 주변은 낮게)
  const ridge = (fn: (x: number) => number, body: string, top: string) => {
    for (let x = 0; x < W; x++) {
      const t = Math.round(fn(x));
      for (let y = t; y < hz; y++) put(x, y, y === t ? top : body);
    }
  };
  ridge((x) => hz - (H * 0.1 + H * 0.05 * Math.sin(x / 9) + H * 0.035 * Math.sin(x / 4.3 + 1)) * Math.min(1, Math.abs(x - sx) / (sr * 1.5)), P.mb, P.mbr);
  ridge((x) => hz - (H * 0.04 + H * 0.04 * Math.sin(x / 6 + 2) + H * 0.02 * Math.sin(x / 2.7)) * Math.min(1, Math.abs(x - sx) / (sr * 2)), P.mf, P.mfr);
  // 바닥과 원근 격자
  const depth = H - hz;
  for (let y = hz; y < H; y++) for (let x = 0; x < W; x++) put(x, y, P.floor);
  const gridColor = (y: number) => (y - hz < depth * 0.2 ? P.gridFar : P.grid);
  [1, 3, 6, 10, 15, 21, 28, 36, 45, 55].forEach((o) => {
    const y = hz + Math.round((o * depth) / 42);
    if (y < H) for (let x = 0; x < W; x++) put(x, y, gridColor(y));
  });
  for (let xb = -W * 2; xb <= W * 3; xb += Math.max(10, W / 13)) for (let y = hz + 1; y < H; y++) put(sx + ((xb - sx) * (y - hz)) / depth, y, gridColor(y));
  for (let x = 0; x < W; x++) put(x, hz, P.sun[1]!);
  return c.toArt();
}
