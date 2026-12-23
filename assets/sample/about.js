// About: the sample gathers into a portrait, then the photograph develops over it. The dots stay underneath, and a
// round window at the pointer shows them again. Below that, everything stands on a baseline and grows from it.
import { $, $$, still, page } from './ui.js';
import { Field, inkSet, ink, dice, sketch } from './field.js';
import { portrait } from './face.js';

const hero = $('.hero'), canvas = $('#field'), photo = $('.photo'), hint = $('.under'), inks = inkSet([ink('#2a2dd4')]);
let field = null, plain = null, face = null, shape = null, box = null, fall = -1, raf = 0, last = 0;

const seen = new IntersectionObserver(list => list.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); seen.unobserve(e.target); } }), { rootMargin: '0px 0px -22% 0px' });
$$('.site, .tile').forEach(el => seen.observe(el));
const soon = new IntersectionObserver(list => list.forEach(e => {  // pictures are fetched and decoded a screen or two ahead, never on arrival
  if (!e.isIntersecting) return; soon.unobserve(e.target); $$('img', e.target).forEach(i => { i.loading = 'eager'; i.decode().catch(() => {}); });
}), { rootMargin: '0px 0px 220% 0px' });
$$('.site, .tile').forEach(el => soon.observe(el));

const sections = page(layout);
$$('.site').forEach(el => el.addEventListener('focusin', e => {    // a poster can lie under the next one: bring it back for the keyboard
  const s = sections.find(q => q.el === el); if (e.target.matches(':focus-visible') && Math.abs(scrollY - s.top) > innerHeight * .4) scrollTo({ top: s.top, behavior: 'instant' });
}));

function layout() {
  if (!face || (!field && !plain)) return;
  const h = hero.getBoundingClientRect(), r = photo.getBoundingClientRect(), next = { x: r.left - h.left, y: r.top - h.top, w: r.width, h: r.height };
  const cut = still() && fall >= 0; if (still()) develop();
  if (!cut && box && canvas.w === h.width && canvas.h === h.height && Object.keys(next).every(k => Math.abs(next[k] - box[k]) < .5)) return;
  box = next; canvas.w = h.width; canvas.h = h.height; shape = portrait(field || plain, face, box, true);
  if (!field) return sketch(canvas, h.width, h.height, shape, inks);
  field.resize(h.width, h.height, Math.min(devicePixelRatio || 1, 2));
  if (buf) field.upload(buf, shape.data); else buf = field.buffer(shape.data);
  draw();
}
let buf = null;
function draw() { field.clear(); field.drawDots({ a: buf, b: buf, inksA: inks, inksB: inks, fall }); }
function develop() { fall = -1; photo.classList.add('out'); hero.classList.add('shown'); hint.hidden = false; }
function frame(now) {
  raf = 0; if (!field || fall < 0) return;
  fall += Math.min(.05, (now - last) / 1000); last = now;
  if (fall > 1.8) { develop(); draw(); return; }
  draw(); raf = requestAnimationFrame(frame);
}

(async () => {
  try {
    const [f] = await Promise.all([fetch(new URL('face.json', import.meta.url)).then(r => r.json()), photo.decode(), document.fonts.ready]);
    f.tone = Uint8Array.from(atob(f.tone), c => c.charCodeAt(0)); face = f;
  } catch (err) { console.warn('Showing the photograph only:', err.message); develop(); hint.hidden = true; return; }
  try { field = new Field(canvas); } catch (err) { plain = dice(); }
  const play = field && !still() && scrollY < hero.offsetHeight * .6 && !document.documentElement.classList.contains('late');
  if (play) fall = 0; else develop();
  layout();
  if (play) raf = requestAnimationFrame(t => { last = t; frame(t); });
})();
canvas.addEventListener('webglcontextlost', e => e.preventDefault());
canvas.addEventListener('webglcontextrestored', () => { field = new Field(canvas); buf = box = null; layout(); });

const figure = $('.figure');
const aim = e => { const r = photo.getBoundingClientRect(); photo.style.setProperty('--mx', `${Math.round(e.clientX - r.left)}px`); photo.style.setProperty('--my', `${Math.round(e.clientY - r.top)}px`); };
figure.addEventListener('pointermove', e => { aim(e); if (e.pointerType === 'mouse') hero.classList.add('look'); }, { passive: true });
figure.addEventListener('pointerdown', e => { aim(e); hero.classList.add('look'); }, { passive: true });
for (const t of ['pointerleave', 'pointercancel', 'pointerup']) figure.addEventListener(t, e => { if (t !== 'pointerup' || e.pointerType !== 'mouse') hero.classList.remove('look'); }, { passive: true });
