// The conductor. Reads the scroll position once per frame, decides which two shapes the dots are between, and
// draws. Native scrolling is never touched, layout is measured only on resize, and the loop sleeps when still.
import { Field, N, STRIDE, dice, sketch, cutout } from './field.js';
import { Wordmark, Rain, REST } from './wordmark.js';
import { load, scenes } from './scenes.js';
import { root, $, $$, clamp, smooth, still, headings, motionSwitch, header } from './ui.js';

const sections = $$('.ch').map((el, i) => ({ el, i, key: el.dataset.scene, ground: el.dataset.ground, stage: $('.stage', el), name: el.dataset.name }));
const byKey = Object.fromEntries(sections.map(s => [s.key, s]));
const small = matchMedia('(max-width: 1000px), (max-height: 599px)');      // same condition as the layout in home.css
const stacked = matchMedia('(max-width: 1000px) and (min-height: 600px), (max-width: 620px)');  // the hero's text stands above the name
let W = 0, VH = 0, view = 0;

// ---------------------------------------------------------------------------------- page furniture, no WebGL
const head = header(sections), { bar, under, light } = head, dock = $('.dock'), tip = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'tip' }));
headings();

const links = sections.map(s => {
  const a = Object.assign(document.createElement('a'), { href: s.i ? '#' + s.el.id : '#top', ariaLabel: s.name });
  a.append(document.createElement('i'), Object.assign(document.createElement('span'), { textContent: s.name }));
  dock.append(a); return a;
});
dock.hidden = small.matches;

// On small screens a chart fills the screen by itself, so its controls move into it.
const moves = [['.ask', 'budget'], ['.answer', 'budget'], ['[data-tamper]', 'bursa'], ['.verdict', 'bursa'], ['.events', 'rail']].map(([q, k]) => {
  const el = $(q, byKey[k].el), home = document.createComment(q), plot = $('.plot', byKey[k].el); el.before(home); return { el, home, plot };
});
function arrange() {
  if (arrange.small === small.matches) return; arrange.small = small.matches; const had = document.activeElement;
  moves.forEach(m => { if (small.matches) m.plot.insertBefore(m.el, $('.key', m.plot)); else m.home.after(m.el); });
  dock.hidden = small.matches; if (had && had !== document.activeElement) had.focus({ preventScroll: true });
}
arrange();

const button = motionSwitch(apply => {                            // the page changes length, so stay in the same section
  const here = sections.findLast(s => s.top <= scrollY + VH * .4) || sections[0], gap = here.flows ? scrollY - here.top : 0;
  apply(); layout(); scrollTo({ top: here.top + gap, behavior: 'instant' }); wake();
});

function furniture(y) {
  head.paint(y, s => y <= s.top + 14 || (!s.flows && s.pin1 > s.pin0 + 1 && y >= s.pin0 - 1 && y <= s.pin1 + 1));
  if (dock.hidden) return;
  links.forEach((l, i) => { const g = light(under(y + view / 2 + (i + .5 - links.length / 2) * 24).ground); if (l.light !== g) l.classList.toggle('light', l.light = g); });
  const mid = sections.findLast(s => s.top <= y + VH / 2) || sections[0], pos = mid.i + clamp((y + VH / 2 - mid.top) / mid.h) - .5;
  if (Math.abs(pos - furniture.pos) < .03) return;               // a bar changes by less than a pixel in between
  furniture.pos = pos;
  links.forEach((a, i) => {
    const w = Math.round((.2 + .8 * Math.exp(-.5 * ((i - pos) / 1.15) ** 2)) * 26) / 26; if (a.w !== w) { a.w = w; a.firstChild.style.transform = `scaleX(${w})`; }
    if ((i === mid.i) !== !!a.here) { a.here = i === mid.i; if (a.here) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); }
  });
}
furniture.pos = -1;

// ---------------------------------------------------------------------------------- the field of dots
let field = null, plain = null, data = null, scene = null, Tags = null, keys = [], shapes = {}, mark = null, rain = null;
let cur = 0, melt = 0, leap = null, tweens = [], raf = 0, last = 0, intro = null, sampled = 3, rest = null, dpr = 1, clock = 0;
const canvas = $('#field'), hero = byKey.hero, pointer = { x: 0, y: 0, on: false, type: '', force: 0, played: 0 };
const app = { get field() { return field || plain; }, get data() { return data; }, retune, reshape, measure: () => { measure(); wake(); } };

// Each section's block of text, so dots in flight can stay out of its way.
const textAt = new Float32Array(8);
function words(s, y, at) { const r = s.text, d = s.loose ? s.top - y : offset(s, y); textAt.set([r[0], r[1] + d, r[2], r[3] + d], at); }
// Where a section's drawing currently sits on screen. Its host element scrolls in, may stay pinned from pin0 to pin1,
// then scrolls out. The host is the whole stage on a wide screen and only the chart on a small one.
const offset = (s, y) => (y < s.pin0 ? s.pin0 - y : y > s.pin1 ? s.pin1 - y : 0);

function measure() {
  const y = scrollY, sticky = e => e && getComputedStyle(e).position === 'sticky'; W = root.clientWidth; view = innerHeight; bar.h = bar.offsetHeight;
  sections.forEach(s => {
    const plot = $('.plot', s.el), stuck = sticky(s.stage) ? s.stage : sticky(plot) ? plot : null;
    s.stuck = !!stuck; s.host = stuck || s.stage || $('.inner', s.el);
  });
  root.classList.add('flat');                                    // natural places, without what the browser has pinned right now
  VH = hero.stage.offsetHeight;
  sections.forEach(s => {
    const r = s.el.getBoundingClientRect(), h = s.host.getBoundingClientRect(); s.top = r.top + y; s.h = r.height;
    s.pin0 = h.top + y; s.pin1 = s.stuck ? Math.max(s.pin0, s.top + s.h - h.height) : s.pin0; s.flows = !s.stuck || s.key === 'index';
  });
  root.classList.remove('flat');
  keys = [];
  if (!scene) return;
  const add = (s, beat, a, b) => keys.push({ s, beat, a, b });
  sections.forEach((s, i) => {
    const pin = s.pin1 - s.pin0, next = sections[i + 1], a = s.pin0 - VH * .04;
    if (s.key === 'hero') add(s, 0, 0, pin * .5);
    else if (s.key === 'lit') { add(s, 0, a, s.pin0 + pin * .1); add(s, 1, s.pin0 + pin * .26, s.pin0 + pin * .4); add(s, 2, s.pin0 + pin * .74, s.pin1); }
    else if (s.key === 'record') add(s, 0, s.top - VH * .34, next.top - VH);
    else if (s.key === 'close') add(s, 0, a, Infinity);
    else if (s.key === 'index') add(s, 0, a, Math.max(s.pin1, next.top - VH));
    else add(s, 0, a, s.pin1);
  });
  keys.forEach((k, i) => { k.s.last = i; }); keys.forEach((k, i) => { if (!i || keys[i - 1].s !== k.s) k.s.first = i; });
}

function position(y) {
  for (let i = 0; i < keys.length; i++) {
    if (y <= keys[i].b) return i && y < keys[i].a ? i - 1 + (y - keys[i - 1].b) / (keys[i].a - keys[i - 1].b) : i;
  }
  return keys.length - 1;
}

const shapeOf = k => shapes[k.s.key][k.beat];
function build(key, beat, make) {
  const sh = make(); const old = shapes[key]?.[beat];
  if (field) { sh.buf = old ? old.buf : field.buffer(sh.data); if (old) field.upload(sh.buf, sh.data); }
  (shapes[key] ||= [])[beat] = sh;
}
// The wordmark's box, and the two blocks of text its letters must stay clear of.
function heroBox() {
  const st = hero.stage.getBoundingClientRect(), m = $('.mark', hero.el).getBoundingClientRect(), hint = $('.hint', hero.el), quiet = [];
  if (!stacked.matches) for (const [el, pad, inset] of [[$('.copy', hero.el), 26, st.height < 560 ? -8 : 40], [hint, 16, 6]]) {
    if (el.hidden || el.classList.contains('done')) continue;
    const kids = [...el.children].map(e => e.getBoundingClientRect()).filter(r => r.width), b = el.getBoundingClientRect();
    quiet.push({ left: Math.min(...kids.map(r => r.left)) - st.left + (el === hint ? inset : -99), right: Math.max(...kids.map(r => r.right)) - st.left - (el === hint ? -99 : inset), bottom: b.bottom - st.top + pad });
  }
  return [{ x: m.left - st.left, y: m.top - st.top, w: m.width, h: m.height }, quiet];
}
function layout() {
  measure(); layout.stacked = stacked.matches; layout.fit = fit();
  if (!scene || (!field && !plain)) return;                      // still downloading
  if (field) wordmark(); else stillWordmark();
  sections.forEach(s => {
    const sc = scene.S[s.key]; if (!sc.beats) return;
    const h = s.host, copy = $('.copy', s.el) || $('.list', s.el) || $('.jobs', s.el), t = [...copy.children].map(e => e.getBoundingClientRect()).filter(r => r.width);
    s.loose = !h.contains(copy) || s.flows; const from = (s.loose ? s.el : h).getBoundingClientRect();
    s.text = [Math.min(...t.map(r => r.left)) - from.left, Math.min(...t.map(r => r.top)) - from.top, Math.max(...t.map(r => r.right)) - from.left, Math.max(...t.map(r => r.bottom)) - from.top];
    sc.beats.forEach((make, b) => build(s.key, b, () => make(h)));
    if (sc.labels) sc.labels(h, s.tags ||= new Tags($(sc.layer || '.marks', s.el)));
    if (plain) draft(s.key);
  });
  tweens = []; cur = position(scrollY); melt = meltGoal(scrollY); leap = null;
}
// The fallback: the same shape, drawn once on a canvas of its own behind the section's text.
function paper(s) {
  if (!s.paper) { s.paper = Object.assign(document.createElement('canvas'), { className: 'paper' }); s.paper.setAttribute('aria-hidden', 'true'); }
  if (s.paper.parentNode !== s.host) s.host.prepend(s.paper);
  return [s.paper, s.host.offsetWidth, s.host.offsetHeight];
}
function draft(key) { sketch(...paper(byKey[key]), shapes[key][scene.S[key].stillBeat || 0], scene.S[key].inks); }
function stillWordmark() { mark ||= new Wordmark(); mark.place(...heroBox()); cutout(...paper(hero), mark.tris, mark.build(), scene.S.hero.inks); }
function wordmark() {
  // On a touch screen the canvas is as tall as the screen from the start (the rest hangs below the view), so a toolbar
  // that comes and goes never changes its size: some WebKit builds show nothing after a canvas is resized.
  canvas.style.height = ''; if (coarse()) canvas.style.height = `${Math.max(canvas.clientHeight, screen.height)}px`;
  field.resize(W, canvas.clientHeight, dpr);
  const [box, quiet] = heroBox();
  hero.text = quiet[0] ? [0, 0, quiet[0].right, quiet[0].bottom] : [0, 0, W, box.y - 4]; hero.loose = false;
  mark.place(box, quiet); mark.aim(REST.mu, REST.sigma); mark.settle(); hero.quiet = quiet; sampled = 3; mark.frozen = false;
  build('hero', 0, () => mark.sample(field));
}

// Eased change inside one scene: new places, sizes and inks for the dots that belong to it.
function retune(key, beat, fn, ms = 600, spread = .3) {
  const sh = shapes[key]?.[beat]; if (!sh) return;
  tweens = tweens.filter(t => t.sh !== sh);
  const from = sh.data.slice(), to = sh.data.slice();
  for (let i = 0; i < N; i++) {
    const id = sh.ids[i], o = i * STRIDE; if (id < 0) continue;
    const v = fn(id, [from[o], from[o + 1], from[o + 2], from[o + 3]]);
    to[o] = v[0]; to[o + 1] = v[1]; to[o + 2] = v[2]; to[o + 3] = v[3];
  }
  settle(key, sh, to) || tweens.push({ sh, from, to, ms, spread, t: 0 });
  wake();
}
// With motion off a change is shown at once.
function settle(key, sh, to) {
  if (!still()) return false;
  sh.data.set(to); if (field) field.upload(sh.buf, sh.data); else draft(key);
  return true;
}
// The same dots, a different shape: both are sorted alike, so dot i simply travels to place i.
function reshape(key, beat, ms = 800) {
  const sh = shapes[key]?.[beat]; if (!sh) return;
  const next = scene.S[key].beats[beat](byKey[key].host), from = sh.data.slice();
  sh.ids = next.ids; tweens = tweens.filter(t => t.sh !== sh);
  settle(key, sh, next.data) || tweens.push({ sh, from, to: next.data, ms, spread: .55, t: 0 });
  wake();
}
function runTweens(dt) {
  tweens = tweens.filter(w => {
    w.t += dt * 1000; const { from, to, spread } = w, d = w.sh.data, q = w.t / w.ms;
    for (let i = 0; i < N; i++) {
      const o = i * STRIDE, e = smooth(q * (1 + spread) - to[o + 4] * spread);
      d[o] = from[o] + (to[o] - from[o]) * e; d[o + 1] = from[o + 1] + (to[o + 1] - from[o + 1]) * e; d[o + 2] = from[o + 2] + (to[o + 2] - from[o + 2]) * e;
      d[o + 3] = e > .3 ? to[o + 3] : from[o + 3];
    }
    if (q >= 1) d.set(to);
    field.upload(w.sh.buf, d);
    return q < 1;
  });
}

// A jump of several sections: fly straight from wherever every dot is now to the new shape.
function takeOff(goal, y) {
  const i = clamp(Math.floor(cur), 0, keys.length - 2), t = cur - i, A = keys[i], B = keys[i + 1], a = shapeOf(A).data, b = shapeOf(B).data;
  const oa = offset(A.s, y), ob = offset(B.s, y), out = new Float32Array(N * STRIDE);
  for (let d = 0; d < N * STRIDE; d += STRIDE) {
    const e = smooth(clamp(t * 1.9 - b[d + 4] * .9));
    out[d] = a[d] + (b[d] - a[d]) * e; out[d + 1] = clamp(a[d + 1] + oa + (b[d + 1] + ob - a[d + 1] - oa) * e, -80, view + 80); out[d + 2] = a[d + 2] + (b[d + 2] - a[d + 2]) * e; out[d + 3] = 0; out[d + 4] = b[d + 4];
  }
  takeOff.buf ||= field.buffer(out); field.upload(takeOff.buf, out);
  leap = { t: 0, ms: 1050, to: clamp(Math.round(goal), 0, keys.length - 1) };
}

const meltGoal = y => still() ? 0 : clamp(y / Math.max(keys[0].b, 1));

function frame(now) {
  raf = 0;
  const dt = Math.min(.05, (now - last) / 1000 || .016), y = scrollY; last = now; clock += dt;
  furniture(y);
  if (!field || !keys.length) return;
  pace(now);
  let busy = false;
  if (tweens.length) { runTweens(dt); busy = true; }
  field.clear();
  if (still()) { drawStill(y); if (busy) wake(); return; }

  const goal = position(y), mg = meltGoal(y);
  if (Math.abs(goal - cur) > 1.35 && !leap && !intro) { resample(true); takeOff(goal, y); }
  if (leap) {
    leap.t += dt * 1000; busy = true;
    if (leap.t >= leap.ms) { cur = leap.to; leap = null; melt = mg; }
  } else { cur += (goal - cur) * (1 - Math.exp(-dt * 9)); if (Math.abs(goal - cur) < .0004) cur = goal; else busy = true; }
  melt += (mg - melt) * (1 - Math.exp(-dt * 10)); if (Math.abs(mg - melt) < .0005) melt = mg; else busy = true;

  const top = sections.findLast(s => s.top <= y) || sections[0], low = sections[top.i + 1], edge = low ? low.top - y : 1e4;
  const inks = { inksA: scene.S[top.key].inks, inksB: scene.S[(low || top).key].inks, edge };
  const base = { ...inks, time: clock, swirl: 12 };
  const flight = (A, B) => {                                     // whose ink index applies above and below the boundary, and the text to keep clear
    const side = s => (s !== B && Math.abs(s.i - A.i) <= Math.abs(s.i - B.i) ? 0 : 1);
    words(top, y, 0); words(low || top, y, 4);
    return { pick: [side(top), side(low || top)], text: textAt };
  };

  if (leap) {
    const K = keys[leap.to];
    field.drawDots({ ...base, ...flight(K.s, K.s), a: takeOff.buf, b: shapeOf(K).buf, t: smooth(leap.t / leap.ms), offB: offset(K.s, y), wait: .5 });
  } else if (intro) {
    intro.t += dt; busy = true; openingFrame(y, base, dt);
  } else {
    const i = clamp(Math.floor(cur), 0, keys.length - 2), A = keys[i], B = keys[i + 1], t = cur - i;
    if (i === 0 && t < .0005) busy = heroFrame(y, base, dt) || busy;
    else {
      if (sampled < 3) resample(true);
      const ptr = parting(y, B, t, dt); if (ptr) busy = busy || ptr.live;
      field.drawDots({ ...base, ...flight(A.s, B.s), a: shapeOf(A).buf, b: shapeOf(B).buf, t, offA: offset(A.s, y), offB: offset(B.s, y), same: A.s === B.s, ptr: ptr && ptr.v });
    }
  }
  sections.forEach(s => {                                        // labels wait until their dots are nearly in place
    const near = !leap && !intro && cur > s.first - .3 && cur < s.last + .45; if (s.near !== near) s.el.classList.toggle('near', s.near = near);
  });
  const beat = String(leap ? keys[leap.to].s === byKey.lit ? keys[leap.to].beat : 2 : clamp(Math.round(cur + .18) - 1, 0, 2)), lit = byKey.lit.el;
  if (lit.dataset.beat !== beat) lit.dataset.beat = beat;
  if (busy) wake();
}

// The first scroll freezes the letters and turns them into dots, one step per frame unless there is no time left.
function resample(now) {
  if (sampled === 0) { mark.frozen = true; sampled = 1; if (!now) return; }
  if (sampled === 1) { rest = mark.gather(field); sampled = 2; if (!now) return; }
  if (sampled === 2) { build('hero', 0, rest); sampled = 3; }
}
// The wordmark: alive at the top of the page, then a halftone, then loose dots.
function heroFrame(y, base, dt) {
  const dy = offset(hero, y), live = melt < .004;
  if (live) { sampled = 0; mark.frozen = false; }
  else resample(melt > .5);
  if (live) {
    if (pointer.on) mark.aim(clamp(mark.zAt(pointer.x), -1.75, 1.95), .62 + 1.05 * clamp((pointer.y - 90) / (VH - 160)));
    else { const w = clock * .55; mark.aim(REST.mu + .42 * Math.sin(w), REST.sigma + .13 * Math.sin(w * .7 + 1)); }
    mark.step(dt, pointer.on ? 9.5 : 4);
  }
  const count = mark.build(), g = mark.grid, inks = [[...base.inksA.subarray(0, 4)], [...base.inksA.subarray(4, 8)]];
  const hole = live ? 1e3 : g * (.62 - .2 * smooth(melt / .55)), alpha = 1 - smooth((melt - .62) / .22);
  if (alpha > 0) {
    field.beginSmooth();
    if (live && !stacked.matches) { rain.step(dt, mark, hero.quiet, Math.max(4, g * 1.05)); field.drawDots({ ...base, a: rain.buf, b: rain.buf, count: rain.n, offA: dy, offB: dy }); }
    field.drawLetters(mark.tris, count, { inks, dy, hole, grid: g, org: mark.org, alpha });
    field.endSmooth();
  }
  if (melt > .55) field.drawDots({ ...base, a: shapes.hero[0].buf, b: shapes.hero[0].buf, t: 0, offA: dy, offB: dy });
  return live;
}

// Opening: the sample drops in from above and piles up into the letters, then the gaps close.
function openingFrame(y, base) {
  const K = keys[Math.round(cur)], sh = shapeOf(K), off = offset(K.s, y), T = intro.t, onHero = K.s === hero;
  if (onHero && T > 1.72) {
    const count = mark.build(), g = mark.grid, inks = [[...base.inksA.subarray(0, 4)], [...base.inksA.subarray(4, 8)]];
    field.beginSmooth(); field.drawLetters(mark.tris, count, { inks, dy: off, grid: g, org: mark.org, hole: g * (.42 + .2 * smooth((T - 1.8) / .34)), alpha: smooth((T - 1.72) / .1) }); field.endSmooth();
  }
  if (!onHero || T < 1.86) field.drawDots({ ...base, a: sh.buf, b: sh.buf, t: 0, offA: off, offB: off, fall: T, under: onHero ? [hero.text[2], hero.text[3] - (stacked.matches ? 0 : 14)] : undefined });
  if (T > (onHero ? 2.16 : 1.8)) { intro = null; clock = 0; $('.hint', hero.el).classList.remove('wait'); }
}

// Dots part around the pointer in the closing portrait.
function parting(y, B, t, dt) {
  if (!scene.S[B.s.key].parts || t < .9) { pointer.force = 0; return null; }
  const want = pointer.on && pointer.type === 'mouse' ? 1 : 0; pointer.force += (want - pointer.force) * (1 - Math.exp(-dt * 8));
  return { v: [pointer.x, pointer.y, 46, 26 * pointer.force], live: Math.abs(want - pointer.force) > .004 };
}

function drawStill(y) {
  const gl = field.gl; gl.enable(gl.SCISSOR_TEST);
  sections.forEach(s => {
    const a = s.top - y, b = a + s.h; if (!s.host) return; if (b < 0 || a > view) return;
    const y0 = Math.max(0, Math.round((view - Math.min(b, view)) * dpr)) + Math.round((field.h - view) * dpr), hgt = Math.round((Math.min(b, view) - Math.max(a, 0)) * dpr);
    const inksA = scene.S[s.key].inks, off = offset(s, y);
    if (s === hero) {
      gl.disable(gl.SCISSOR_TEST);
      field.beginSmooth(); field.drawLetters(mark.tris, mark.build(), { inks: [[...inksA.subarray(0, 4)], [...inksA.subarray(4, 8)]], dy: off }); field.endSmooth();
      gl.enable(gl.SCISSOR_TEST);
    } else {
      gl.scissor(0, y0, canvas.width, hgt);
      const sh = shapes[s.key][scene.S[s.key].stillBeat || 0]; field.drawDots({ a: sh.buf, b: sh.buf, inksA, inksB: inksA, offA: off, offB: off });
    }
  });
  gl.disable(gl.SCISSOR_TEST);
}

// If frames run long, draw fewer pixels instead of fewer frames.
const pace = (() => {
  let slow = 0, n = 0, prev = 0;
  return now => {
    const d = now - prev; prev = now; if (d > 120) return;
    n++; if (d > 21) slow++;
    if (n >= 90) { if (slow > 30 && dpr > 1) { dpr = Math.max(1, dpr - .5); field.resize(W, canvas.clientHeight, dpr); } n = slow = 0; }
  };
})();

function wake() { if (!raf) raf = requestAnimationFrame(t => { if (t - last > 200) last = t - 16; frame(t); }); }

// ---------------------------------------------------------------------------------- the reader's hands
function hover() {
  const y = scrollY, s = sections.find(q => q.top <= y + pointer.y && q.top + q.h > y + pointer.y), sc = scene && s && scene.S[s.key];
  let text = '';
  if (sc?.hover && !leap && !intro && shapes[s.key]) {
    const k = keys.findIndex(q => q.s === s), d = shapes[s.key][0].data, ids = shapes[s.key][0].ids, off = offset(s, y);
    if (still() || Math.abs(cur - k) < .02) {
      let best = sc.reach * sc.reach, hit = -1;
      for (let i = 0; i < N; i++) { const o = i * STRIDE; if (ids[i] < 0 || d[o + 2] <= 0) continue; const dx = d[o] - pointer.x, dy = d[o + 1] + off - pointer.y, q = dx * dx + dy * dy; if (q < best) { best = q; hit = i; } }
      if (hit >= 0) text = sc.hover(ids[hit]);
    }
  }
  tip.classList.toggle('on', !!text);
  if (!text) return;
  tip.textContent = text; tip.classList.toggle('light', s.ground === 'pandan' || s.ground === 'telang');
  const w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.transform = `translate(${Math.round(clamp(pointer.x + 14, 8, W - w - 40))}px, ${Math.round(pointer.y + 18 + h > view ? pointer.y - h - 12 : pointer.y + 18)}px)`;
}
// On a touch screen a tap asks the same question as hovering.
addEventListener('click', e => { if (pointer.type === 'mouse' || !e.target.closest?.('.plot') || e.target.closest('a, button, input')) return; pointer.x = e.clientX; pointer.y = e.clientY; hover(); });
function hintDone() {                                            // read and tried: the letters may use its space now
  const h = $('.hint', hero.el); if (h.classList.contains('done')) return;
  h.classList.add('done'); if (field && mark) { hero.quiet = heroBox()[1]; mark.duck(hero.quiet); }
}
addEventListener('pointerdown', e => { pointer.type = e.pointerType; }, { passive: true });
let hoverRaf = 0;
addEventListener('pointermove', e => {
  pointer.x = e.clientX; pointer.y = e.clientY; pointer.type = e.pointerType;
  const inHero = scrollY < 4 && e.clientY > 60, first = !pointer.on;
  pointer.on = scrollY < 4 ? inHero : true;
  if (inHero && mark && !intro && (pointer.played += Math.min(40, Math.hypot(e.movementX, e.movementY))) > 1100) hintDone();
  if (pointer.type === 'mouse' && !hoverRaf) hoverRaf = requestAnimationFrame(() => { hoverRaf = 0; hover(); });
  if (first || scrollY > byKey.close.top - VH * .2) wake();
}, { passive: true });
document.addEventListener('pointerleave', () => { pointer.on = false; tip.classList.remove('on'); wake(); });
addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') pointer.on = false; }, { passive: true });
addEventListener('pointercancel', () => { pointer.on = false; }, { passive: true });
addEventListener('scroll', () => { tip.classList.remove('on'); wake(); }, { passive: true });
document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });

// What the drawing was made for. In a phone's own browser these stay the same while the address bar slides away, so
// nothing is redrawn. An app's built-in browser (LinkedIn, Instagram) resizes the whole page instead, and svh with it.
const coarse = () => matchMedia('(pointer: coarse)').matches, fit = () => [root.clientWidth, hero.stage.offsetHeight, canvas.clientHeight].join();
let timer = 0;
function refit(force) {
  clearTimeout(timer); timer = setTimeout(() => {
    if (!force && fit() === layout.fit && small.matches === arrange.small && stacked.matches === layout.stacked) return;
    arrange(); dpr = Math.min(devicePixelRatio || 1, 2); layout(); wake();
  }, 140);
}
addEventListener('resize', () => { view = innerHeight; wake(); refit(!coarse()); });
document.fonts.addEventListener?.('loadingdone', () => { if (scene) refit(true); });      // a font that came late has moved the text

// ---------------------------------------------------------------------------------- start
measure(); wake();
(async () => {
  const fonts = Promise.race([document.fonts.ready.then(() => document.fonts.load('40px "Special Gothic Expanded One"')).catch(() => {}), new Promise(r => setTimeout(r, 1800))]);
  try { field = new Field(canvas); } catch (err) { flatten(err); }
  dpr = Math.min(devicePixelRatio || 1, 2);
  try { data = await load(new URL('data.json', import.meta.url)); } catch (err) { console.warn('No data, so no drawings:', err.message); field = plain = null; calm(); measure(); return; }
  await fonts;
  if (root.dataset.field === 'none' && field) flatten(new Error('it took too long to load'));      // the still page is already up
  scene = scenes(app); Tags = scene.Tags; sections.forEach(s => scene.S[s.key].ready?.(s.el));
  if (!field) { layout(); root.dataset.field = 'flat'; wake(); return; }
  begin(); if (!still()) { intro = { t: 0 }; $('.hint', hero.el).classList.add('wait'); }
  last = performance.now(); wake();
  new ResizeObserver(() => { const h = document.body.offsetHeight; if (Math.abs(h - (measure.h || h)) > 2) { measure(); wake(); } measure.h = h; }).observe(document.body);
})();
function begin() {
  mark = new Wordmark(); rain = new Rain(field); shapes = {}; intro = leap = null; tweens = []; takeOff.buf = null;
  const hint = $('.hint', hero.el); hint.hidden = still();
  layout(); root.dataset.field = 'on';
}
// No WebGL2, or it was taken away: the page lies flat, with every chart drawn once and every control still working.
function flatten(why) {
  console.warn('Drawing the still version:', why.message);
  field = null; plain = dice(); shapes = {}; tweens = []; intro = leap = null; calm();
  if (scene) { layout(); root.dataset.field = 'flat'; }
}
function calm() { root.dataset.field = 'none'; root.dataset.motion = 'off'; button.hidden = true; $$('.rise').forEach(h => h.classList.add('up')); $('.hint', hero.el).hidden = true; }
let gone = 0;
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); field = null; gone = setTimeout(() => flatten(new Error('the graphics context was lost')), 3000); });
canvas.addEventListener('webglcontextrestored', () => { clearTimeout(gone); if (plain) return; try { field = new Field(canvas); begin(); wake(); } catch (err) { flatten(err); } });
export { app };
