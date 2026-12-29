// 비행선 8단계 (docs/BOOKS.md '비행선'). 행성과 같은 재질(core/pixel/materials)과 칠하는 법(core/pixel/rig)을 쓴다.
// 좌표는 기체 가운데가 원점, u는 앞(오른쪽), v는 아래. 빛은 왼쪽 위에서 온다
import { GLASS, GOLD, LAMP, MINT, MOON, ORANGE, PINK, ROCK, VIOLET, type Material } from '../../../core/pixel/materials';
import { beyond, box, hull, oval, poly, Rig, rod, spot } from '../../../core/pixel/rig';
import type { Art } from '../../../core/pixel/PixelArt.vue';

const PAPER: Material = { ...MOON, body: '#FFFFFF', shade: '#D6CEF2' };

/** 몸체를 그리고, 옅은 띠를 두른 뒤 그 위에 얹을 것(불꽃·바람)을 그리는 함수를 돌려준다 */
type Draw = (r: Rig, on: boolean, frame: number) => (() => void) | void;

/** (u, v)에서 angle(도, 180 = 뒤, 90 = 아래)로 뿜는 불꽃. frame마다 길이가 바뀐다 */
function flame(r: Rig, u: number, v: number, len: number, half: number, frame: number, angle = 180, cool = false) {
  const a = (angle * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  const jet = (l: number, h: number) => (pu: number, pv: number) => {
    const along = (pu - u) * cos + (pv - v) * sin, side = Math.abs((pv - v) * cos - (pu - u) * sin);
    return along >= 0 && along <= l && side <= h * Math.sqrt(1 - along / l);
  };
  const n = len - frame * 4;
  const [outer, mid, core] = cool ? [MINT.shade, MINT.body, MINT.hi] : [PINK.band, ORANGE.body, GOLD.hi];
  r.flat(jet(n, half), outer!);
  r.flat(jet(n * 0.72, half * 0.75), mid!);
  r.flat(jet(n * 0.4, half * 0.5), core!);
}
/** 둥근 창 */
function porthole(r: Rig, u: number, v: number, size: number, rim: Material = VIOLET) {
  r.solid(oval(u, v, size), rim);
  r.solid(oval(u, v, size - 2), GLASS, { shade: beyond(u + 1, v + 1, 1, 1) });
  r.dot(u - size * 0.3, v - size * 0.3, GLASS.hi);
}

const paper: Draw = (r) => {
  const sheet = poly([-23, -27], [13, -27], [23, -17], [23, 27], [-23, 27]);
  r.solid(sheet, PAPER, { shade: beyond(9, 13, 1, 1) });
  // 접은 자국: 가운데 선과 종이비행기 코가 될 두 선
  [rod(0, -25, 0, 25, 1.6), rod(0, -25, -21, -4, 1.6), rod(0, -25, 21, -4, 1.6)].forEach((s) => r.flat(s, MOON.shade));
  r.solid(poly([13, -27], [23, -17], [13, -17]), VIOLET);
};

const paperPlane: Draw = (r, on, frame) => {
  r.solid(poly([42, -9], [-38, -20], [-17, -3]), PAPER, { shade: beyond(0, -9, -0.1, 1) });
  r.solid(poly([42, -9], [-17, -3], [-12, 19]), VIOLET, { shade: beyond(-8, 4, -0.4, 1) });
  r.solid(poly([42, -9], [-4, 4], [18, 20]), PAPER, { shade: beyond(17, 9, 0.5, 1) });
  return () => {
    if (on) [[-46, -12, 13], [-40, 2, 14], [-48, 13, 20]].forEach(([u, v, n], i) => r.flat(box(u! + ((frame + i) % 2) * 3, v!, u! + ((frame + i) % 2) * 3 + n!, v! + 2), '#FFFFFF'));
  };
};

const balloon: Draw = (r, on, frame) => {
  const R = 23, cv = -11;
  /** 풍선 반폭: 위는 원, 아래는 오므라든다 */
  const half = (v: number) => (v < cv ? Math.sqrt(Math.max(0, R * R - (v - cv) ** 2)) : R - 17 * Math.max(0, (v - cv) / 27) ** 1.8);
  const lag = on && frame ? 1 : 0; // 바구니는 풍선보다 늦게 따라온다
  [-5, 5].forEach((u) => r.flat(rod(u, 14, u + lag, 24, 1.6), ORANGE.edge));
  const envelope = hull(-R, R, () => cv - R, () => 16);
  r.solid((u, v) => envelope(u, v) && Math.abs(u) <= half(v), PINK, {
    mark: (u, v) => (Math.floor((Math.asin(Math.max(-1, Math.min(1, u / half(v)))) / Math.PI + 0.5) * 5) % 2 ? MOON : null),
    shade: (u, v) => u * 0.75 + (v - cv) * 0.65 - R * 0.5,
    hi: spot(-10, cv - 10, 6.5),
  });
  r.solid(box(-7 + lag, 23, 8 + lag, 33), ORANGE, { shade: beyond(3 + lag, 29, 1, 0.6) });
  r.solid(box(-8 + lag, 22, 9 + lag, 26), GOLD);
  return () => { if (on) flame(r, 0.5, 21, 8, 3, frame * 0.6, -90); };
};

const propPlane: Draw = (r, on, frame) => {
  const body = hull(-36, 30, (u) => (u < 0 ? -10 - u * 0.2 : -10), (u) => (u < 4 ? 11 + (u - 4) * 0.27 : 11));
  r.solid(poly([-2, -8], [4, -19], [15, -19], [21, -8]), GLASS, { shade: beyond(13, -13, 1, 0.6) });
  r.solid(poly([-37, -6], [-39, -22], [-30, -22], [-17, -6]), PINK, { shade: beyond(-26, -13, 1, 0.8) });
  [2, 17].forEach((u) => {
    r.flat(rod(u, 9, u + 1, 20, 2.4), ROCK.edge);
    r.solid(oval(u + 1, 21, 5), ROCK, { shade: beyond(u + 2, 22, 1, 1) });
  });
  r.solid(body, PINK, { shade: beyond(0, 3, 0.12, 1), hi: spot(-8, -5, 13, 3.5) });
  r.solid(hull(23, 32, (u) => -10 + Math.max(0, u - 29) * 0.8, (u) => 11 - Math.max(0, u - 29) * 0.8), GOLD, { shade: beyond(27, 3, 0.12, 1) });
  r.solid(poly([-13, 0], [17, 0], [6, 11], [-27, 11]), MOON, { shade: beyond(0, 7, 0, 1) });
  r.solid(poly([-44, -4], [-27, -4], [-32, 2], [-49, 2]), MOON);
  r.solid(oval(33, 0.5, 5, 4.5), MOON, { shade: beyond(34, 2, 1, 1) });
  return () => {
    if (!on) return r.flat(box(38, -14, 40.4, 15), MOON.edge);
    if (frame) r.flat(box(38, -18, 40.4, 19), '#FFFFFFB0');
    else [-18, -8, 3, 13].forEach((v) => r.flat(box(38, v, 40.4, v + 6), '#FFFFFFD0'));
  };
};

const rocket: Draw = (r, on, frame) => {
  const half = (u: number) => (u < 2 ? 13 - ((2 - u) / 28) ** 2 * 4 : 13 * (1 - ((u - 2) / 38) ** 2));
  const body = (u0: number, u1: number) => hull(u0, u1, (u) => -half(u), half);
  r.solid(poly([-2, -10], [-24, -25], [-33, -25], [-24, -7]), MINT, { shade: beyond(-18, -14, 1, 0.8) });
  r.solid(poly([-2, 10], [-24, 25], [-33, 25], [-24, 7]), MINT, { shade: beyond(-18, 12, 0.2, 1) });
  r.solid(box(-31, -7, -23, 7.5), ROCK, { shade: beyond(0, 1, 0, 1) });
  r.solid(body(-26, 40), MOON, { shade: beyond(0, 3.5, 0.12, 1), hi: spot(-3, -7, 9, 3) });
  r.solid(body(21, 40), PINK, { shade: beyond(26, 2, 0.12, 1), hi: spot(25, -4.5, 4, 2.6) });
  r.solid(body(-14, -8), PINK, { shade: beyond(0, 3, 0.12, 1) });
  porthole(r, 6, -1, 8);
  r.solid(poly([-17, -2], [-28, -2], [-35, 1], [-28, 4], [-17, 4]), MINT);
  return () => { if (on) flame(r, -31, 0, 21, 7, frame); };
};

const shuttle: Draw = (r, on, frame) => {
  const top = (u: number) => (u < 20 ? -10 : -10 + ((u - 20) / 22) ** 2 * 14);
  const bottom = (u: number) => (u < 26 ? 10 : 10 - ((u - 26) / 16) ** 2 * 6);
  r.solid(poly([-35, -8], [-45, -28], [-35, -28], [-13, -8]), PINK, { shade: beyond(-26, -15, 1, 0.8) });
  [-5.5, 5].forEach((v) => r.solid(box(-43, v - 3.5, -34, v + 4), ROCK, { shade: beyond(0, v + 1, 0, 1) }));
  r.solid(hull(-37, 42, top, bottom), MOON, {
    mark: (u, v) => (v > 5.5 - Math.max(0, u - 24) * 0.1 ? VIOLET.shade : null),
    shade: beyond(0, 2.5, 0.08, 1),
    hi: spot(10, -6, 9, 2.6),
  });
  // 화물칸 문
  r.solid(box(-25, -7.5, 5, -0.5), VIOLET, { mark: (u) => (Math.floor((u + 25) / 6) % 2 ? VIOLET.band : null) });
  r.solid(hull(24, 36, (u) => top(u) + 2, () => -0.5), GLASS, { shade: beyond(31, -2, 1, 0.5) });
  r.solid(poly([10, 5], [-16, 5], [-42, 22], [-36, 25], [-5, 17]), MOON, { shade: beyond(-14, 15, 0.25, 1) });
  r.flat((u, v) => poly([-12, 5], [-16, 5], [-42, 22], [-38, 23])(u, v) && !poly([-10, 5], [-14, 5], [-44, 25], [-38, 25])(u, v), PINK.band, true);
  return () => {
    if (!on) return;
    flame(r, -43, -5, 15, 3.5, frame);
    flame(r, -43, 5.5, 15, 3.5, 1 - frame);
  };
};

const probe: Draw = (r, on, frame) => {
  /** 태양 전지 날개: 몸통 쪽 u0에서 바깥 u1까지, 칸을 나눈 판 두 장 */
  const wing = (dir: 1 | -1) => {
    r.solid(rod(dir * 9, 3, dir * 20, 3, 4), ROCK);
    [[16, 31], [32, 47]].forEach(([a, b]) => {
      const u0 = dir > 0 ? a! : -b!, u1 = dir > 0 ? b! : -a!;
      r.solid(box(u0, -6, u1, 12), VIOLET, {
        mark: (u, v) => (Math.abs(u - (u0 + u1) / 2) < 0.8 || Math.abs(v - 3) < 0.8 ? VIOLET.hi : null),
        shade: (u, v) => (Math.abs(u - (u0 + u1) / 2) < 0.8 || Math.abs(v - 3) < 0.8 ? -9 : (u - (u0 + u1) / 2) * 0.7 + (v - 3) * 0.7 - 1),
      });
    });
  };
  wing(-1);
  wing(1);
  // 자력계 막대와 아래 분사구
  r.flat(rod(-7, -8, -17, -24, 1.8), MOON.shade);
  r.solid(oval(-17, -24, 3.2), MINT);
  r.solid(poly([-5, 15], [5, 15], [7, 22], [-7, 22]), ROCK, { shade: beyond(1, 18, 1, 0.4) });
  // 금박 몸통
  r.solid(poly([-8, -10], [8, -10], [13, -4], [13, 12], [8, 18], [-8, 18], [-13, 12], [-13, -4]), GOLD, {
    shade: beyond(4, 8, 1, 1),
    hi: spot(-7, -4, 4.5),
  });
  porthole(r, 0, 5, 7.5);
  if (on && frame) r.dot(0, 5, '#FFFFFF', 3);
  // 위로 향한 접시 안테나: 뒤 받침, 볼록한 바깥, 오목한 안쪽, 수신기
  r.solid(rod(3, -9, 6, -15, 5), ROCK);
  const lean = 0.42, cos = Math.cos(lean), sin = Math.sin(lean);
  const dish = (ru: number, rv: number, dv: number) => (u: number, v: number) => {
    const a = u - 9, b = v + 21, p = a * cos + b * sin, q = b * cos - a * sin;
    return (p / ru) ** 2 + ((q - dv) / rv) ** 2 <= 1;
  };
  const bowl = dish(18, 11, 0);
  r.solid((u, v) => bowl(u, v) && (v + 21) * cos - (u - 9) * sin >= -1, MOON, { shade: beyond(12, -14, 1, 0.7) });
  r.solid(dish(18, 5.5, 0), MOON, { mark: (u, v) => (dish(15, 3.4, 0.4)(u, v) ? VIOLET.band : null) });
  r.flat(rod(9, -20, 15, -33, 1.8), MOON.edge);
  r.solid(oval(15, -33, 3.6), PINK, { shade: beyond(16, -32, 1, 1) });
  return () => { if (on) flame(r, 0, 22, 13, 5, frame, 90, true); };
};

const liner: Draw = (r, on, frame) => {
  const lamp = (i: number) => ((i * 3 + (on ? frame : 0)) % 7 === 0 ? VIOLET.shade : LAMP);
  const half = (u: number) => (u < 8 ? 16 - Math.max(0, -44 - u) * 0.6 : 16 * Math.sqrt(Math.max(0, 1 - ((u - 8) / 52) ** 2)));
  const body = (u0: number, u1: number) => hull(u0, u1, (u) => 6 - half(u), (u) => 6 + half(u));
  /** 몸통을 감싸는 거주 고리. 뒤쪽 절반은 몸통에 가려진다 */
  const ring = (front: boolean) => r.solid((u, v) => u > -14 !== front && oval(-14, 5, 13, 34)(u, v) && !oval(-14, 5, 6.5, 27)(u, v), front ? PINK : { ...PINK, body: PINK.shade }, {
    shade: front ? beyond(0, 16, 0, 1) : undefined,
    hi: front ? spot(-24, -10, 3, 7) : undefined,
  });
  ring(false);
  r.solid(poly([-44, -4], [-58, -26], [-46, -26], [-26, -8]), MINT, { shade: beyond(-38, -14, 1, 0.8) });
  // 전망 갑판과 유리 돔
  r.solid(oval(17, -24, 8), GLASS, { shade: beyond(19, -22, 1, 1), hi: spot(14, -28, 3) });
  r.solid(hull(4, 34, (u) => -22 + Math.max(0, u - 28), () => -13), MOON);
  r.solid(hull(-2, 44, (u) => -14 + Math.max(0, u - 37), () => 0), MOON, { shade: beyond(0, -7, 0, 1) });
  for (let i = 0; i < 4; i++) r.dot(10 + i * 6, -17.5, lamp(i + 1), 3);
  // 몸통과 창문
  r.solid(box(-59, -2, -50, 14), ROCK, { shade: beyond(0, 8, 0, 1) });
  r.solid(body(-54, 60), VIOLET, {
    mark: (_, v) => (v > 1 && v < 5 ? VIOLET.band : null),
    shade: beyond(0, 11, 0.1, 1),
    hi: spot(8, -5, 16, 3),
  });
  r.solid(body(42, 48), PINK, { shade: beyond(0, 10, 0.1, 1) });
  for (let i = 0; i < 13; i++) if (i < 3 || i > 5) r.dot(-46 + i * 7, 3, lamp(i), 3);
  for (let i = 0; i < 11; i++) if (i < 3 || i > 5) r.dot(-43 + i * 7, 10, lamp(i + 4), 3);
  ring(true);
  [-20, -10, 0, 10, 20].forEach((dv, i) => r.dot(-14 - 9.8 * Math.sqrt(1 - (dv / 31) ** 2), 5 + dv, lamp(i + 1), 3));
  return () => { if (on) flame(r, -59, 6, 17, 7, frame); };
};

const SHIPS: Draw[] = [paper, paperPlane, balloon, propPlane, rocket, shuttle, probe, liner];

/** 단계별 자세: 기울기(도, 양수면 앞이 들림), 장면 안 가운데 위치(가로 비율, 세로 비율) */
export const POSES: { tilt: number; x: number; y: number }[] = [
  { tilt: 16, x: 0.36, y: 0.46 },
  { tilt: 0, x: 0.4, y: 0.47 },
  { tilt: 3, x: 0.36, y: 0.5 },
  { tilt: 12, x: 0.36, y: 0.48 },
  { tilt: 28, x: 0.38, y: 0.48 },
  { tilt: 15, x: 0.38, y: 0.46 },
  { tilt: 14, x: 0.34, y: 0.55 },
  { tilt: 7, x: 0.33, y: 0.5 },
];

export const SHIP_DOTS = { width: 150, height: 110 };
/** 두 그림을 바꾸는 간격(ms). 열기구는 천천히 흔들린다 */
export const frameMs = (stage: number) => (stage === 2 ? 1200 : 150);

/** on: 읽는 중인 책이 있어 불이 켜짐. frame 0·1을 번갈아 보이면 불꽃과 프로펠러가 움직인다 */
export function drawShip(stage: number, on = false, frame: 0 | 1 = 0): Art {
  const r = new Rig(SHIP_DOTS.width, SHIP_DOTS.height, POSES[stage]!.tilt * (stage === 2 && on && frame ? -1 : 1));
  const after = SHIPS[stage]!(r, on, frame);
  r.halo();
  after?.();
  return r.c.toArt();
}
