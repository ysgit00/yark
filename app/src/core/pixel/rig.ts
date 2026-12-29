// 기울어진 물체를 행성과 같은 방식으로 칠한다: 도트마다 기울인 좌표(u = 앞쪽, v = 아래쪽, 원점은 판 가운데)를 구해
// 도형 안인지 보고 바탕 → 그늘(경계는 점 섞기) → 밝은 점 → 같은 색 외곽선 순으로 정한다. 그린 뒤에 돌리지 않으므로 선과 점이 뭉개지지 않는다
import { Canvas } from './canvas';
import { HALO, type Material } from './materials';

export type Shape = (u: number, v: number) => boolean;
/** 0보다 크면 안쪽. 값은 경계에서 떨어진 거리(도트) */
type Depth = (u: number, v: number) => number;
interface Look {
  /** 그늘이 지는 곳 */
  shade?: Depth;
  /** 밝은 점 */
  hi?: Depth;
  /** 바탕 위 무늬: 색, 또는 그늘까지 따로 지는 재질. null이면 바탕 그대로 */
  mark?: (u: number, v: number) => string | Material | null;
}

export const oval = (cu: number, cv: number, ru: number, rv = ru): Shape => (u, v) => ((u - cu) / ru) ** 2 + ((v - cv) / rv) ** 2 <= 1;
export const box = (u0: number, v0: number, u1: number, v1: number): Shape => (u, v) => u >= u0 && u < u1 && v >= v0 && v < v1;
export const poly = (...points: [number, number][]): Shape => (u, v) => {
  let inside = false;
  points.forEach(([u1, v1], i) => {
    const [u2, v2] = points[(i + 1) % points.length]!;
    if (v1 <= v !== v2 <= v && u < u1 + ((v - v1) * (u2 - u1)) / (v2 - v1)) inside = !inside;
  });
  return inside;
};
/** u0~u1에서 위아래 곡선 사이 */
export const hull = (u0: number, u1: number, top: (u: number) => number, bottom: (u: number) => number): Shape =>
  (u, v) => u >= u0 && u <= u1 && v >= top(u) && v <= bottom(u);
/** 두 점을 잇는 굵은 선 */
export const rod = (u1: number, v1: number, u2: number, v2: number, thick: number): Shape => (u, v) => {
  const du = u2 - u1, dv = v2 - v1;
  const t = Math.max(0, Math.min(1, ((u - u1) * du + (v - v1) * dv) / (du * du + dv * dv)));
  return Math.hypot(u - u1 - du * t, v - v1 - dv * t) <= thick / 2;
};
/** 점(cu, cv)을 지나고 (nu, nv) 쪽으로 깊어지는 그늘 */
export const beyond = (cu: number, cv: number, nu: number, nv: number): Depth => {
  const n = Math.hypot(nu, nv);
  return (u, v) => ((u - cu) * nu + (v - cv) * nv) / n;
};
export const spot = (cu: number, cv: number, ru: number, rv = ru): Depth => (u, v) => (1 - Math.hypot((u - cu) / ru, (v - cv) / rv)) * Math.min(ru, rv);

export class Rig {
  readonly c: Canvas;
  private readonly cos: number;
  private readonly sin: number;
  /** degrees: 양수면 앞(오른쪽)이 들린다 */
  constructor(W: number, H: number, degrees: number) {
    this.c = new Canvas(W, H);
    this.cos = Math.cos((degrees * Math.PI) / 180);
    this.sin = Math.sin((degrees * Math.PI) / 180);
  }
  private at(x: number, y: number): [number, number] {
    const dx = x + 0.5 - this.c.W / 2, dy = y + 0.5 - this.c.H / 2;
    return [dx * this.cos - dy * this.sin, dx * this.sin + dy * this.cos];
  }
  private each(fn: (x: number, y: number, u: number, v: number) => void) {
    for (let y = 0; y < this.c.H; y++) for (let x = 0; x < this.c.W; x++) fn(x, y, ...this.at(x, y));
  }
  /** 외곽선을 두른 덩어리 */
  solid(shape: Shape, m: Material, { shade, hi, mark }: Look = {}) {
    const inside = (x: number, y: number) => shape(...this.at(x, y));
    this.each((x, y, u, v) => {
      if (!shape(u, v)) return;
      const over = mark?.(u, v) ?? m;
      let col = typeof over === 'string' ? over : over.body;
      const s = shade?.(u, v) ?? -99, h = hi?.(u, v) ?? -99, even = (x + y) % 2 === 0;
      if (s > 0 || (s > -2 && even)) col = typeof over === 'string' ? m.shade : over.shade;
      if (h > 1.5 || (h > 0 && even)) col = m.hi;
      if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) col = m.edge;
      this.c.put(x, y, col);
    });
  }
  /** 외곽선 없는 무늬. over면 이미 칠한 곳에만 */
  flat(shape: Shape, col: string, over = false) {
    this.each((x, y, u, v) => shape(u, v) && (!over || this.c.get(x, y)) && this.c.put(x, y, col));
  }
  /** 창문·불빛처럼 작은 무늬: 기울여도 모양이 흐트러지지 않는 네모 한 칸 */
  dot(u: number, v: number, col: string, w = 2, h = w) {
    const x = Math.round(u * this.cos + v * this.sin + this.c.W / 2 - w / 2), y = Math.round(-u * this.sin + v * this.cos + this.c.H / 2 - h / 2);
    this.c.rect(x, y, w, h, col);
  }
  /** 행성의 대기처럼 몸 둘레에 옅은 띠를 두른다 */
  halo(width = 2) {
    for (let i = 0; i < width; i++) this.c.outline(HALO);
  }
}
