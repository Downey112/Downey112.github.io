// One entry per section. A scene turns rows of real data into dot positions for the space it is given, places
// the labels around them, and answers the reader's clicks. Nothing here knows about WebGL or scrolling.
import { N, Shape, ink, outline, inkSet } from './field.js';
import { GLYPHS } from './glyphs.js';
import { fill } from './wordmark.js';

const C = { telang: '#2a2dd4', santan: '#f3f5f0', pandan: '#0d5c46', kunyit: '#ffc21f', sambal: '#f0452e', bandung: '#ffb4dc', ink: '#14142b' };
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const words = s => new Uint16Array(bytes(s).buffer);
const $ = (s, el = document) => el.querySelector(s);
const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const num = (v, d = 0) => v.toLocaleString('en-MY', { minimumFractionDigits: d, maximumFractionDigits: d });

export async function load(url) {
  const d = await (await fetch(url)).json(), w = d.words, b = d.budget;
  Object.assign(w, { page: bytes(w.page), x: words(w.x), y: words(w.y), quote: bytes(w.quote) });
  Object.assign(b, { x: words(b.x), y: words(b.y), doc: bytes(b.doc), page: words(b.page) });
  b.questions.forEach(q => { q.sim = bytes(q.sim); });
  d.rail.lines.forEach(l => { l.riders = words(l.riders); });
  d.face.tone = bytes(d.face.tone);
  return d;
}

// Where a scene may draw: the figure, minus its controls and the line that explains the dots. x is measured from the
// left of the window, y from the top of `host`, the element that stays put while the reader scrolls.
const plotOf = host => (host.matches('.plot') ? host : $('.plot', host));
function area(host) {
  const plot = plotOf(host), p = plot.getBoundingClientRect(), h = host.getBoundingClientRect(), pad = parseFloat(getComputedStyle(plot).paddingTop) || 0;
  let bottom = p.bottom, right = p.right;
  for (const e of plot.children) {                               // controls sit under the drawing, or beside it when a phone lies on its side
    if (!e.matches('.key, .ask, .answer, .events') || e.hidden) continue;
    const r = e.getBoundingClientRect(); if (e.matches('.ask, .answer') && r.left > p.left + p.width * .3) right = Math.min(right, r.left - 22); else bottom = Math.min(bottom, r.top - 14);
  }
  return { x: p.left, y: p.top - h.top + pad, w: right - p.left, h: bottom - p.top - pad };
}
function rectIn(host, el) { const a = el.getBoundingClientRect(), h = host.getBoundingClientRect(); return { x: a.left, y: a.top - h.top, w: a.width, h: a.height }; }

// Label layer: spans that are created once and then only moved.
class Tags {
  constructor(layer) { this.layer = layer; this.map = new Map(); }
  put(key, text, x, y, { ax = 0, ay = 0, cls = '', bold = '' } = {}) {
    let e = this.map.get(key);
    if (!e) { e = make('span', { className: `tag ${cls}` }); this.layer.append(e); this.map.set(key, e); }
    const want = bold + '\n' + text;
    if (e.dataset.t !== want) { e.dataset.t = want; e.replaceChildren(...(bold ? [make('b', { textContent: bold })] : []), text); }
    e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(${ax * -100}%, ${ay * -100}%)`;
    e.hidden = false;
    return e;
  }
  rule(key, x, y, w, h, cls = '') {
    let e = this.map.get(key);
    if (!e) { e = make('span', { className: `rule ${cls}` }); this.layer.append(e); this.map.set(key, e); }
    e.style.width = '1px'; e.style.height = '1px';
    e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) scale(${Math.max(w, 1)}, ${Math.max(h, 1)})`;
    return e;
  }
}

export function scenes(app) {
  const { field, data } = app;
  const S = {};

  // ---- Literature Review RAG: every word of one paper, then the words it quoted ---------------------------
  S.lit = {
    inks: inkSet([ink(C.ink, .78), ink(C.sambal), ink(C.ink, .34)]), stillBeat: 2,
    beats: [
      host => this_pages(host, false),
      host => this_pages(host, true),
      host => {
        const w = data.words, box = area(host), sh = new Shape(field), table = $('.cells', host);
        table.style.translate = ''; const now = rectIn(host, table), room = box.h - now.h - 26;      // the table's text comes first, the pages get the rest
        const pw = Math.max(Math.min((box.w - 14 * 7) / 8, room / w.aspect), 16), ph = pw * w.aspect, step = (box.w - pw) / 7, size = Math.max(pw / 58, 1.2), y0 = box.y + Math.max(room - ph, 0) * .42;
        table.style.translate = `0 ${y0 + ph + 26 - now.y}px`;
        for (let i = 0; i < w.n; i++) if (!w.quote[i]) sh.add(box.x + w.page[i] * step + w.x[i] / 65535 * pw, y0 + w.y[i] / 65535 * ph, size, 2, i);
        host.querySelectorAll('.strip').forEach(el => {
          const r = rectIn(host, el), mine = [];
          for (let i = 0; i < w.n; i++) if (w.quote[i] && w.quotes[w.quote[i] - 1].field === el.dataset.field) mine.push(i);
          let pitch = 11; while (Math.ceil(mine.length / Math.floor(r.w / pitch)) * pitch > r.h + 1) pitch *= .97;
          const per = Math.floor(r.w / pitch);
          mine.forEach((id, k) => sh.add(r.x + (k % per + .5) * pitch, r.y + (Math.floor(k / per) + .5) * pitch, pitch * .76, 1, id));
        });
        return sh.finish((x, y, r) => y * .5 + r * .5);
      },
    ],
    labels(host, tags) {
      const { box, pw, ph, gx, gy, cols } = pageGrid(host);
      for (let p = 0; p < 8; p++) tags.put('p' + p, `Page ${p + 1}`, (p % cols) * (pw + gx) + pw * .08, Math.floor(p / cols) * (ph + gy) + ph + 1 + (box.y - rectIn(host, plotOf(host)).y));
    },
    layer: '.pages',
  };
  function pageGrid(host) {
    const box = area(host), a = data.words.aspect, gap = box.w > 500 ? 18 : 10;
    const wide = c => Math.min((box.w - gap * (c - 1)) / c, (box.h / Math.ceil(8 / c) - 28) / a);      // page width with c columns
    const cols = [8, 4, 3, 2].reduce((best, c) => (wide(c) > wide(best) * 1.1 ? c : best)), rows = Math.ceil(8 / cols), pw = wide(cols), ph = pw * a;
    const gx = Math.min((box.w - pw * cols) / (cols - 1), 44), gy = Math.min(Math.max((box.h - ph * rows - 20) / (rows - 1), 30), 56);
    return { box: { ...box, y: box.y + Math.max((box.h - ph * rows - gy * (rows - 1) - 20) / 2, 0) }, cols, pw, ph, gx, gy };
  }
  function this_pages(host, lit) {
    const w = data.words, sh = new Shape(field), { box, cols, pw, ph, gx, gy } = pageGrid(host), size = pw / 62;
    for (let i = 0; i < w.n; i++) {
      const p = w.page[i], q = w.quote[i] > 0;
      sh.add(box.x + (p % cols) * (pw + gx) + w.x[i] / 65535 * pw, box.y + Math.floor(p / cols) * (ph + gy) + w.y[i] / 65535 * ph, lit && q ? size * 2 : size, lit ? (q ? 1 : 2) : 0, i);
    }
    return sh.finish(lit ? undefined : (x, y, r) => y * .4 + r * .6);
  }

  // ---- Belanjawan Bot: 3,531 passages by meaning, and what each test question pulls out of them -----------
  S.budget = {
    inks: inkSet([ink(C.santan, .58), ink(C.kunyit), outline(C.kunyit), ink(C.santan, .96)]), ask: 0,
    look(id) {                                                   // size and ink of one passage for the current question
      const q = data.budget.questions[this.ask], s = q.sim[id] / 255, hit = q.hits.includes(id), k = this.unit;
      if (hit) return [k * 6.2, 1];
      if (q.right.includes(id)) return [k * 6.8, 2];
      return [k * (1 + 4.4 * Math.pow(Math.max(s - .34, 0) / .66, 2.4)), s > .66 ? 3 : 0];
    },
    beats: [host => {
      const b = data.budget, box = area(host), sh = new Shape(field), me = S.budget;
      me.unit = Math.sqrt(box.w * box.h / b.n) * .235; me.box = box;
      const pad = 10;
      me.xy = id => [box.x + pad + b.x[id] / 65535 * (box.w - pad * 2), box.y + pad + (1 - b.y[id] / 65535) * (box.h - pad * 2)];
      for (let i = 0; i < b.n; i++) { const [x, y] = me.xy(i), [s, k] = me.look(i); sh.add(x, y, s, k, i); }
      return sh.finish((x, y, r) => Math.hypot(x - .5, y - .5) * .9 + r * .36);
    }],
    labels(host, tags) {
      const { box } = this, plot = rectIn(host, plotOf(host)), small = box.w < 480;
      data.budget.regions.forEach((r, i) => {
        const side = r.x < .12 ? 0 : r.x > .88 ? 1 : .5;
        const t = tags.put('r' + i, r.name, box.x - plot.x + (side === 0 ? 0 : side === 1 ? box.w : r.x * box.w), box.y - plot.y + Math.min(Math.max(1 - r.y, .04), .97) * box.h, { ax: side, ay: .5, cls: 'place' });
        t.hidden = small && ['Loans', 'Startups', 'Other economies', 'Climate'].includes(r.name);
      });
    },
    ready(sec) {
      const b = data.budget, group = $('.ask', sec), out = $('.answer', sec), me = this;
      const short = { q11: 'When does the ECRL from Kota Bharu open?', q16: 'What will keep national data under Malaysian control?', q10: 'Until when can food bank donors claim tax deductions?', q08: 'How much goes to National Schools?' };
      const say = q => {
        const good = q.rank && q.rank <= 5, answer = q.answer[0].toUpperCase() + q.answer.slice(1);
        const first = good ? `${q.doc}, page ${q.page}. The right page came back ${q.rank === 1 ? 'first' : 'among the five'}${q.rankVector && q.rankVector <= 5 ? '' : '; vector search alone missed it'}.`
          : `${q.doc}, page ${q.page}. The bot misses this one: its five passages are mostly about other school spending.`;
        out.replaceChildren(make('p', { className: 'q', textContent: q.q }), make('p', { className: 'a', textContent: answer }), make('p', { className: 'src', textContent: first }));
      };
      b.questions.forEach((q, i) => {
        const btn = make('button', { type: 'button', textContent: short[q.id] });
        btn.setAttribute('aria-pressed', i === 0);
        btn.addEventListener('click', () => {
          me.ask = i; [...group.children].forEach((c, k) => c.setAttribute('aria-pressed', k === i)); say(q);
          app.retune('budget', 0, id => { const [x, y] = me.xy(id), [s, k] = me.look(id); return [x, y, s, k]; }, 650);
        });
        group.append(btn);
      });
      say(b.questions[0]); group.hidden = false;
    },
    hover(id) { const b = data.budget; return `${b.docs[b.doc[id]]}, page ${b.page[id]}`; }, reach: 9,
  };

  // ---- Bursa Filing Agent: two sides that must match, one dot per RM100 million --------------------------
  S.bursa = {
    inks: inkSet([ink(C.ink), ink(C.telang), outline(C.telang), ink(C.sambal)]), wrong: false,
    target: 3,                                                   // Sime Darby: liabilities 22,312 read as 32,312
    rows() {
      return data.bursa.map((r, i) => {
        const l = i === this.target && this.wrong ? r.liabilities + 10000 : r.liabilities;
        const a = Math.round(r.assets / 100), nl = Math.round(l / 100), all = Math.round((l + r.equity) / 100);
        return { ...r, a, nl, ne: all - nl, over: Math.max(all - a, 0) };
      });
    },
    beats: [host => {
      const me = S.bursa, box = area(host), sh = new Shape(field), narrow = box.w < 620, rows = me.rows();
      const lab = narrow ? 58 : 48, step = box.w / rows.length;
      const fit = n => Math.min((box.h - lab) / Math.ceil(rows[0].a / n), step * .43 / n);              // dot spacing with n dots across
      const across = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14].reduce((best, n) => (fit(n) > fit(best) ? n : best)), pitch = fit(across);
      Object.assign(me, { box, lab, step, across, pitch, base: box.y + box.h - lab });
      me.place = [];
      rows.forEach((r, i) => {
        const x = box.x + i * step, x2 = x + across * pitch + pitch * 1.1;
        const put = (x0, k, inkOf, id) => sh.add(x0 + (k % across + .5) * pitch, me.base - (Math.floor(k / across) + .5) * pitch, pitch * .82, inkOf, id);
        for (let k = 0; k < r.a; k++) put(x, k, 0, i * 1e5 + k);
        for (let k = 0; k < r.nl + r.ne; k++) put(x2, k, k < r.nl ? 1 : 2, i * 1e5 + 5e4 + k);
        if (i === me.target) for (let k = r.nl + r.ne; k < r.a + 100; k++) { put(x2, k, 3, i * 1e5 + 5e4 + k); sh.s[sh.n - 1] = 0; }
      });
      me.x2 = i => box.x + i * step + across * pitch + pitch * 1.1;
      return sh.finish((x, y, r) => x * .35 + (1 - y) * .4 + r * .25);
    }],
    spot(id) {                                                   // the target's right-hand column, before and after the misread
      const me = this, i = Math.floor(id / 1e5), k = id % 1e5;
      if (i !== me.target || k < 5e4) return null;
      const r = me.rows()[i], j = k - 5e4, n = r.nl + r.ne, p = me.pitch;
      return [me.x2(i) + (j % me.across + .5) * p, me.base - (Math.floor(j / me.across) + .5) * p, j < n ? p * .82 : 0, j >= r.a ? 3 : j < r.nl ? 1 : 2];
    },
    labels(host, tags) {
      const { box, step, base } = this, plot = rectIn(host, plotOf(host)), narrow = box.w < 620;
      const short = { 'Sime Darby Property': narrow ? 'Sime Prop' : 'SD Property', 'Genting Malaysia': 'Genting M\u2019sia' };
      data.bursa.forEach((r, i) => {
        const t = tags.put('c' + i, narrow ? num(r.assets / 1000, 1) : `RM${num(r.assets / 1000, 1)} bn`, i * step, base - plot.y + 6, { bold: narrow || step < 166 ? short[r.name] || r.name : r.name });
        t.classList.toggle('mini', narrow); t.style.width = narrow ? `${step - 3}px` : '';
      });
    },
    ready(sec) {
      const btn = $('[data-tamper]', sec), out = $('.verdict', sec), me = this;
      out.textContent = 'Try it: change one digit and see what the check does.';
      btn.addEventListener('click', () => {
        me.wrong = !me.wrong;
        btn.textContent = me.wrong ? 'Put it back' : 'Misread one digit';
        out.textContent = me.wrong
          ? 'Sime Darby\u2019s liabilities now read RM32.3 bn instead of RM22.3 bn. The two sides are RM10.0 bn apart, so the agent sends the filing to a person.'
          : 'Sime Darby balances again: RM46.1 bn on both sides. The filing passes.';
        app.retune('bursa', 0, (id, old) => me.spot(id) || old, 620);
      });
      btn.hidden = false; out.hidden = false;
    },
    hover(id) {
      const r = data.bursa[Math.floor(id / 1e5)], k = id % 1e5;
      if (k < 5e4) return `${r.name}: assets RM${num(r.assets / 1000, 1)} bn`;
      const l = this.wrong && data.bursa.indexOf(r) === this.target ? r.liabilities + 10000 : r.liabilities;
      return `${r.name}: liabilities RM${num(l / 1000, 1)} bn, equity RM${num(r.equity / 1000, 1)} bn`;
    }, reach: 8,
  };

  // ---- Graduate Salary Model: 109,414 graduates in their pay bands ---------------------------------------
  S.pay = {
    inks: inkSet([ink(C.ink), ink(C.santan)]), floor: 3,
    beats: [host => {
      const me = S.pay, p = data.pay, whole = area(host), sh = new Shape(field), lab = 46, head = whole.w < 620 ? 146 : 46, step = whole.w / p.count.length;
      const box = { ...whole, y: whole.y + head, h: whole.h - head };
      const most = Math.max(...p.count) / 10, wide = step * .9;
      let pitch = Math.sqrt(wide * (box.h - lab) / most), across = Math.floor(wide / pitch);
      while (Math.ceil(most / across) * pitch > box.h - lab) { pitch *= .995; across = Math.floor(wide / pitch); }
      Object.assign(me, { box, step, pitch, across, base: box.y + box.h - lab });
      p.count.forEach((c, i) => {
        const n = Math.round(c / 10);
        for (let k = 0; k < n; k++) sh.add(box.x + i * step + (k % across + .5) * pitch, me.base - (Math.floor(k / across) + .5) * pitch, pitch * .8, i <= me.floor ? 1 : 0, i * 1e5 + k);
      });
      return sh.finish((x, y, r) => (1 - y) * .5 + r * .5);
    }],
    labels(host, tags) {
      const { box, step, base } = this, plot = rectIn(host, plotOf(host)), p = data.pay, narrow = box.w < 620;
      p.label.forEach((l, i) => {
        const [a, b] = l.replace('or less', '').replace('over ', '').split(' to ');
        const text = i === 0 ? 'or less' : i === 8 ? 'and over' : `to ${b}`;
        tags.put('b' + i, narrow ? '' : text, i * step, base - plot.y + 7, { bold: narrow ? (i === 0 ? '1k' : i === 8 ? '10k+' : b.replace(',000', 'k').replace(',500', '.5k')) : (i === 0 ? 'RM1,000' : i === 8 ? '10,000' : a), cls: narrow ? 'mini' : '' });
      });
      const plotTop = box.y - plot.y - 46; $('.floor', host).style.setProperty('--at', `${plotTop}px`);
      const input = $('#floor', host), thumb = 26, at = i => (i + 1) * step - step * .05;
      input.style.left = `${at(+input.min) - thumb / 2}px`; input.style.width = `${at(+input.max) - at(+input.min) + thumb}px`;
      this.tags = tags; this.top = box.y - plot.y; this.line();
    },
    line() {                                                     // hangs from the slider's handle down to the baseline
      const x = (this.floor + 1) * this.step - this.step * .05;
      this.tags.rule('floor', x - 1.5, this.top - 4, 3, this.box.h - 42, 'floor-line');
    },
    ready(sec) {
      const input = $('#floor', sec), out = $('.floor output', sec), p = data.pay, me = this, edge = ['1,000', '1,500', '2,000', '2,500', '3,000', '4,000', '5,000'];
      const say = () => {
        out.replaceChildren(make('b', { textContent: `${num(p.upTo[me.floor], 1)}%` }), make('span', { textContent: `of ${num(p.n)} graduates earned RM${edge[me.floor]} or less` }));
        input.setAttribute('aria-valuetext', `RM${edge[me.floor]}`);
      };
      input.addEventListener('input', () => {
        me.floor = +input.value; say(); me.line();
        app.retune('pay', 0, (id, old) => [old[0], old[1], old[2], Math.floor(id / 1e5) <= me.floor ? 1 : 0], 380, .16);
      });
      say(); $('.floor', sec).hidden = false;
    },
    hover(id) { const p = data.pay, i = Math.floor(id / 1e5); return `RM${p.label[i]}: ${num(p.count[i])} graduates`; }, reach: 8,
  };

  // ---- LRT Ridership Events: six lines, one dot per day of service ---------------------------------------
  S.rail = {
    inks: inkSet([ink(C.telang, .82), ink(C.sambal)]), focus: null,
    day(iso) { return Math.round((Date.parse(iso) - Date.parse(data.rail.first)) / 864e5); },
    x(d) {                                                       // time axis; a chosen event gets most of the width
      const { box, days, gut } = this, f = this.focus, k = d / (days - 1), x0 = box.x + gut, w = box.w - gut;
      if (!f) return x0 + k * w;
      const a = f.from / (days - 1), b = f.to / (days - 1), wide = .64, rest = (1 - wide) / (1 - (b - a));
      const u = k < a ? k * rest : k > b ? a * rest + wide + (k - b) * rest : a * rest + (k - a) / (b - a) * wide;
      return x0 + u * w;
    },
    spot(id) {
      const l = Math.floor(id / 1e4), i = id % 1e4, line = data.rail.lines[l], d = line.start + i, f = this.focus;
      const hot = f && d >= f.a && d <= f.b && f.hot.includes(l);
      return [this.x(d), this.row[l].base - line.riders[i] * 10 * this.scale, hot ? this.size * 1.7 : this.size, hot ? 1 : 0];
    },
    beats: [host => {
      const me = S.rail, r = data.rail, box = area(host), sh = new Shape(field), narrow = box.w < 620, gap = narrow ? 19 : 12, lab = 20;
      me.box = box; me.days = r.days; me.gut = narrow ? 0 : 124; me.narrow = narrow;
      const tall = r.lines.reduce((s, l) => s + l.max, 0), room = box.h - lab - gap * (r.lines.length - (narrow ? 0 : 1));
      me.scale = room / tall; me.size = Math.max(1.7, Math.min(2.7, box.w / 480));
      let y = box.y + (narrow ? gap : 0);
      me.row = r.lines.map(l => { const h = l.max * me.scale, o = { top: y, h, base: y + h }; y += h + gap; return o; });
      r.lines.forEach((l, k) => { for (let i = 0; i < l.n; i++) { const [px, py, s, inkOf] = me.spot(k * 1e4 + i); sh.add(px, py, s, inkOf, k * 1e4 + i); } });
      return sh.finish((x, y2, q) => x * .7 + q * .3);
    }],
    labels(host, tags) {
      const { box, row } = this, plot = rectIn(host, plotOf(host)), r = data.rail;
      r.lines.forEach((l, k) => {
        const x = Math.max(this.x(l.start) - box.x, 0), base = row[k].base - plot.y;
        tags.rule('r' + k, x, base + 2, box.w - x, 1);
        if (this.narrow) tags.put('l' + k, l.name, 0, row[k].top - plot.y - 17, { cls: 'line' });
        else tags.put('l' + k, l.name.replace(' and ', ' and\n'), 0, k > 3 ? base + 3 : base - row[k].h / 2, { ay: k > 3 ? 1 : .5, cls: 'line' });
      });
      for (let y = 2019; y <= 2026; y++) {
        const x = this.x(this.day(`${y}-01-01`)) - box.x, next = y < 2026 ? this.x(this.day(`${y + 1}-01-01`)) - box.x : box.w + 10;
        const t = tags.put('y' + y, String(y), x, box.y - plot.y + box.h - 18, { cls: 'year' });
        t.style.opacity = next - x > 38 ? 1 : 0;
      }
      const f = this.focus, mid = f && (this.x(f.a) + this.x(f.b)) / 2 - box.x;
      r.lines.forEach((l, k) => {                                // what the study measured on each line
        const said = f && f.effect[k]; if (!said && !tags.map.has('e' + k)) return;
        const t = tags.put('e' + k, said || '', mid || 0, row[k].top - plot.y + (k === 3 ? -9 : 1), { ax: .5, cls: 'place effect' }); t.hidden = !said;
      });
      if (f || tags.map.has('when')) tags.put('when', f ? f.when : '', mid || 0, box.y - plot.y + box.h - 18, { ax: .5, cls: 'year' }).hidden = !f;
      this.tags = tags; this.host = host;
    },
    ready(sec) {
      const me = this, group = $('.events', sec), d = iso => me.day(iso);
      const list = [
        ['See the free month', { a: d('2022-06-16'), b: d('2022-07-15'), from: d('2022-04-20'), to: d('2022-09-10'), hot: [1, 2, 3], when: '16 June to 15 July 2022', effect: ['+15.6%, not robust', '+19.3%', '+29.9%', '+33.8%'] }],
        ['See the shutdown', { a: d('2022-11-09'), b: d('2022-11-13'), from: d('2022-10-01'), to: d('2023-01-05'), hot: [0, 3], when: '9 to 13 November 2022', effect: ['\u221281.3%', '', '', '+16.4%'] }],
      ];
      list.forEach(([name, f]) => {
        const btn = make('button', { type: 'button', className: 'btn', textContent: name }); btn.setAttribute('aria-pressed', false);
        btn.addEventListener('click', () => {
          const off = me.focus === f; me.focus = off ? null : f;
          [...group.children].forEach(c => c.setAttribute('aria-pressed', !off && c === btn));
          app.retune('rail', 0, id => me.spot(id), 900, .1); me.labels(me.host, me.tags);
        });
        group.append(btn);
      });
      group.hidden = false;
    },
    hover(id) {
      const l = data.rail.lines[Math.floor(id / 1e4)], i = id % 1e4, t = new Date(Date.parse(data.rail.first) + (l.start + i) * 864e5);
      return `${l.name}, ${t.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}: ${num(l.riders[i] * 10)} riders`;
    }, reach: 14,
  };

  // ---- All 34 projects: the whole sample becomes the count, and re-forms when a filter changes it ----------
  S.index = {
    inks: inkSet([ink(C.telang)]), count: 34,
    beats: [host => {
      const me = S.index, box = area(host), text = String(me.count), gap = .09, tris = [];
      const u = box.w / (GLYPHS[3].w + GLYPHS[4].w + gap), stem = u * .33, bar = Math.min(u * .29, box.h * .16), base = box.y + box.h, o = [];
      let x = box.x;
      for (const c of text) {
        const g = GLYPHS[c]; o.length = 0; g.draw(o, g.w * u, box.h, stem, bar);
        for (let i = 0; i < o.length; i += 2) tris.push(x + o[i], base - o[i + 1], 0);
        x += (g.w + gap) * u;
      }
      const hit = fill(tris, tris.length / 3, box, base, me), sh = new Shape(field);
      for (let i = 0; i < hit.n; i++) sh.add(hit.x[i], hit.y[i], hit.g * .86, 0, i);
      return sh.finish((x1, y1, r) => (1 - y1) * .5 + r * .5);
    }],
    ready(sec) {
      const me = this, rows = [...sec.querySelectorAll('.rows li')], box = $('.filters', sec);
      box.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        const cat = b.dataset.filter, keep = r => cat === 'all' || r.dataset.cat === cat;
        [...box.children].forEach(c => c.setAttribute('aria-pressed', c === b));
        rows.forEach(r => r.classList.toggle('off', !keep(r))); me.count = rows.filter(keep).length;
        app.reshape('index', 0, 800); app.measure();
      });
      box.hidden = false;
    },
  };

  // ---- Record: every day of the course, the foundation year and the internship ----------------------------
  S.record = {
    inks: inkSet([ink(C.telang), outline(C.sambal)]),
    beats: [host => {
      const me = S.record, box = area(host), sh = new Shape(field), start = Date.UTC(2022, 7, 1), end = Date.UTC(2027, 5, 1);
      const rows = [['2022-08-01', '2023-07-01', 0], ['2023-10-01', '2027-03-01', 0], ['2026-10-01', '2027-01-01', 0], ['2027-03-01', '2027-06-01', 1]];
      const total = (end - start) / 864e5, lab = 24, lanes = [0, 1, 0, 0];
      const top = 24, laneH = (box.h - lab - top * 2) / 2;
      let deep = Math.max(3, Math.floor(Math.sqrt(laneH * total / box.w))); const pitch = Math.min(box.w / (total / deep), laneH / deep);
      Object.assign(me, { box, pitch, deep, start, total, laneH, top, y: l => box.y + top + l * (laneH + top) });
      me.x = t => box.x + (t - start) / 864e5 / deep * pitch;
      let id = 0;
      rows.forEach(([a, b, k], r) => {
        const from = Date.parse(a), n = (Date.parse(b) - from) / 864e5, x0 = me.x(from);
        for (let d = 0; d < n; d++) sh.add(x0 + (Math.floor(d / deep) + .5) * pitch, me.y(lanes[r]) + (d % deep + .5) * pitch, pitch * .8, k, id++);
      });
      return sh.finish();
    }],
    labels(host, tags) {
      const me = this, plot = rectIn(host, plotOf(host)), at = (iso, lane) => [me.x(Date.parse(iso)) - me.box.x, me.y(lane) - plot.y - 21];
      const narrow = me.box.w < 620;
      [['Foundation', '2022-08-01', 0], [narrow ? 'Alto Soft' : 'Alto Soft internship', '2026-10-01', 0], ['B.Sc. Statistics', '2023-10-01', 1]].forEach(([t, d, l], i) => {
        const [x, y] = at(d, l), tag = tags.put('j' + i, t, x, y, i === 1 && narrow ? { ax: .5 } : {});
        if (i === 1 && !narrow && x + tag.offsetWidth > me.box.w) tags.put('j1', t, me.box.w, y, { ax: 1 });
      });
      for (let y = 2023; y <= 2027; y++) tags.put('y' + y, String(y), me.x(Date.UTC(y, 0, 1)) - me.box.x, me.y(1) + me.deep * me.pitch - plot.y + 6, { cls: 'year' });
    },
  };

  // ---- Contact: the whole sample is one person ------------------------------------------------------------
  S.close = {
    inks: inkSet([ink(C.santan)]), parts: true,
    beats: [host => {
      const me = S.close, box = area(host), f = data.face, sh = new Shape(field), h = Math.min(box.h, box.w * f.h / f.w), w = h * f.w / f.h;
      const x0 = box.x + box.w - w - Math.max((box.w - w) * .35, 0), y0 = box.y + box.h - h;
      const tone = (x, y) => f.tone[Math.min(f.h - 1, Math.floor(y / h * f.h)) * f.w + Math.min(f.w - 1, Math.floor(x / w * f.w))];
      let p = Math.sqrt(w * h * .58 / N * 1.1547), pts;
      for (let k = 0; k < 7; k++) {
        pts = [];
        for (let j = 0, y = p / 2; y < h; y += p * .8660254, j++) for (let x = (j & 1 ? 1 : .5) * p; x < w; x += p) { const t = tone(x, y); if (t) pts.push(x, y, t); }
        const n = pts.length / 3; if (n <= N && n > N * .985) break;
        p *= Math.sqrt(n / N) * (n > N ? 1.003 : .999);
      }
      me.box = { x: x0, y: y0, w, h };
      for (let i = 0; i < pts.length; i += 3) sh.add(x0 + pts[i], y0 + pts[i + 1], p * (.2 + 1.02 * Math.pow(pts[i + 2] / 255, .78)), 0, i / 3);
      return sh.finish((x, y, r) => (1 - y) * .5 + r * .5);
    }],
  };
  S.hero = { inks: inkSet([ink(C.santan), ink(C.bandung)]) };
  return { S, Tags };
}
