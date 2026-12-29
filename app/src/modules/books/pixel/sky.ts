// 비행선 뒤의 배경 두 층: far는 멈춰 있고, near는 가로로 이어 붙여 왼쪽으로 흐른다.
// 행성창과 같은 세계다: 0~3단계는 같은 시간대의 하늘·산맥·격자 위를 점점 높이 날고, 4단계부터는 같은 밤하늘 색의 우주로 나간다
import { Canvas } from '../../../core/pixel/canvas';
import { GOLD, HALO, MINT, MOON, ORANGE, PINK, ROCK, VIOLET } from '../../../core/pixel/materials';
import type { Art } from '../../../core/pixel/PixelArt.vue';
import { box, oval, poly, Rig, spot } from '../../../core/pixel/rig';
import { cloudBand, land, meteor, random, SKIES, skyBands, stars, sunOrMoon, type Sky } from '../../../core/pixel/scene';

/** 산과 격자의 크기 기준(도트). 행성창의 장면 높이와 비슷하게 해야 같은 거리로 보인다 */
const LAND = 100;
/** 지평선 높이(장면 높이의 비율). 높이 날수록 낮아진다 */
const HORIZON = [0.8, 0.76, 0.84, 0.9];
const skyAt = (stage: number, sky: Sky) => SKIES[stage < 4 ? sky : stage === 4 ? 'evening' : 'night'];

/** shower: 완독한 날의 유성우 */
export function drawFar(stage: number, W: number, H: number, sky: Sky, shower = false): Art {
  const c = new Canvas(W, H);
  const P = skyAt(stage, sky);
  const rnd = random(11 + stage);
  if (stage < 4) {
    const hz = Math.round(H * HORIZON[stage]!), sx = W * 0.8, sr = H * 0.4;
    skyBands(c, P.bands, hz);
    stars(c, P.stars * 0.7, hz * 0.8, rnd);
    if (stage) {
      sunOrMoon(c, P, sx, hz, sr);
      cloudBand(c, P, W * 0.6, W * 0.8, hz * 0.4, 1);
      cloudBand(c, P, W * 0.04, W * 0.26, hz * 0.3, 1);
      land(c, P, hz, LAND, sx, sr);
    } else desk(c, hz);
  } else if (stage === 4) {
    // 대기권을 벗어나는 중: 위는 밤, 아래는 노을
    skyBands(c, [...SKIES.night.bands.slice(0, 5), ...P.bands.slice(0, 6)], H);
    stars(c, 55, H * 0.55, rnd);
    puffs(c, H, random(27), 1.04, P.cloud, P.cloudS);
  } else {
    skyBands(c, P.bands.slice(0, 6), H);
    stars(c, 80, H, rnd);
  }
  if (stage === 5) {
    // 아래에 둥글게 걸린 지구: 행성처럼 옅은 대기 띠와 같은 색 외곽선
    const R = W * 0.95, cx = W * 0.45, cy = H * 0.77 + R;
    c.rect(0, 0, W, H, (x, y) => {
      const d = R - Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d < -3) return null;
      if (d < 0) return c.glaze(x, y, HALO), null;
      if (d < 1) return MINT.edge;
      const coast = Math.sin(x / 13) + Math.sin(x / 6 + y / 3) * 0.7 + Math.sin(y / 4) * 0.5;
      const cloud = Math.sin(x / 11 + y * 0.9) + Math.sin(x / 21);
      return cloud > 1.4 ? MOON.hi : coast > 0.75 ? VIOLET.body : (x - cx) * 0.25 + d > 17 ? MINT.shade : MINT.body;
    });
  }
  if (stage === 6) {
    const x = W * 0.83, y = H * 0.3;
    globe(c, W, H, x, y, 13);
    const small = new Rig(W, H, 0), u = W * 0.93 - W / 2, v = H * 0.78 - H / 2;
    small.solid(oval(u, v, 5), MINT, { shade: (a, b) => a - u + b - v - 1 });
    c.over(small.c);
  }
  if (stage === 7) {
    // 기울어진 은하: 두 갈래 나선을 점으로 찍는다
    const gx = W * 0.8, gy = H * 0.4;
    for (let i = 0; i < 2200; i++) {
      const t = rnd() ** 0.8, a = (i % 2 ? Math.PI : 0) + t * 7.5 + (rnd() - 0.5) * (0.5 + t * 0.7), d = 4 + t * W * 0.27;
      const x = Math.floor((gx + Math.cos(a) * d) / 2) * 2, y = Math.floor((gy + Math.sin(a) * d * 0.4 - Math.cos(a) * d * 0.3) / 2) * 2;
      c.rect(x, y, 2, 2, t < 0.18 ? GOLD.hi : t < 0.42 ? PINK.body : t < 0.7 ? VIOLET.shade : VIOLET.edge);
    }
    c.ellipse(gx, gy, 9, 5, (x, y) => (Math.hypot((x - gx) / 9, (y - gy) / 5) < 0.6 ? '#FFFFFF' : GOLD.body));
  }
  if (shower) [[0.12, 0.3], [0.3, 0.12], [0.55, 0.2], [0.7, 0.42], [0.86, 0.12], [0.97, 0.34]].forEach(([fx, fy]) => meteor(c, P, W * fx!, H * fy!, 13));
  return c.toArt();
}

/** 0단계의 책상: 스탠드와 쌓인 책 */
function desk(c: Canvas, top: number) {
  const { W, H } = c, lamp = W * 0.82;
  c.poly([[lamp - 9, H * 0.26], [lamp + 5, H * 0.26], [lamp + 20, top], [lamp - 78, top]], (x, y) => ((x + y) % 2 ? null : '#FFF1B0'));
  const r = new Rig(W, H, 0), u = (x: number) => x - W / 2, v = (y: number) => y - H / 2;
  r.solid(box(u(-2), v(top), u(W + 2), v(H + 2)), VIOLET, { mark: (_, b) => (Math.floor(b - v(top)) % 6 === 5 ? VIOLET.edge : VIOLET.shade) });
  r.flat(poly([u(lamp + 3), v(H * 0.16)], [u(lamp + 5), v(H * 0.13)], [u(lamp + 20), v(H * 0.36)], [u(lamp + 17), v(top)], [u(lamp + 15), v(top)], [u(lamp + 17), v(H * 0.37)]), ROCK.edge);
  r.solid(box(u(lamp + 7), v(top - 3), u(lamp + 25), v(top + 1)), ROCK);
  r.solid(poly([u(lamp - 11), v(H * 0.27)], [u(lamp - 4), v(H * 0.11)], [u(lamp + 6), v(H * 0.11)], [u(lamp + 9), v(H * 0.27)]), PINK, { shade: (a) => a - u(lamp + 2) });
  ([[MINT, 5, 35], [PINK, 9, 31], [GOLD, 6, 33]] as const).forEach(([m, x, w], i) => {
    const b = v(top - 7 * i);
    r.solid(box(u(x), b - 7, u(x + w), b + 1), m, { mark: (a) => (a > u(x + 5) && a < u(x + 8) ? m.hi : null), shade: (_, q) => q - b + 2.5 });
  });
  c.over(r.c);
}

/** 먼 고리 행성. 무늬와 고리는 행성창의 행성과 같고, 기체와 나란해 보이지 않게 반대쪽으로 기울인다 */
function globe(c: Canvas, W: number, H: number, x: number, y: number, R: number) {
  const tilt = -26, a = (tilt * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  const r = new Rig(W, H, tilt), dx = x - W / 2, dy = y - H / 2;
  const u = dx * cos - dy * sin, v = dx * sin + dy * cos;
  // 화면의 오른쪽 아래 방향: 기울여도 빛은 왼쪽 위에서 온다
  const lu = (cos - sin) * 0.7, lv = (cos + sin) * 0.7;
  const ring = (front: boolean) => {
    const half = (ru: number, rv: number) => (p: number, q: number) => (q >= v) === front && oval(u, v, ru, rv)(p, q);
    r.flat((p, q) => half(R * 1.95, R * 0.52)(p, q) && !oval(u, v, R * 1.6, R * 0.34)(p, q), PINK.band);
  };
  r.solid(oval(u, v, R), ORANGE, {
    mark: (_, q) => (Math.floor((q - v + R) / 4) % 3 === 1 ? ORANGE.band : null),
    shade: (p, q) => (p - u) * lu + (q - v) * lv - R * 0.35,
    hi: spot(u - lu * R * 0.6, v - lv * R * 0.6, 3.5),
  });
  r.halo();
  const body = r.c.g.map((row) => [...row]);
  ring(false);
  body.forEach((row, b) => row.forEach((col, p) => col && col !== HALO && r.c.put(p, b, col)));
  ring(true);
  c.over(r.c);
}

/** 바닥에 뭉게뭉게 깔린 구름. 가로로 이어진다 */
function puffs(c: Canvas, H: number, rnd: () => number, base: number, top: string, body: string) {
  for (let x = 0; x < c.W; x += 11) {
    const r = 8 + rnd() * 8, y = H * base + rnd() * 4;
    for (const dx of [-c.W, 0, c.W]) c.ellipse(x + dx, y + 2, r, r, body);
    for (const dx of [-c.W, 0, c.W]) c.ellipse(x + dx - 1, y, r - 1, r - 1, (_, b) => (b < y - r * 0.25 ? top : null));
  }
}

/** near가 가로뿐 아니라 아래로도 한 칸(H) 흐르는 단계 */
export const flowsDown = (stage: number) => stage === 4;

export function drawNear(stage: number, W: number, H: number, sky: Sky): Art {
  const c = new Canvas(W, H);
  const P = skyAt(stage, sky);
  const rnd = random(23 + stage);
  const wrap = (x: number) => ((x % W) + W) % W;
  const many = (n: number, fn: (x: number, y: number) => void) => {
    for (let i = 0; i < n; i++) fn(Math.floor(((i + rnd() * 0.7) / n) * W), Math.floor(H * (0.08 + rnd() * 0.8)));
  };
  if (stage === 0) many(9, (x, y) => c.put(x, y * 0.8, GOLD.body));
  // 행성창의 구름 띠와 같은 모양
  if (stage === 1 || stage === 3) {
    many(4, (x, y) => {
      const w = 20 + (x % 14), top = Math.round(y * 0.75);
      for (let i = 0; i < w; i++) {
        if (i >= 4 && i < w - 5) c.put(wrap(x + i), top, P.cloud);
        c.put(wrap(x + i), top + 1, P.cloud);
        c.put(wrap(x + i), top + 2, P.cloudS);
      }
    });
  }
  if (stage === 2) puffs(c, H, rnd, 1.08, P.cloud, P.cloudS);
  if (stage === 4) {
    // 로켓은 위로 솟으므로 별빛이 왼쪽 아래로 흐른다: 위아래로도 이어지는 빗금
    many(11, (x, y) => { for (let i = 0; i < 9; i++) c.put(wrap(x + i), (y - Math.round((i * H) / W) + H) % H, i < 3 ? '#FFFFFF' : i < 6 ? VIOLET.body : VIOLET.shade); });
  }
  if (stage === 5 || stage === 7) many(8, (x, y) => { for (let i = 0; i < 5; i++) c.put(wrap(x + i), y, i < 2 ? '#FFFFFF' : VIOLET.shade); });
  if (stage === 6) {
    const r = new Rig(W, H, 0);
    many(5, (x, y) => {
      const n = 3 + (x % 3);
      for (const dx of [-W, 0, W]) {
        const u = x + dx - W / 2, v = y - H / 2;
        r.solid(oval(u, v, n + 1, n), ROCK, { shade: (a, b) => a - u + b - v - n * 0.4 });
      }
    });
    c.over(r.c);
  }
  return c.toArt();
}
