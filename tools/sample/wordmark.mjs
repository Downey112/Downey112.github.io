// Prints the resting wordmark as triangles per letter, for the still SVG that shows without JavaScript or WebGL.
// Usage: node tools/sample/wordmark.mjs <width> <height>
import { GLYPHS, NAME, columns } from '../../assets/sample/glyphs.js';

const [W, H] = process.argv.slice(2).map(Number), SPAN = 2.05, MU = .5, SIGMA = 1;
const { cols, stem, bar } = columns(W), low = Math.max(bar * 1.25, H * .105);
console.log(JSON.stringify(cols.map((c, i) => {
  const z = ((c.x + c.w / 2) / W * 2 - 1) * SPAN, h = low + (H - low) * Math.exp(-.5 * ((z - MU) / SIGMA) ** 2), o = [];
  GLYPHS[NAME[i]].draw(o, c.w, h, stem, Math.min(bar, h * .3));
  return o.map((v, k) => +(k % 2 ? H - v : c.x + v).toFixed(2));
})));
