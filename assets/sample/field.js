// The drawing layer: one transparent WebGL2 canvas that sits between the section colours and the text.
// It draws two things, the solid wordmark and N dots. A dot never has state of its own: its place is a pure
// function of the shape it is leaving, the shape it is heading for, and how far the reader has scrolled.

export const N = 12802;              // one dot per rail line per day of service: the largest data set on the page
export const STRIDE = 5;             // x, y, diameter, ink, delay
const MAX_INKS = 6, NOWHERE = new Float32Array([1e5, 1e5, -1e5, -1e5, 1e5, 1e5, -1e5, -1e5]);

const DOT_VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 aA;
layout(location=1) in vec4 aB;
layout(location=2) in float aWait;
layout(location=3) in vec4 aR;
layout(location=4) in float aFall;
uniform vec2 uRes, uOffA, uOffB;
uniform float uDpr, uT, uTime, uWait, uSwirl, uFall, uSize, uSame;
uniform vec4 uInkA[${MAX_INKS}], uInkB[${MAX_INKS}], uPtr, uText[2]; uniform vec2 uUnder, uPick;
flat out vec4 vA, vB;
flat out vec2 vS;
void main() {
  float t = clamp(uT * (1. + uWait) - aWait * uWait, 0., 1.);
  float e = t * t * t * (t * (t * 6. - 15.) + 10.);
  vec2 a = aA.xy + uOffA, b = aB.xy + uOffB, d = b - a;
  float len = length(d) + .001, mid = sin(3.14159265 * t);
  vec2 p = mix(a, b, e); float grow = 1.;
  p += vec2(-d.y, d.x) / len * mid * (aR.y - .5) * min(len * .3, 150.);
  p += mid * uSwirl * vec2(sin(p.y * .013 + aR.z * 2. + uTime * 1.1), cos(p.x * .011 + aR.w * 2. + uTime * .9));
  if (uFall >= 0.) {                                             // the opening: dots drop in and pile up
    float q = clamp((uFall - aFall * 1.05) / .7, 0., 1.);
    bool under = p.x < uUnder.x && p.y > uUnder.y;                // these start below the text instead of crossing it
    float from = under ? uUnder.y : -40. - aR.x * 160.;
    p.y -= (1. - q * q) * (p.y - from);
    if (under) grow = smoothstep(0., .25, q);
  }
  vec2 q = p - uPtr.xy;                                          // the closing portrait parts around the pointer
  p += q / (length(q) + 1.) * uPtr.w * exp(-dot(q, q) / (2. * uPtr.z * uPtr.z + .001));
  float s = mix(aA.z, aB.z, e) * uSize * uDpr * grow, hush = 0.;
  for (int i = 0; i < 2; i++) {                                  // in flight behind a block of text, dots shrink to dust
    vec2 h = max(uText[i].xy - p, p - uText[i].zw);
    hush = max(hush, 1. - smoothstep(-6., 34., max(h.x, h.y)));
  }
  s *= 1. - .76 * hush * smoothstep(0., .3, mid);
  gl_Position = vec4(p.x / uRes.x * 2. - 1., 1. - p.y / uRes.y * 2., 0., 1.);
  if (s < .05) gl_Position = vec4(2., 2., 0., 1.);
  gl_PointSize = s + 2.;
  vS = vec2(s * .5 + 1., s * .5);
  // vA is used above the colour change, vB below it; uPick says whose ink index applies on each side.
  int ka = int(aA.w + .5), kb = int(aB.w + .5);
  vA = uSame > .5 ? mix(uInkA[ka], uInkA[kb], e) : uInkA[uPick.x > .5 ? kb : ka];
  vB = uSame > .5 ? mix(uInkB[ka], uInkB[kb], e) : uInkB[uPick.y > .5 ? kb : ka];
}`;

const DOT_FS = `#version 300 es
precision highp float;
uniform float uEdge, uAlpha;
flat in vec4 vA, vB;
flat in vec2 vS;
out vec4 o;
void main() {
  float d = length(gl_PointCoord * 2. - 1.) * vS.x;
  vec4 ink = gl_FragCoord.y > uEdge ? vA : vB;
  float c = clamp(vS.y - d + .5, 0., 1.) * min(vS.y * 2., 1.);
  float ring = clamp(ink.a - 1., 0., 1.);                        // an ink with alpha 2 draws an outline
  c *= mix(1., clamp(d - vS.y * .48 + .5, 0., 1.), ring);
  c *= min(ink.a, 1.) * uAlpha;
  if (c < .004) discard;
  o = vec4(ink.rgb, 1.) * c;
}`;

const INK_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aP;
uniform vec2 uRes; uniform float uDy;
out vec2 vP; flat out float vI;
void main() {
  vP = aP.xy; vI = aP.z;
  gl_Position = vec4(aP.x / uRes.x * 2. - 1., 1. - (aP.y + uDy) / uRes.y * 2., 0., 1.);
}`;

// The letters open up into a halftone on the same grid the dots will use, so the hand-over is invisible.
const INK_FS = `#version 300 es
precision highp float;
uniform float uDpr, uHole, uGrid, uAlpha;
uniform vec4 uInk[2]; uniform vec2 uOrg;
in vec2 vP; flat in float vI;
out vec4 o;
float hex(vec2 p) {
  float rh = uGrid * .8660254, j = floor(p.y / rh), best = 1e9;
  for (float k = 0.; k < 2.; k++) {
    float row = j + k, off = mod(row, 2.) * uGrid * .5, i = floor((p.x - off) / uGrid + .5);
    best = min(best, distance(p, vec2(i * uGrid + off, row * rh)));
  }
  return best;
}
void main() {
  float c = uAlpha;
  if (uHole < uGrid * .6) c *= clamp((uHole - hex(vP - uOrg)) * uDpr + .5, 0., 1.);
  o = vec4(uInk[int(vI + .5)].rgb, 1.) * c;
}`;

function program(gl, vs, fs) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
    const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
    u[name] = gl.getUniformLocation(p, name);
  }
  return { p, u };
}

// '#rrggbb' plus opacity, or an outline, as four floats
export const ink = (hex, alpha = 1) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).concat(alpha);
export const outline = hex => ink(hex, 2);

// Four random numbers per dot, from a fixed seed so every visit looks the same.
export function dice() {
  let seed = 1234567; const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647, rnd = new Float32Array(N * 4);
  for (let i = 0; i < rnd.length; i++) rnd[i] = random();
  return { random, rnd };
}

// Without WebGL2: one shape on an ordinary canvas, drawn once per change.
export function sketch(canvas, w, h, shape, inks) {
  const k = Math.min(devicePixelRatio || 1, 2), g = canvas.getContext('2d'), d = shape.data;
  canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); g.scale(k, k);
  for (let c = 0; c < MAX_INKS; c++) {
    const [r, gr, b, a] = inks.subarray(c * 4, c * 4 + 4), css = `rgb(${r * 255} ${gr * 255} ${b * 255} / ${Math.min(a, 1)})`;
    g.beginPath(); g.fillStyle = g.strokeStyle = css;
    for (let o = 0; o < d.length; o += STRIDE) {
      if (d[o + 3] !== c || d[o + 2] <= 0) continue;
      const size = d[o + 2] / 2 * (a > 1 ? .74 : 1); if (a > 1) g.lineWidth = d[o + 2] * .26;
      g.moveTo(d[o] + size, d[o + 1]); g.arc(d[o], d[o + 1], size, 0, 7);
    }
    if (a > 1) g.stroke(); else g.fill();
  }
}

// The same for the wordmark: triangles (x, y, ink), turned to face one way so that they join without gaps.
export function cutout(canvas, w, h, tris, count, inks) {
  const k = Math.min(devicePixelRatio || 1, 2), g = canvas.getContext('2d');
  canvas.width = Math.round(w * k); canvas.height = Math.round(h * k); g.scale(k, k);
  for (let c = 0; c < 2; c++) {
    const [r, gr, b] = inks.subarray(c * 4, c * 4 + 3); g.fillStyle = `rgb(${r * 255} ${gr * 255} ${b * 255})`; g.beginPath();
    for (let i = 0; i < count * 3; i += 9) {
      if (tris[i + 2] !== c) continue;
      const [ax, ay, , bx, by, , cx, cy] = tris.subarray(i, i + 9), flip = (bx - ax) * (cy - ay) < (cx - ax) * (by - ay);
      g.moveTo(ax, ay); g.lineTo(flip ? cx : bx, flip ? cy : by); g.lineTo(flip ? bx : cx, flip ? by : cy); g.closePath();
    }
    g.fill();
  }
}

export class Field {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, depth: false, stencil: false, premultipliedAlpha: true });
    if (!gl) throw new Error('WebGL2 is not available');
    this.canvas = canvas; this.gl = gl;
    this.w = this.h = 1; this.dpr = 1;
    this.dots = program(gl, DOT_VS, DOT_FS);
    this.letters = program(gl, INK_VS, INK_FS);
    Object.assign(this, dice()); this.rndBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.rndBuf); gl.bufferData(gl.ARRAY_BUFFER, this.rnd, gl.STATIC_DRAW);
    this.vao = gl.createVertexArray();
    this.inkVao = gl.createVertexArray(); this.inkBuf = gl.createBuffer(); this.inkCount = 0;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  resize(w, h, dpr) {
    const W = Math.round(w * dpr), H = Math.round(h * dpr);
    this.w = w; this.h = h; this.dpr = dpr;
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; this.dropSmooth(); }
  }

  buffer(data, usage) {
    const gl = this.gl, b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, usage || gl.DYNAMIC_DRAW);
    return b;
  }
  upload(buf, data) { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data); }

  clear() { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }

  // Letters need smooth edges, dots do not, so only the wordmark pays for multisampling.
  beginSmooth() {
    const gl = this.gl, W = this.canvas.width, H = this.canvas.height;
    if (!this.ms) {
      const rb = gl.createRenderbuffer(), fb = gl.createFramebuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), gl.RGBA8, W, H);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
      this.ms = { rb, fb };
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.ms.fb);
    gl.viewport(0, 0, W, H); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  }
  endSmooth() {
    const gl = this.gl, W = this.canvas.width, H = this.canvas.height;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.ms.fb); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  dropSmooth() {
    if (!this.ms) return;
    this.gl.deleteRenderbuffer(this.ms.rb); this.gl.deleteFramebuffer(this.ms.fb); this.ms = null;
  }

  // tris: Float32Array of x, y, ink index
  drawLetters(tris, count, { inks, dy = 0, hole = 1e3, grid = 4, org = [0, 0], alpha = 1 }) {
    const gl = this.gl, { p, u } = this.letters;
    gl.useProgram(p); gl.bindVertexArray(this.inkVao); gl.bindBuffer(gl.ARRAY_BUFFER, this.inkBuf);
    if (tris.length > this.inkCount) { gl.bufferData(gl.ARRAY_BUFFER, tris, gl.DYNAMIC_DRAW); this.inkCount = tris.length; } else gl.bufferSubData(gl.ARRAY_BUFFER, 0, tris, 0, count * 3);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.uniform2f(u.uRes, this.w, this.h); gl.uniform1f(u.uDy, dy); gl.uniform1f(u.uDpr, this.dpr);
    gl.uniform1f(u.uHole, hole); gl.uniform1f(u.uGrid, grid); gl.uniform1f(u.uAlpha, alpha);
    gl.uniform2f(u.uOrg, org[0], org[1]); gl.uniform4fv(u.uInk, new Float32Array(inks.slice(0, 2).flat()));
    gl.drawArrays(gl.TRIANGLES, 0, count);
  }

  // a, b: shape buffers. inksA colour the dots above `edge` (y in CSS px, where one section's ground gives way to
  // the next), inksB those below. same: both shapes belong to one section, so ink indexes can be blended.
  drawDots({ a, b, t = 0, offA = 0, offB = 0, inksA, inksB, same = false, edge = 1e4, time = 0, wait = .9, swirl = 10, fall = -1, size = 1, alpha = 1, ptr = null, count = N, under = [-1, 0], pick = [0, 1], text = NOWHERE }) {
    const gl = this.gl, { p, u } = this.dots, F = 4 * STRIDE;
    gl.useProgram(p); gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, a);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, F, 0);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 1, gl.FLOAT, false, F, 16);
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, F, 0);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 1, gl.FLOAT, false, F, 16);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.rndBuf);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);
    gl.uniform2f(u.uRes, this.w, this.h); gl.uniform1f(u.uDpr, this.dpr);
    gl.uniform2f(u.uOffA, 0, offA); gl.uniform2f(u.uOffB, 0, offB);
    gl.uniform1f(u.uT, t); gl.uniform1f(u.uTime, time); gl.uniform1f(u.uWait, wait); gl.uniform1f(u.uSwirl, swirl);
    gl.uniform1f(u.uFall, fall); gl.uniform1f(u.uSize, size); gl.uniform1f(u.uAlpha, alpha);
    gl.uniform2f(u.uUnder, under[0], under[1]); gl.uniform2f(u.uPick, pick[0], pick[1]); gl.uniform4fv(u.uText, text); gl.uniform4f(u.uPtr, ...(ptr || [-9999, -9999, 1, 0]));
    gl.uniform4fv(u.uInkA, inksA); gl.uniform4fv(u.uInkB, inksB);
    gl.uniform1f(u.uSame, same ? 1 : 0); gl.uniform1f(u.uEdge, (this.h - edge) * this.dpr);
    gl.drawArrays(gl.POINTS, 0, count);
  }
}

// Six inks per section. Unused slots repeat the first ink, so a dot in transit is never invisible.
export const inkSet = list => new Float32Array(Array.from({ length: MAX_INKS }, (_, i) => list[i] || list[0]).flat());

// Collects dots for one shape, then puts them in an order that makes every move between two shapes tidy.
export class Shape {
  constructor(field) {
    this.field = field; this.n = 0;
    this.x = new Float32Array(N); this.y = new Float32Array(N); this.s = new Float32Array(N); this.k = new Uint8Array(N); this.id = new Int32Array(N);
  }
  add(x, y, size, inkIndex = 0, id = this.n) {
    if (this.n >= N) return;
    const i = this.n++;
    this.x[i] = x; this.y[i] = y; this.s[i] = size; this.k[i] = inkIndex; this.id[i] = id;
  }
  // Both shapes are sorted into vertical slices and then by height, so dot i keeps its relative place: the
  // Knothe-Rosenblatt transport map between the two samples. Spare dots shrink into a neighbour.
  finish(delay = (x, y, r) => x * .55 + r * .45) {
    const { x, y, s, k, id, field } = this, used = Math.max(this.n, 1);
    for (let i = this.n; i < N; i++) { const j = Math.floor(field.random() * used); x[i] = x[j]; y[i] = y[j]; k[i] = k[j]; s[i] = 0; id[i] = -1; }
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < N; i++) { if (x[i] < x0) x0 = x[i]; if (x[i] > x1) x1 = x[i]; if (y[i] < y0) y0 = y[i]; if (y[i] > y1) y1 = y[i]; }
    // Position and index share one number (position high, index in the low 14 bits), so the browser's native
    // numeric sort does the work: about 2 ms here, against 20 ms with a comparison function.
    const keys = new Float64Array(N), order = new Uint16Array(N), slice = Math.ceil(Math.sqrt(N)), kx = 65535 / (x1 - x0 || 1), ky = 65535 / (y1 - y0 || 1);
    for (let i = 0; i < N; i++) keys[i] = Math.round((x[i] - x0) * kx) * 16384 + i;
    keys.sort();
    for (let i = 0; i < N; i++) { const j = keys[i] % 16384; order[i] = j; }
    for (let i = 0; i < N; i++) { const j = order[i]; keys[i] = (Math.floor(i / slice) * 65536 + Math.round((y[j] - y0) * ky)) * 16384 + j; }
    keys.sort();
    const data = new Float32Array(N * STRIDE), ids = new Int32Array(N);
    for (let i = 0; i < N; i++) {
      const j = keys[i] % 16384, o = i * STRIDE;
      data[o] = x[j]; data[o + 1] = y[j]; data[o + 2] = s[j]; data[o + 3] = k[j];
      data[o + 4] = delay((x[j] - x0) / (x1 - x0 || 1), (y[j] - y0) / (y1 - y0 || 1), field.rnd[i * 4]);
      ids[i] = id[j];
    }
    this.data = data; this.ids = ids; this.x = this.y = this.s = this.k = this.id = null;
    return this;
  }
}
