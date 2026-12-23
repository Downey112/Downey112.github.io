// The whole sample as one person: 12,802 dots on a hexagonal grid, larger where the photograph is lighter.
import { N, Shape } from './field.js';

// f: { w, h, tone } where tone is 0 outside the figure and 1 to 255 inside it, dark to light.
// flip: larger dots where the photograph is darker, for dark ink on a light ground.
export function portrait(field, f, { x, y, w, h }, flip = false) {
  const sh = new Shape(field), at = (px, py) => f.tone[Math.min(f.h - 1, Math.floor(py / h * f.h)) * f.w + Math.min(f.w - 1, Math.floor(px / w * f.w))];
  let p = Math.sqrt(w * h * .58 / N * 1.1547), pts;
  for (let k = 0; k < 7; k++) {                                    // adjust the grid until the whole sample fits
    pts = [];
    for (let j = 0, py = p / 2; py < h; py += p * .8660254, j++) for (let px = (j & 1 ? 1 : .5) * p; px < w; px += p) { const t = at(px, py); if (t) pts.push(px, py, t); }
    const n = pts.length / 3; if (n <= N && n > N * .985) break;
    p *= Math.sqrt(n / N) * (n > N ? 1.003 : .999);
  }
  for (let i = 0; i < pts.length; i += 3) { const t = pts[i + 2] / 255; sh.add(x + pts[i], y + pts[i + 1], p * (.2 + 1.02 * Math.pow(flip ? 1 - t : t, .78)), 0, i / 3); }
  return sh.finish((u, v, r) => (1 - v) * .5 + r * .5);
}
