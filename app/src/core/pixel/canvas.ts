// 픽셀 그림판: 도트 판에 색을 칠하고, 같은 색이 이어진 가로 구간을 SVG path로 묶는다
import type { Art } from './PixelArt.vue';

export type Fill = string | ((x: number, y: number) => string | null);

/** 두 배로 키우며 계단진 모서리를 다듬는다 (Scale2x) */
function scale2x(g: (string | null)[][]): (string | null)[][] {
  const out: (string | null)[][] = [];
  g.forEach((row, y) => {
    const up: (string | null)[] = [], down: (string | null)[] = [];
    row.forEach((p, x) => {
      const a = g[y - 1]?.[x] ?? null, d = g[y + 1]?.[x] ?? null, l = row[x - 1] ?? null, r = row[x + 1] ?? null;
      const mix = a !== d && l !== r;
      up.push(mix && l === a ? l : p, mix && a === r ? r : p);
      down.push(mix && l === d ? l : p, mix && d === r ? r : p);
    });
    out.push(up, down);
  });
  return out;
}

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
  /**
   * 기울인 새 판(w×h, 가운데 기준). 각도는 도 단위, 양수면 오른쪽이 올라간다.
   * 그냥 돌리면 도트가 뭉개지므로 8배로 매끈하게 키운 다음(Scale2x 세 번) 한 점씩 골라 온다
   */
  turned(degrees: number, w: number, h: number): Canvas {
    let g = this.g;
    for (let i = 0; i < 3; i++) g = scale2x(g);
    const out = new Canvas(w, h);
    const a = (degrees * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = x + 0.5 - w / 2, dy = y + 0.5 - h / 2;
      const u = dx * cos - dy * sin + this.W / 2, v = dx * sin + dy * cos + this.H / 2;
      out.g[y]![x] = g[Math.floor(v * 8)]?.[Math.floor(u * 8)] ?? null;
    }
    return out;
  }
  /** 다른 판을 위에 얹는다 (같은 크기) */
  over(top: Canvas) {
    top.g.forEach((row, y) => row.forEach((c, x) => c && this.put(x, y, c)));
  }
  private fill(x: number, y: number, c: Fill) {
    const col = typeof c === 'function' ? c(x, y) : c;
    if (col) this.put(x, y, col);
  }
}
