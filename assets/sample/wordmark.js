// The wordmark: eleven letters whose heights are the eleven bars of a normal curve.
import { GLYPHS, NAME, columns } from './glyphs.js';
import { N, STRIDE, Shape } from './field.js';

const SPAN = 2.05;                       // the first and last letters sit about two standard deviations out
export const REST = { mu: .5, sigma: 1 };

export class Wordmark {
  constructor() {
    this.h = new Float32Array(NAME.length); this.v = new Float32Array(NAME.length); this.goal = new Float32Array(NAME.length);
    this.tris = new Float32Array(9000 * 3); this.count = 0; this.scratch = [];
    this.mu = REST.mu; this.sigma = REST.sigma; this.frozen = false;
  }

  // box: where the word stands (its bottom edge is the baseline). quiet: blocks of text the letters duck under.
  place(box, quiet = []) {
    const { cols, stem, bar } = columns(box.w);
    this.box = box; this.cols = cols; this.stem = stem; this.bar = bar; this.base = box.y + box.h;
    this.low = Math.max(bar * 1.25, box.h * .105);
    this.z = cols.map(c => ((c.x + c.w / 2) / box.w * 2 - 1) * SPAN);
    this.duck(quiet);
    this.aim(this.mu, this.sigma); this.settle();
  }
  duck(quiet) {
    const { box, cols, low, base } = this;
    this.cap = cols.map(c => quiet.reduce((cap, q) => box.x + c.x < q.right && box.x + c.x + c.w > q.left ? Math.min(cap, Math.max(low, base - q.bottom)) : cap, box.h));
  }
  zAt(px) { return ((px - this.box.x) / this.box.w * 2 - 1) * SPAN; }
  xAt(z) { return this.box.x + (z / SPAN + 1) / 2 * this.box.w; }

  aim(mu, sigma) {
    this.mu = mu; this.sigma = sigma;
    for (let i = 0; i < NAME.length; i++) {
      const d = (this.z[i] - mu) / sigma;
      this.goal[i] = Math.min(this.low + (this.box.h - this.low) * Math.exp(-.5 * d * d), this.cap[i]);
    }
  }
  settle() { this.h.set(this.goal); this.v.fill(0); }

  // Critically damped springs: the letters follow quickly and never overshoot.
  step(dt, stiff = 9) {
    if (this.frozen) return false;
    let moving = false;
    for (let n = Math.ceil(dt / .009), s = dt / n; n > 0; n--) {
      for (let i = 0; i < NAME.length; i++) {
        this.v[i] += (stiff * stiff * (this.goal[i] - this.h[i]) - 2 * stiff * this.v[i]) * s;
        this.h[i] += this.v[i] * s;
      }
    }
    for (let i = 0; i < NAME.length; i++) if (Math.abs(this.goal[i] - this.h[i]) > .1 || Math.abs(this.v[i]) > 1) moving = true;
    return moving;
  }

  build() {
    const o = this.scratch, out = this.tris, { box, base, cols, stem, bar } = this;
    let n = 0;
    for (let i = 0; i < NAME.length; i++) {
      const h = this.h[i], word = i < 6 ? 0 : 1, x = box.x + cols[i].x;
      o.length = 0;
      GLYPHS[NAME[i]].draw(o, cols[i].w, h, stem, Math.min(bar, h * .3));
      for (let k = 0; k < o.length; k += 2) { out[n++] = x + o[k]; out[n++] = base - o[k + 1]; out[n++] = word; }
    }
    this.count = n / 3;
    return this.count;
  }

  // Puts N dots inside the letters as they stand now, on the same hexagonal grid the letter shader opens up on.
  // Two halves, so the first scroll can spread the work over two frames.
  sample(field) { return this.gather(field)(); }
  gather(field) {
    this.build();
    const { box, base } = this, hit = fill(this.tris, this.count, box, base, this), shape = new Shape(field), size = hit.g * .84;
    for (let i = 0; i < hit.n; i++) shape.add(hit.x[i], hit.y[i], size, hit.k[i]);
    this.grid = hit.g; this.org = [box.x, base];
    return () => shape.finish((x, y, r) => (1 - y) * .72 + r * .28);
  }
}

// Triangles (x, y, ink) to at most N evenly spaced points, by adjusting the grid until the count fits. `memo`
// remembers how much the triangles overlap, so the next fit usually lands on the first or second try.
export function fill(tris, count, box, base, memo = {}) {
  let area = 0;
  for (let i = 0; i < count * 3; i += 9) area += Math.abs((tris[i + 3] - tris[i]) * (tris[i + 7] - tris[i + 1]) - (tris[i + 6] - tris[i]) * (tris[i + 4] - tris[i + 1])) / 2;
  let g = Math.sqrt(area * (memo.cover || 1) / N * 1.1547) * 1.004, hit;
  for (let pass = 0; pass < 8; pass++) {
    hit = scan(tris, count, box, base, g);
    if (hit.n <= N && hit.n > N * .975) break;
    g *= Math.sqrt(hit.n / N) * 1.004;
  }
  hit.g = g; memo.cover = hit.n * g * g / 1.1547 / area;
  return hit;
}

function scan(tris, count, box, base, g) {
  const rh = g * .8660254, W = Math.ceil(box.w / g) + 4, H = Math.ceil(box.h / rh) + 4;
  const seen = new Uint8Array(W * H), x = [], y = [], k = [];
  let l, r, Y;
  const edge = (px, py, qx, qy) => {                             // widen [l, r] by where this edge crosses the row
    if ((py < Y && qy < Y) || (py > Y && qy > Y)) return;
    if (py === qy) { l = Math.min(l, px, qx); r = Math.max(r, px, qx); return; }
    const X = px + (Y - py) / (qy - py) * (qx - px); if (X < l) l = X; if (X > r) r = X;
  };
  for (let t = 0; t < count * 3; t += 9) {
    const ax = tris[t] - box.x, ay = base - tris[t + 1], bx = tris[t + 3] - box.x, by = base - tris[t + 4], cx = tris[t + 6] - box.x, cy = base - tris[t + 7];
    const lo = Math.max(0, Math.ceil(Math.min(ay, by, cy) / rh - 1e-6)), hi = Math.min(H - 1, Math.floor(Math.max(ay, by, cy) / rh + 1e-6));
    for (let j = lo; j <= hi; j++) {
      Y = j * rh; l = Infinity; r = -Infinity; edge(ax, ay, bx, by); edge(bx, by, cx, cy); edge(cx, cy, ax, ay);
      const off = (j & 1) * g * .5;
      for (let i = Math.ceil((l - off) / g - 1e-6); i <= (r - off) / g + 1e-6; i++) {
        const at = j * W + i + 1;
        if (i < 0 || i + 1 >= W || seen[at]) continue;
        seen[at] = 1; x.push(box.x + i * g + off); y.push(base - Y); k.push(tris[t + 2]);
      }
    }
  }
  return { n: x.length, x, y, k };
}

// A light rain of new observations, drawn from the current curve, that falls behind the letters.
export class Rain {
  constructor(field, n = 64) {
    this.field = field; this.n = n; this.data = new Float32Array(n * STRIDE);
    this.drops = Array.from({ length: n }, (_, i) => ({ x: -100, y: 1e4, v: 0, wait: i / n * 2.4 }));
    this.buf = field.buffer(this.data);
  }
  step(dt, mark, quiet, size) {                                    // no drop falls through a block of text
    const { data, drops, field } = this;
    drops.forEach((d, i) => {
      if (d.wait > 0) { d.wait -= dt; d.y = -40; } else {
        d.v += 620 * dt; d.y += d.v * dt;
        if (d.y > mark.base - 4) {
          const g = Math.sqrt(-2 * Math.log(field.random() + 1e-9)) * Math.cos(6.2832 * field.random());
          d.x = mark.xAt(mark.mu + mark.sigma * g); d.y = -12; d.v = 90 + field.random() * 80; d.wait = field.random() * 1.3;
          if (d.x < mark.box.x + 4 || d.x > mark.box.x + mark.box.w - 4 || quiet.some(q => d.x > q.left - 8 && d.x < q.right + 8)) d.x = -100;
        }
      }
      const o = i * STRIDE;
      data[o] = d.x; data[o + 1] = d.y; data[o + 2] = d.x < 0 || d.wait > 0 ? 0 : size; data[o + 3] = d.x < mark.box.x + mark.cols[6].x ? 0 : 1;
    });
    field.upload(this.buf, data);
  }
}
