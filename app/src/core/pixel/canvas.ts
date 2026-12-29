// 픽셀 그림판: 도트 판에 색을 칠하고, 같은 색이 이어진 가로 구간을 SVG path로 묶는다
import type { Art } from './PixelArt.vue';

export type Fill = string | ((x: number, y: number) => string | null);

export class Canvas {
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

  // ── 도형 (색은 문자열, 또는 자리마다 색을 정하는 함수. null이면 칠하지 않는다) ──
  rect(x: number, y: number, w: number, h: number, c: Fill) {
    for (let b = y; b < y + h; b++) for (let a = x; a < x + w; a++) this.fill(a, b, c);
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, c: Fill) {
    for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
      if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1) this.fill(x, y, c);
    }
  }
  poly(points: [number, number][], c: Fill) {
    for (let y = 0; y < this.H; y++) {
      const xs: number[] = [];
      points.forEach(([x1, y1], i) => {
        const [x2, y2] = points[(i + 1) % points.length]!;
        if (y1 <= y + 0.5 !== y2 <= y + 0.5) xs.push(x1 + ((y + 0.5 - y1) * (x2 - x1)) / (y2 - y1));
      });
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) for (let x = Math.round(xs[i]!); x < Math.round(xs[i + 1]!); x++) this.fill(x, y, c);
    }
  }
  line(x1: number, y1: number, x2: number, y2: number, c: Fill) {
    const n = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1);
    for (let i = 0; i <= n; i++) this.fill(Math.round(x1 + ((x2 - x1) * i) / n), Math.round(y1 + ((y2 - y1) * i) / n), c);
  }
  /** 칠한 곳의 바깥 한 칸을 두른다 */
  outline(c: string) {
    const edge: [number, number][] = [];
    for (let y = 0; y < this.H; y++) for (let x = 0; x < this.W; x++) {
      if (!this.get(x, y) && (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1))) edge.push([x, y]);
    }
    edge.forEach(([x, y]) => this.put(x, y, c));
  }
  /** 반투명한 색(#RRGGBBAA)을 이미 칠한 색 위에 섞는다 */
  glaze(x: number, y: number, c: string) {
    const under = this.get(x, y);
    if (c.length < 9 || under?.length !== 7) return this.put(x, y, c);
    const part = (s: string, i: number) => parseInt(s.slice(i, i + 2), 16), a = part(c, 7) / 255;
    this.put(x, y, '#' + [1, 3, 5].map((i) => Math.round(part(under, i) * (1 - a) + part(c, i) * a).toString(16).padStart(2, '0')).join(''));
  }
  /** 다른 판을 위에 얹는다 (같은 크기) */
  over(top: Canvas) {
    top.g.forEach((row, y) => row.forEach((c, x) => c && this.glaze(x, y, c)));
  }
  private fill(x: number, y: number, c: Fill) {
    const col = typeof c === 'function' ? c(x, y) : c;
    if (col) this.put(x, y, col);
  }
}
