// 비행선 뒤의 배경 두 층: far는 멈춰 있고, near는 가로로 이어 붙여 왼쪽으로 흐른다
import { Canvas } from '../../../core/pixel/canvas';
import type { Art } from '../../../core/pixel/PixelArt.vue';

/** 단계별 하늘 색 띠 (위 → 아래) */
const BANDS = [
  ['#3A2475', '#442B84', '#4E3293', '#5A3BA3'],
  ['#8FCBFF', '#A6D6FF', '#BFE2FF', '#D9ECFF', '#F0F0FF', '#FFE9F2'],
  ['#8F7BFF', '#A48FFF', '#BBA5FF', '#D2BDFF', '#E9D3FF', '#FFDDF0'],
  ['#5A35BC', '#8542CC', '#B54FCB', '#E162BC', '#FF82A8', '#FFB09A'],
  ['#130A33', '#21114E', '#3A1D78', '#6A3CC8', '#B06AE8', '#FFA3CB'],
  ['#0A0620', '#0D0726', '#130A33', '#190D40'],
  ['#0D0726', '#170B3A', '#22104F', '#2E1562'],
  ['#080418', '#0D0726', '#150A36', '#1C0E45'],
];
const STARS = [0, 0, 0, 6, 50, 80, 70, 90];

const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** shower: 완독한 날의 유성우 */
export function drawFar(stage: number, W: number, H: number, shower = false): Art {
  const c = new Canvas(W, H);
  const rnd = random(11 + stage);
  const bands = BANDS[stage]!;
  c.rect(0, 0, W, H, (x, y) => {
    const t = (y / H) * bands.length, b = Math.floor(t), f = t - b;
    return bands[Math.min(bands.length - 1, b + ((f > 0.7 && (x + y) % 2 === 0) || (f > 0.85 && (x + y) % 2 === 1) ? 1 : 0))]!;
  });
  for (let i = 0; i < (STARS[stage]! * W) / 230; i++) {
    const x = Math.floor(rnd() * W), y = Math.floor(rnd() * H * (stage === 4 ? 0.55 : 1)), big = rnd() < 0.12;
    if (big) [[-1, 0], [1, 0], [0, -1], [0, 1]].forEach(([a, b]) => c.put(x + a!, y + b!, '#B7A2FF'));
    c.put(x, y, '#FFFFFF');
  }
  if (stage === 0) {
    // 스탠드 불빛과 책상
    const lx = W * 0.82, desk = Math.round(H * 0.8);
    c.poly([[lx - 9, H * 0.24], [lx + 5, H * 0.24], [lx + 20, desk], [lx - 78, desk]], (x, y) => ((x + y) % 2 ? null : y < H * 0.5 ? '#C98FC0' : '#9A62B0'));
    c.rect(0, desk, W, H - desk, (x, y) => (y === desk ? '#FFB0D0' : (y - desk) % 5 === 4 ? '#6B2F6E' : '#8A3F80'));
    c.poly([[lx - 10, H * 0.25], [lx - 4, H * 0.12], [lx + 6, H * 0.12], [lx + 8, H * 0.25]], '#FF5FA2');
    c.line(lx + 4, H * 0.14, lx + 18, H * 0.34, '#2A1B4A');
    c.line(lx + 18, H * 0.34, lx + 14, desk, '#2A1B4A');
    c.rect(Math.round(lx + 7), desk - 2, 15, 3, '#2A1B4A');
    // 쌓인 책
    [['#5FD6C6', 4, 34], ['#FF5FA2', 8, 30], ['#FFE27A', 5, 32]].forEach(([col, x, w], i) => {
      c.rect(Number(x) + 4, desk - 6 * (i + 1), Number(w), 6, (a, b) => (b === desk - 6 * i - 1 ? '#2A1B4A' : a === Number(x) + 9 ? '#FFFFFF' : String(col)));
    });
  }
  if (stage === 1) {
    const hill = (base: number, amp: number, k: number, top: string, body: string) => {
      for (let x = 0; x < W; x++) {
        const t = Math.round(H * base - H * amp * Math.sin(x / k + base * 9));
        c.rect(x, t, 1, H - t, (_, y) => (y < t + 2 ? top : body));
      }
    };
    hill(0.84, 0.07, 26, '#C9F7EE', '#8FE3D3');
    hill(0.93, 0.05, 17, '#8FE3D3', '#5FD6C6');
  }
  if (stage === 2) {
    c.ellipse(W * 0.84, H * 0.24, 9, 9, '#FFF1B0');
    puffs(c, H, random(5), 0.93, '#F3DDFB', '#E2C6F5');
  }
  if (stage === 3) {
    const sx = W * 0.74, sy = H * 0.86, r = H * 0.44;
    c.ellipse(sx, sy, r, r, (_, y) => {
      const k = (sy - y) / r;
      return [0.08, 0.2, 0.33, 0.47].some((g, i) => k > g && k < g + 0.07 - i * 0.012) ? null : k > 0.66 ? '#FFF0A0' : k > 0.33 ? '#FFD27A' : '#FFA070';
    });
    c.rect(0, Math.round(sy), W, H, (_, y) => (y === Math.round(sy) ? '#FFD27A' : (y - Math.round(sy)) % 4 === 3 ? '#FF6FB5' : '#7A3FB8'));
  }
  if (stage === 4) puffs(c, H, random(27), 1.06, '#FFE3EF', '#F0B4E0');
  if (stage === 5) {
    // 아래에 둥글게 걸린 지구
    const R = W * 0.95, cy = H * 0.76 + R;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const d = Math.hypot(x - W * 0.45, y - cy);
      if (d < R + 3 && d >= R) c.put(x, y, (x + y) % 2 ? '#8FE3FF' : '#5F8CFF');
      if (d >= R) continue;
      const land = Math.sin(x / 13) + Math.sin(x / 6 + y / 3) * 0.7 + Math.sin(y / 4) * 0.5;
      const cloud = Math.sin(x / 9 + y * 1.3) + Math.sin(x / 21) > 1.35;
      c.put(x, y, d > R - 2 ? '#B4F5FF' : cloud ? '#FFFFFF' : land > 0.75 ? '#5FD6C6' : '#4A6BE0');
    }
  }
  if (stage === 6) {
    const px = W * 0.83, py = H * 0.32, r = 13;
    const ring = (front: boolean) => c.ellipse(px, py, 25, 6, (x, y) => ((y + 0.5 >= py) === front && ((x + 0.5 - px) / 20) ** 2 + ((y + 0.5 - py) / 3.6) ** 2 > 1 ? '#FFE27A' : null));
    ring(false);
    c.ellipse(px, py, r, r, (x, y) => (x - px + y - py > 6 || (x - px + y - py > 3 && (x + y) % 2) ? '#C2407F' : Math.floor((y - py + r) / 4) % 2 ? '#FF8CC0' : '#FF6FAE'));
    ring(true);
    c.ellipse(W * 0.1, H * 0.76, 5, 5, (x, y) => (x + y > W * 0.1 + H * 0.76 ? '#2F9C92' : '#5FD6C6'));
  }
  if (stage === 7) {
    // 기울어진 은하: 두 갈래 나선을 점으로 찍는다
    const gx = W * 0.66, gy = H * 0.44;
    for (let i = 0; i < 2600; i++) {
      const t = rnd() ** 0.8, arm = i % 2 ? Math.PI : 0;
      const a = arm + t * 7.5 + (rnd() - 0.5) * (0.5 + t * 0.7), d = 4 + t * W * 0.33;
      const x = gx + Math.cos(a) * d, y = gy + Math.sin(a) * d * 0.4 + Math.cos(a) * d * -0.12;
      c.put(x, y, t < 0.18 ? '#FFF6D8' : t < 0.42 ? '#FFA3CB' : t < 0.7 ? '#C46BE8' : '#6A4FD0');
    }
    c.ellipse(gx, gy, 9, 5, (x, y) => (Math.hypot((x - gx) / 9, (y - gy) / 5) < 0.6 ? '#FFFFFF' : '#FFE9B0'));
  }
  if (shower) {
    [[0.12, 0.3], [0.3, 0.14], [0.55, 0.24], [0.7, 0.5], [0.86, 0.16], [0.97, 0.42]].forEach(([fx, fy], i) => {
      for (let k = 0; k < 14; k++) c.rect(Math.round(W * fx!) - k, Math.round(H * fy! - k * 0.45), 1, 2, k < 3 ? '#FFFFFF' : k < 8 ? '#FFE27A' : i % 2 ? '#FFA3CB' : '#B7A2FF');
    });
  }
  return c.toArt();
}

/** 바닥에 뭉게뭉게 깔린 구름. 가로로 이어진다 */
function puffs(c: Canvas, H: number, rnd: () => number, base: number, top: string, body: string) {
  for (let x = 0; x < c.W; x += 11) {
    const r = 8 + rnd() * 8, y = H * base + rnd() * 4;
    for (const dx of [-c.W, 0, c.W]) c.ellipse(x + dx, y + 2, r, r, body);
    for (const dx of [-c.W, 0, c.W]) c.ellipse(x + dx - 1, y, r - 1, r - 1, (a, b) => (b < y - r * 0.25 ? top : null));
  }
}

/** near가 가로뿐 아니라 아래로도 한 칸(H) 흐르는 단계 */
export const flowsDown = (stage: number) => stage === 4;

export function drawNear(stage: number, W: number, H: number): Art {
  const c = new Canvas(W, H);
  const rnd = random(23 + stage);
  const wrap = (x: number) => ((x % W) + W) % W;
  const strip = (x: number, y: number, w: number, top: string, body: string) => {
    for (let i = 0; i < w; i++) {
      c.put(wrap(x + i), y + 2, body);
      if (i > 1 && i < w - 2) c.put(wrap(x + i), y + 1, top);
      if (i > w * 0.25 && i < w * 0.7) c.put(wrap(x + i), y, top);
    }
  };
  const many = (n: number, fn: (x: number, y: number) => void) => {
    for (let i = 0; i < n; i++) fn(Math.floor(((i + rnd() * 0.7) / n) * W), Math.floor(H * (0.08 + rnd() * 0.8)));
  };
  if (stage === 0) many(9, (x, y) => c.put(x, y * 0.8, '#FFE27A'));
  if (stage === 1) many(5, (x, y) => strip(x, y * 0.7, 18 + (x % 12), '#FFFFFF', '#DDEBFF'));
  if (stage === 2) puffs(c, H, rnd, 1.03, '#FFFFFF', '#F3DDFB');
  if (stage === 3) many(6, (x, y) => strip(x, y * 0.85, 22 + (x % 16), '#FFC3D8', '#E88AC0'));
  if (stage === 4) {
    // 로켓은 위로 솟으므로 별빛이 왼쪽 아래로 흐른다: 위아래로도 이어지는 빗금
    many(11, (x, y) => { for (let i = 0; i < 9; i++) c.put(wrap(x + i), (y - Math.round((i * H) / W) + H) % H, i < 3 ? '#FFFFFF' : i < 6 ? '#D9B8FF' : '#8E5BD6'); });
  }
  if (stage === 5 || stage === 7) many(8, (x, y) => { for (let i = 0; i < 5; i++) c.put(wrap(x + i), y, i < 2 ? '#FFFFFF' : '#8468E8'); });
  if (stage === 6) {
    many(6, (x, y) => {
      const r = 2 + (x % 4);
      for (const dx of [-W, 0, W]) c.ellipse(x + dx, y, r + 1, r, (a, b) => (a - x - dx + b - y > r * 0.4 ? '#6E6785' : '#A39DB8'));
    });
  }
  return c.toArt();
}
