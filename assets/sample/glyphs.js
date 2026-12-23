// The elastic alphabet behind the LUQMAN HAKIM wordmark.
//
// Each letter is drawn from triangles at any height, while its stem and bar keep their thickness, so the
// eleven letters can act as the eleven bars of a normal curve. Coordinates: x right, y up, origin at the
// letter's bottom-left corner. w = letter width, h = letter height, s = stem, b = bar.

const ARC = 12;                 // segments per quarter turn
const HALF = Math.PI / 2;

// Every triangle is wound the same way round, so the SVG copy (nonzero fill) never cancels itself out.
function tri(out, ax, ay, bx, by, cx, cy) {
  if ((bx - ax) * (cy - ay) - (cx - ax) * (by - ay) < 0) out.push(ax, ay, cx, cy, bx, by);
  else out.push(ax, ay, bx, by, cx, cy);
}
function quad(out, ax, ay, bx, by, cx, cy, dx, dy) {
  tri(out, ax, ay, bx, by, cx, cy);
  tri(out, ax, ay, cx, cy, dx, dy);
}
function rect(out, x0, y0, x1, y1) {
  if (x1 > x0 && y1 > y0) quad(out, x0, y0, x1, y0, x1, y1, x0, y1);
}
// A quarter (or any arc) of an elliptical ring: outer radii ox/oy, inner radii ix/iy.
function ring(out, cx, cy, ox, oy, ix, iy, a0, a1) {
  for (let i = 0; i < ARC; i++) {
    const a = a0 + (a1 - a0) * i / ARC, b = a0 + (a1 - a0) * (i + 1) / ARC;
    const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    quad(out, cx + ca * ix, cy + sa * iy, cx + ca * ox, cy + sa * oy,
      cx + cb * ox, cy + sb * oy, cx + cb * ix, cy + sb * iy);
  }
}

export const GLYPHS = {
  L: { w: .86, draw(o, w, h, s, b) { rect(o, 0, 0, s, h); rect(o, s, 0, w, Math.min(b, h)); } },
  I: { w: .34, draw(o, w, h) { rect(o, 0, 0, w, h); } },
  H: { w: 1, draw(o, w, h, s, b) {
    rect(o, 0, 0, s, h); rect(o, w - s, 0, w, h);
    const m = h * .5; rect(o, s, m - b * .5, w - s, m + b * .5);
  } },
  U: { w: 1, draw(o, w, h, s, b) {
    const r = w * .5, ry = Math.min(r, h), iy = Math.max(ry - b, 0);
    rect(o, 0, ry, s, h); rect(o, w - s, ry, w, h);
    ring(o, r, ry, r, ry, r - s, iy, Math.PI, 2 * Math.PI - HALF);
    ring(o, r, ry, r, ry, r - s, iy, 2 * Math.PI - HALF, 2 * Math.PI);
  } },
  A: { w: 1, draw(o, w, h, s, b) {
    const r = w * .5, ry = Math.min(r, h * .72), iy = Math.max(ry - b, 0);
    rect(o, 0, 0, s, h - ry); rect(o, w - s, 0, w, h - ry);
    ring(o, r, h - ry, r, ry, r - s, iy, HALF, Math.PI);
    ring(o, r, h - ry, r, ry, r - s, iy, 0, HALF);
    const m = Math.max(h * .3, b * .55); rect(o, s, m - b * .42, w - s, m + b * .42);
  } },
  Q: { w: 1.04, draw(o, w, h, s, b) {
    const r = w * .5, ry = Math.min(r, h * .5), iy = Math.max(ry - b, 0);
    rect(o, 0, ry, s, h - ry); rect(o, w - s, ry, w, h - ry);
    for (let q = 0; q < 4; q++) ring(o, r, q < 2 ? h - ry : ry, r, ry, r - s, iy, q * HALF, (q + 1) * HALF);
    const t = Math.min(ry * 1.02, w * .5), k = s * .6;                        // the tail
    quad(o, w * .5, t, w * .5 + k, t + k * .4, w + s * .12, 0, w - s * .92, 0);
  } },
  N: { w: 1.04, draw(o, w, h, s) {
    rect(o, 0, 0, s, h); rect(o, w - s, 0, w, h);
    const d = Math.min(s * 1.18, w * .45), k = Math.min(h, d * h / w * 1.02);
    quad(o, 0, h, 0, h - k, w, 0, w, k);
  } },
  M: { w: 1.26, draw(o, w, h, s) {
    const t = s * .92, c = w * .5, dep = Math.min(h * .96, w * .98), k = Math.min(dep * .62, s * 1.75), y = h - dep;
    rect(o, 0, 0, t, h); rect(o, w - t, 0, w, h);
    quad(o, 0, h, 0, h - k, c, y, c, Math.min(y + k, h));
    quad(o, w, h, c, Math.min(y + k, h), c, y, w, h - k);
  } },
  K: { w: 1.06, draw(o, w, h, s) {
    rect(o, 0, 0, s, h);
    const run = w - s, m = h * .45, up = h - m;                               // the arm's underside leaves the stem at m
    const k = up / run, d = Math.min(s * Math.hypot(1, 1 / k) * .98, run * .8); // horizontal thickness of the arm
    quad(o, s, m, w, h, w - d, h, s, h - k * (run - d));
    const x0 = s + run * .1, y0 = m + k * (x0 - s);                           // the leg leaves the arm's underside
    const kl = y0 / (run * .5), e = Math.min(s * Math.hypot(1, 1 / kl) * 1.02, run * .86);
    const bx = w + s * .04, slope = y0 / Math.max(bx - e - x0, run * .06);    // left edge of the leg, going down
    const x1 = (slope * bx + k * s - m) / (k + slope), y1 = m + k * (x1 - s); // right edge meets the arm here
    quad(o, bx - e, 0, bx, 0, x1, y1, x0, y0);
    tri(o, s, m, x0, y0, s, Math.max(m - s * .2, 0));
  } },
};

// Digits for the project count, built from the same stems, bars and arcs.
function bowl(o, w, y0, y1, s, b, open) {                       // a full oval between y0 and y1; `open` leaves out its left wall
  const r = w * .5, ry = Math.min(r, (y1 - y0) * .5), iy = Math.max(ry - b, 0);
  for (let q = 0; q < 4; q++) ring(o, r, q < 2 ? y1 - ry : y0 + ry, r, ry, r - s, iy, q * HALF, (q + 1) * HALF);
  rect(o, w - s, y0 + ry, w, y1 - ry); if (!open) rect(o, 0, y0 + ry, s, y1 - ry);
}
Object.assign(GLYPHS, {
  0: { w: 1, draw(o, w, h, s, b) { bowl(o, w, 0, h, s, b); } },
  1: { w: .66, draw(o, w, h, s, b) {
    rect(o, w - s, 0, w, h); const d = w - s, k = Math.min(d * .95, h * .3);
    quad(o, 0, h - k, 0, h - k - b * 1.15, d + 1, h - b * 1.05, d + 1, h);
  } },
  2: { w: 1, draw(o, w, h, s, b) {
    const r = w * .5, ry = Math.min(r, h * .27), iy = Math.max(ry - b, 0), m = h * .52, leg = Math.min(h * .07, b);
    for (let q = 0; q < 2; q++) ring(o, r, h - ry, r, ry, r - s, iy, q * HALF, (q + 1) * HALF);
    rect(o, 0, h - ry - leg, s, h - ry); rect(o, w - s, m, w, h - ry);
    quad(o, 0, b, s * 1.12, b, w, m, w - s, m); rect(o, 0, 0, w, b);
  } },
  3: { w: 1, draw(o, w, h, s, b) {
    // two round bowls that share the middle bar, open on the left
    const top = (h + b) * .5, low = h - top, r = w * .5, ry = Math.min(r, top * .5), iy = Math.max(ry - b, 0), leg = Math.min(h * .07, b);
    const arc = (cy, q) => ring(o, r, cy, r, ry, r - s, iy, q * HALF, (q + 1) * HALF);
    arc(h - ry, 0); arc(h - ry, 1); arc(low + ry, 3); arc(top - ry, 0); arc(ry, 2); arc(ry, 3);
    rect(o, w - s, low + ry, w, h - ry); rect(o, w - s, ry, w, top - ry);
    rect(o, 0, h - ry - leg, s, h - ry); rect(o, 0, ry, s, ry + leg);
    rect(o, w * .32, low, r + 1, top);
  } },
  4: { w: 1.06, draw(o, w, h, s, b) {
    const m = h * .32, x = w - s * 1.3; rect(o, x, 0, x + s, h);
    rect(o, 0, m - b * .5, w, m + b * .5); rect(o, 0, m + b * .5, s, h);
  } },
  5: { w: 1, draw(o, w, h, s, b) {
    const t = h * .62, r = w * .5, ry = Math.min(r, t * .5), iy = Math.max(ry - b, 0), leg = Math.min(h * .07, b);
    const arc = (cy, q) => ring(o, r, cy, r, ry, r - s, iy, q * HALF, (q + 1) * HALF);
    rect(o, 0, h - b, w * .95, h); rect(o, 0, t - b, s, h - b + 1); rect(o, 0, t - b, r + 1, t);
    arc(t - ry, 0); arc(ry, 2); arc(ry, 3); rect(o, w - s, ry, w, t - ry); rect(o, 0, ry, s, ry + leg);
  } },
  6: { w: 1, draw(o, w, h, s, b) {
    const m = h * .54, r = w * .5, ry = Math.min(r, m * .5), iy = Math.max(ry - b, 0);
    bowl(o, w, 0, m, s, b, true); rect(o, 0, ry, s, h - ry);
    for (let q = 0; q < 2; q++) ring(o, r, h - ry, r, ry, r - s, iy, q * HALF, (q + 1) * HALF);
    rect(o, w - s, h - ry - Math.min(h * .07, b), w, h - ry);
  } },
  7: { w: 1, draw(o, w, h, s, b) {
    rect(o, 0, h - b, w, h); const d = s * 1.12, x = w * .22;
    quad(o, w - d, h - b, w, h - b, x + d, 0, x, 0);
  } },
  8: { w: 1, draw(o, w, h, s, b) { const top = (h + b) * .5; bowl(o, w, h - top, h, s, b); bowl(o, w, 0, top, s, b); } },
  9: { w: 1, draw(o, w, h, s, b) {                                // a 6 turned upside down
    const n = o.length; GLYPHS[6].draw(o, w, h, s, b);
    for (let i = n; i < o.length; i += 2) { o[i] = w - o[i]; o[i + 1] = h - o[i + 1]; }
  } },
});

export const NAME = [...'LUQMANHAKIM'];

// Columns for a line `width` px wide: letter widths keep their proportions, gaps are equal, and a slightly
// wider gap separates LUQMAN from HAKIM.
export function columns(width, gap = .085, word = .1) {
  const ws = NAME.map(c => GLYPHS[c].w);
  const u = width / (ws.reduce((a, b) => a + b, 0) + gap * (NAME.length - 1) + word);
  let x = 0;
  const cols = ws.map((w, i) => {
    if (i === 6) x += word * u;
    const c = { x, w: w * u, ch: NAME[i] };
    x += (w + gap) * u;
    return c;
  });
  return { cols, u, stem: u * .315, bar: u * .275 };
}
