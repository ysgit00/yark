// 비행선 8단계 (docs/BOOKS.md '비행선'). 수평으로 그린 뒤 POSES대로 기울이고, 외곽선은 그다음에 두른다.
// 행성과 도트 밀도를 맞추는 규칙: 무늬와 선은 2도트 이상, 한 면은 세 톤, 점 섞기는 중간 → 어두운 톤 경계 한 곳만, 확대·축소 없음
import { Canvas } from '../../../core/pixel/canvas';
import type { Art } from '../../../core/pixel/PixelArt.vue';

const INK = '#2A1B4A';
const WHITE = '#FFFFFF', PALE = '#E4DAF8', LILAC = '#B7A2FF', VIOLET = '#8468E8', DEEP = '#4E33B0';
const PINK = '#FF5FA2', PINK_HI = '#FFA3CB', PINK_LO = '#D6246E';
const MINT = '#5FD6C6', MINT_HI = '#B4F5EA', MINT_LO = '#2F9C92';
const LIGHT = '#FFE27A', FIRE = '#FF9A4D', GLASS = '#8FE3FF', STEEL = '#8C7FAE';

type Tones = readonly [hi: string, mid: string, lo: string];
const PAPER: Tones = [WHITE, PALE, LILAC];
const ROSE: Tones = [PINK_HI, PINK, PINK_LO];
const TEAL: Tones = [MINT_HI, MINT, MINT_LO];
const GOLD: Tones = ['#FFF3B8', LIGHT, '#D99A35'];
const HULL: Tones = [PALE, LILAC, VIOLET];
const METAL: Tones = [PALE, STEEL, '#5F5388'];

/** 위에서 아래로 세 톤. 밝은 띠는 또렷하게, 어두운 쪽 경계만 점을 섞는다 */
const shade = (top: number, bottom: number, [hi, mid, lo]: Tones) => (x: number, y: number) => {
  const t = (y + 0.5 - top) / (bottom - top), mix = 1 / (bottom - top);
  if (t < 0.24) return hi;
  return t > 0.66 + mix || (t > 0.66 - mix && (x + y) % 2) ? lo : mid;
};
/** 2도트 굵기의 선 */
const bar = (c: Canvas, x1: number, y1: number, x2: number, y2: number, col: string) => {
  const flat = Math.abs(x2 - x1) > Math.abs(y2 - y1);
  c.line(x1, y1, x2, y2, col);
  c.line(x1 + (flat ? 0 : 1), y1 + (flat ? 1 : 0), x2 + (flat ? 0 : 1), y2 + (flat ? 1 : 0), col);
};
/** 둥근 통: 위아래 가장자리 곡선 사이를 세 톤으로 */
function tube(c: Canvas, x0: number, x1: number, top: (x: number) => number, bottom: (x: number) => number, tones: Tones) {
  for (let x = x0; x < x1; x++) {
    const a = Math.round(top(x)), b = Math.round(bottom(x));
    c.rect(x, a, 1, b - a, shade(a, b, tones));
  }
}
/** 뒤로 뿜는 불꽃. (x, y)가 분사구, frame마다 길이가 바뀐다 */
function flame(c: Canvas, x: number, y: number, len: number, half: number, frame: number) {
  const n = len - frame * 3;
  for (let i = 0; i < n; i++) {
    const h = Math.round(half * (1 - i / n));
    c.rect(x - i, y - h, 1, h * 2 + 1, i < n * 0.4 ? LIGHT : i < n * 0.75 ? FIRE : PINK);
  }
}

/** c: 외곽선을 두를 몸체, fx: 그 위에 외곽선 없이 얹는 것 (줄·바람·프로펠러) */
type Draw = (c: Canvas, on: boolean, frame: number, fx: Canvas) => void;

const paper: Draw = (c) => {
  c.poly([[16, 21], [57, 9], [77, 46], [35, 59]], WHITE);
  c.poly([[77, 46], [35, 59], [31, 51], [73, 38]], PALE);
  c.poly([[48, 12], [57, 9], [62, 18]], LILAC);
  bar(c, 36, 17, 54, 50, LILAC);
  bar(c, 35, 17, 25, 36, LILAC);
  bar(c, 38, 17, 63, 27, LILAC);
};

const paperPlane: Draw = (c, on, frame, fx) => {
  c.poly([[90, 23], [10, 12], [31, 29]], (x, y) => (y < 17 + (x - 10) * 0.08 ? WHITE : PALE));
  c.poly([[90, 23], [31, 29], [36, 51]], VIOLET);
  c.poly([[90, 23], [36, 51], [44, 37]], DEEP);
  c.poly([[90, 23], [44, 36], [66, 52]], (x, y) => (x + y > 108 || (x + y > 104 && (x >> 1) % 2) ? PALE : WHITE));
  if (on) [[2, 20, 13], [8, 32, 14], [0, 43, 20]].forEach(([x, y, n], i) => fx.rect(x! + ((frame + i) % 2) * 3, y!, n!, 2, WHITE));
};

const balloon: Draw = (c, on, frame, fx) => {
  const cx = 48, top = 1, bottom = 45;
  for (let y = top; y < bottom; y++) {
    const t = (y - top) / (bottom - top);
    const half = t < 0.45 ? 24 * Math.sqrt(1 - ((0.45 - t) / 0.45) ** 2) : 24 - 17 * ((t - 0.45) / 0.55) ** 1.6;
    for (let x = Math.ceil(cx - half); x < cx + half; x++) {
      const u = (x + 0.5 - cx) / half;
      const stripe = Math.floor((Math.asin(Math.max(-1, Math.min(1, u))) / Math.PI + 0.5) * 5);
      const dark = u > 0.6 || (u > 0.52 && (x + y) % 2 === 0);
      c.put(x, y, stripe === 2 ? PINK : stripe % 4 ? WHITE : dark ? MINT_LO : MINT);
      if (dark && stripe % 2) c.put(x, y, LILAC);
    }
  }
  const lag = on && frame ? 1 : 0; // 바구니는 풍선보다 늦게 따라온다
  c.rect(40 + lag, 53, 16, 3, '#8A4B2A');
  c.rect(41 + lag, 56, 14, 7, (x) => (x > 50 + lag ? '#B06A38' : '#D98B4F'));
  [42, 52].forEach((x) => bar(fx, x, 45, x + lag, 52, INK));
  if (on) fx.rect(46, 47 + frame, 4, 5 - frame, FIRE);
};

const propPlane: Draw = (c, on, frame, fx) => {
  c.poly([[8, 10], [18, 10], [28, 28], [12, 30]], shade(8, 34, ROSE));
  c.poly([[9, 27], [28, 22], [58, 20], [76, 23], [80, 32], [76, 41], [56, 44], [28, 38]], shade(20, 44, ROSE));
  c.poly([[43, 21], [49, 11], [60, 11], [67, 21]], (x, y) => (x + y < 66 ? WHITE : GLASS));
  c.rect(74, 24, 4, 17, LIGHT);
  c.poly([[34, 30], [62, 30], [52, 39], [22, 39]], (_, y) => (y > 36 ? LILAC : WHITE));
  c.poly([[6, 26], [22, 26], [18, 32], [2, 32]], (_, y) => (y > 29 ? LILAC : WHITE));
  c.rect(50, 44, 3, 7, STEEL);
  c.rect(64, 42, 3, 9, STEEL);
  [51.5, 65.5].forEach((x) => {
    c.ellipse(x, 54, 5, 5, '#5F5388');
    c.ellipse(x, 54, 2, 2, PALE);
  });
  c.ellipse(80, 32, 5, 4, WHITE);
  if (!on) fx.rect(85, 18, 2, 28, INK);
  else if (frame) fx.rect(85, 15, 2, 34, '#FFFFFFB0');
  else [15, 24, 33, 42].forEach((y) => fx.rect(85, y, 2, 6, '#FFFFFFD0'));
};

const rocket: Draw = (c, on, frame) => {
  if (on) flame(c, 18, 32, 18, 7, frame);
  c.poly([[42, 20], [18, 6], [12, 6], [24, 24]], shade(4, 28, TEAL));
  c.poly([[42, 44], [18, 58], [12, 58], [24, 40]], MINT_LO);
  c.rect(17, 25, 6, 14, STEEL);
  c.poly([[22, 21], [44, 18], [64, 19], [78, 24], [90, 32], [78, 40], [64, 45], [44, 46], [22, 43]], shade(18, 46, PAPER));
  c.poly([[69, 20], [78, 24], [90, 32], [78, 40], [69, 43]], shade(18, 46, ROSE));
  c.rect(28, 20, 4, 24, PINK);
  c.ellipse(54, 31, 7, 7, DEEP);
  c.ellipse(54, 31, 5, 5, GLASS);
  c.rect(51, 28, 3, 3, WHITE);
};

const shuttle: Draw = (c, on, frame) => {
  if (on) {
    flame(c, 11, 28, 11, 3, frame);
    flame(c, 11, 38, 11, 3, 1 - frame);
  }
  c.poly([[14, 24], [6, 4], [16, 4], [36, 22]], (x, y) => (x < 9 + y * 0.42 ? PINK : y > 16 ? LILAC : PALE));
  c.rect(11, 25, 5, 6, STEEL);
  c.rect(11, 35, 5, 6, STEEL);
  c.poly([[15, 22], [66, 20], [78, 24], [90, 34], [86, 40], [70, 43], [15, 43]], shade(12, 47, [WHITE, WHITE, DEEP]));
  c.poly([[56, 37], [30, 37], [8, 52], [14, 55], [44, 49]], (_, y) => (y > 49 ? DEEP : y > 45 ? LILAC : PALE));
  c.poly([[70, 24], [77, 25], [83, 30], [71, 30]], GLASS);
  c.rect(28, 25, 28, 6, PALE);
  c.rect(32, 27, 6, 2, PINK);
  c.rect(46, 27, 6, 2, MINT_LO);
};

const probe: Draw = (c, on, frame, fx) => {
  /** 비스듬히 누운 태양 전지판: 왼쪽 위 모서리, 가로 길이, 아래로 갈수록 밀리는 거리, 높이 */
  const panel = (x: number, y: number, w: number, sx: number, h: number) => {
    c.poly([[x, y], [x + w, y], [x + w + sx, y + h], [x + sx, y + h]], (a, b) => {
      const u = a - x - (sx * (b - y)) / h;
      return b < y + 2 ? PALE : u > w * 0.36 && u < w * 0.52 ? GLASS : Math.floor(u) % 12 > 9 ? LILAC : '#5A48D0';
    });
  };
  panel(18, 2, 32, 8, 12);
  c.rect(39, 14, 4, 8, STEEL);
  c.rect(14, 31, 18, 4, STEEL);
  c.rect(5, 27, 10, 12, shade(27, 39, METAL));
  // 접시 뒷면(볼록)
  c.ellipse(67, 31, 13, 24, shade(8, 58, HULL));
  // 금박 몸통: 윗면·옆면·앞면
  c.poly([[29, 25], [35, 19], [58, 19], [52, 25]], GOLD[0]);
  c.poly([[52, 25], [58, 19], [58, 37], [52, 43]], '#B97A22');
  c.rect(29, 25, 23, 18, shade(19, 46, [LIGHT, LIGHT, GOLD[2]]));
  c.ellipse(37, 33, 5, 5, DEEP);
  c.ellipse(37, 33, 3, 3, on && frame ? WHITE : GLASS);
  c.rect(45, 29, 4, 3, PINK);
  c.rect(45, 35, 4, 3, MINT_LO);
  // 접시 안쪽(오목): 테두리는 밝고 왼쪽 위가 어둡다
  c.ellipse(72, 31, 12, 25, WHITE);
  c.ellipse(73, 31, 9.5, 22, (x, y) => {
    const t = ((x - 73) / 9.5) * 0.7 + ((y - 31) / 22) * 0.8;
    return t > 0.3 ? PALE : t < -0.45 || (t < -0.35 && (x + y) % 2) ? VIOLET : LILAC;
  });
  bar(c, 74, 31, 88, 31, DEEP);
  c.ellipse(89, 32, 4, 4, PINK);
  c.rect(41, 43, 4, 7, PALE);
  panel(24, 48, 38, 8, 13);
  if (on) fx.rect(1 - frame, 31, 3 + frame, 4, MINT_HI);
};

/** 130×88 판에 크게 그린다 (다른 기체는 96×64) */
const liner: Draw = (c, on, frame) => {
  const lamp = (i: number) => ((i * 3 + (on ? frame : 0)) % 7 === 0 ? VIOLET : '#FFC65C');
  /** 몸통을 감싸는 거주 고리. 뒤쪽 절반은 몸통에 가려지고 앞쪽은 덮는다 */
  const ring = (front: boolean) => {
    const cx = 52, cy = 45;
    c.rect(38, 4, 28, 82, (x, y) => {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      if (dx > 0 === front) return null;
      const outer = (dx / 13) ** 2 + (dy / 40) ** 2, inner = (dx / 7) ** 2 + (dy / 34) ** 2;
      if (outer > 1) return front && outer < 1.3 && Math.abs(dy) < 17 ? DEEP : null; // 몸통에 드리운 그림자
      if (inner < 1) return front && inner > 0.55 && Math.abs(dy) < 17 ? DEEP : null;
      return !front ? DEEP : dy > 16 ? LILAC : WHITE;
    });
    if (front) [-24, -12, 0, 12, 24].forEach((dy, i) => c.rect(Math.round(cx - 10 * Math.sqrt(1 - (dy / 37) ** 2)) - 1, cy + dy - 1, 3, 3, lamp(i + 1)));
  };
  if (on) flame(c, 16, 28, 12, 3, 1 - frame);
  tube(c, 16, 46, () => 22, () => 34, HULL);
  ring(false);
  c.poly([[16, 36], [6, 13], [17, 13], [38, 34]], (x, y) => (x < 11 + (y - 13) * 0.45 ? PINK_HI : PINK));
  // 전망 갑판 두 층과 유리 돔
  c.ellipse(84, 14, 8, 8, (x, y) => (x < 82 && y < 12 ? WHITE : GLASS));
  const deck = (x0: number, x1: number, y: number, k: number) => {
    c.poly([[x0, y], [x1 - 6, y], [x1, y + 9], [x0, y + 9]], (_, b) => (b > y + 6 ? LILAC : WHITE));
    for (let x = x0 + 4, i = k; x < x1 - 7; x += 6, i++) c.rect(x, y + 3, 3, 3, lamp(i));
  };
  deck(71, 103, 14, 1);
  deck(66, 112, 23, 3);
  // 몸통
  const round = (x: number) => Math.sqrt(Math.max(0, 1 - ((x - 72) / 54) ** 2));
  const top = (x: number) => (x < 72 ? 31 + Math.max(0, 18 - x) * 0.7 : 49 - 18 * round(x));
  const bottom = (x: number) => (x < 72 ? 65 - Math.max(0, 18 - x) : 49 + 16 * round(x));
  tube(c, 10, 126, top, bottom, HULL);
  tube(c, 107, 114, top, bottom, ROSE);
  for (let x = 18, i = 0; x < 102; x += 7, i++) {
    c.rect(x, 42, 3, 3, lamp(i));
    c.rect(x, 49, 3, 3, lamp(i + 4));
  }
  ring(true);
  // 앞쪽 엔진
  c.poly([[58, 58], [72, 58], [66, 68], [52, 68]], DEEP);
  if (on) flame(c, 20, 73, 18, 5, frame);
  const end = (x: number) => Math.max(0, (x - 66) / 16) ** 2 * 7;
  tube(c, 20, 82, (x) => 65 + end(x), (x) => 81 - end(x), TEAL);
  c.rect(19, 66, 6, 14, STEEL);
  c.rect(64, 65, 4, 16, PINK);
};

const SHIPS: Draw[] = [paper, paperPlane, balloon, propPlane, rocket, shuttle, probe, liner];

/** 단계별 자세: 기울기(도, 양수면 앞이 들림), 장면 안 가운데 위치(가로 비율, 세로 비율), glow: 어두운 우주에서 외곽선이 묻히지 않게 그 바깥에 두르는 빛 테 */
export const POSES: { tilt: number; x: number; y: number; glow?: string }[] = [
  { tilt: 0, x: 0.36, y: 0.48 },
  { tilt: 0, x: 0.4, y: 0.47 },
  { tilt: 3, x: 0.36, y: 0.46 },
  { tilt: 12, x: 0.36, y: 0.47 },
  { tilt: 28, x: 0.38, y: 0.47, glow: VIOLET },
  { tilt: 15, x: 0.38, y: 0.42, glow: VIOLET },
  { tilt: 20, x: 0.34, y: 0.5, glow: VIOLET },
  { tilt: 7, x: 0.29, y: 0.53, glow: VIOLET },
];

export const SHIP_DOTS = { width: 150, height: 110 };
/** 두 그림을 바꾸는 간격(ms). 열기구는 천천히 흔들린다 */
export const frameMs = (stage: number) => (stage === 2 ? 1200 : 150);

/** on: 읽는 중인 책이 있어 불이 켜짐. frame 0·1을 번갈아 보이면 불꽃과 프로펠러가 움직인다 */
export function drawShip(stage: number, on = false, frame: 0 | 1 = 0): Art {
  const [w, h] = stage === 7 ? [130, 88] : [96, 64];
  const body = new Canvas(w!, h!), fx = new Canvas(w!, h!);
  SHIPS[stage]!(body, on, frame, fx);
  const tilt = POSES[stage]!.tilt * (stage === 2 && on && frame ? -1 : 1);
  const turn = (c: Canvas) => c.turned(tilt, SHIP_DOTS.width, SHIP_DOTS.height);
  const out = turn(body);
  out.outline(INK);
  if (POSES[stage]!.glow) out.outline(POSES[stage]!.glow!);
  out.over(turn(fx));
  return out.toArt();
}
