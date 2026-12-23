// The project list. Its rows are the data: every row gets a dot, and every filter or search re-stacks the pile.
import { $, $$, clamp, still, page } from './ui.js';

const plain = t => t.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim();       // typed apostrophes are straight, printed ones are curly
const rows = $$('.row').map((el, i) => ({ el, i, cat: el.dataset.cat, text: plain(el.textContent), name: $('h2', el).textContent, fact: $('.fact', el).textContent, on: true }));
const bins = [['pipelines', 'Data systems'], ['econometrics', 'Analytics'], ['ai', 'AI and agents'], ['apps', 'Apps']];      // tallest in the middle
const figure = $('.bins'), pile = $('.pile'), tools = $('.tools'), list = $('.rows'), none = $('.none'), count = $('.count'), search = $('#q'), buttons = $$('.filters button');
const tip = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'tip' }));
const make = (tag, props) => Object.assign(document.createElement(tag), props);
let cat = 'all';

rows.forEach(r => {
  r.dot = make('a', { className: 'dot', href: '#' + r.el.id, tabIndex: -1 });
  r.dot.classList.toggle('live', 'live' in r.el.dataset); r.dot.classList.toggle('own', !('code' in r.el.dataset));
  r.dot.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') say(e, `${r.name}: ${r.fact}`); });
  r.dot.addEventListener('pointerleave', () => tip.classList.remove('on'));
  r.el.addEventListener('pointerenter', () => r.dot.classList.add('hot'));
  r.el.addEventListener('pointerleave', () => r.dot.classList.remove('hot'));
  pile.append(r.dot);
});
const labels = Object.fromEntries(bins.map(([key, name]) => {
  const el = make('div', { className: 'bin' }); el.append(make('b', { textContent: name }), make('span')); pile.append(el);
  return [key, el];
}));

function say(e, text) {
  tip.textContent = text; tip.classList.add('on');
  tip.style.transform = `translate(${Math.round(clamp(e.clientX + 14, 8, innerWidth - tip.offsetWidth - 12))}px, ${Math.round(e.clientY + 20)}px)`;
}

// Where every dot belongs: matching projects at the bottom of their stack at full size, the others small above them.
function stack() {
  if (still()) rows.forEach(r => [r.el, r.dot].forEach(e => e.getAnimations().forEach(a => a.cancel())));
  const W = pile.clientWidth, H = pile.clientHeight, lab = 48, step = W / bins.length, tallest = Math.ceil(Math.max(...bins.map(([k]) => rows.filter(r => r.cat === k).length)) / 2);
  const pitch = Math.min((step - 14) / 2, (H - lab) / tallest), size = pitch * .9;
  pile.style.setProperty('--size', `${size.toFixed(1)}px`);
  bins.forEach(([key, name], b) => {
    const mine = rows.filter(r => r.cat === key), hits = mine.filter(r => r.on), x0 = b * step;
    [...hits, ...mine.filter(r => !r.on)].forEach((r, k) => {
      r.x = x0 + (k % 2) * pitch; r.y = H - lab - (Math.floor(k / 2) + 1) * pitch + (pitch - size) / 2; r.k = k;
      r.dot.style.transform = `translate(${r.x.toFixed(1)}px, ${r.y.toFixed(1)}px) scale(${r.on ? 1 : .2})`; r.dot.classList.toggle('out', !r.on);
    });
    labels[key].style.transform = `translate(${x0.toFixed(1)}px, ${H - lab + 7}px)`;
    labels[key].lastChild.textContent = hits.length === mine.length ? mine.length : `${hits.length} of ${mine.length}`;
  });
}

function apply() {
  const words = plain(search.value).split(' ').filter(Boolean), before = new Map();
  if (!still()) rows.forEach(r => { if (r.on) { const y = r.el.getBoundingClientRect().top; if (y < innerHeight * 1.5 && y > -innerHeight * .5) before.set(r, y); } });
  rows.forEach(r => { r.on = (cat === 'all' || r.cat === cat) && words.every(w => r.text.includes(w)); r.el.hidden = !r.on; });
  buttons.forEach(b => b.setAttribute('aria-pressed', b.dataset.filter === cat));
  const n = rows.filter(r => r.on).length; none.hidden = n > 0; count.textContent = n === rows.length ? '' : `${n} of ${rows.length}`;
  // Changing a filter deep in the list would leave the reader below its new end.
  const top = list.getBoundingClientRect().top, edge = tools.getBoundingClientRect().bottom; if (top < edge - 1 && getComputedStyle(tools).position === 'sticky') scrollBy({ top: top - edge, behavior: 'instant' });
  stack();
  if (still()) return;
  rows.forEach(r => {                                            // rows travel to their new place instead of jumping
    if (!r.on) return; const y = r.el.getBoundingClientRect().top; if (y > innerHeight || y < -400) return;
    const from = before.get(r), dy = from === undefined ? 0 : clamp(from - y, -innerHeight, innerHeight);
    if (from === undefined) r.el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'linear' });
    else if (Math.abs(dy) > 1) r.el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.65, 0, .35, 1)' });
  });
}

tools.addEventListener('submit', e => e.preventDefault());
buttons.forEach(b => b.addEventListener('click', () => { cat = b.dataset.filter; apply(); }));
search.addEventListener('input', apply);
$('button', none).addEventListener('click', () => { cat = 'all'; search.value = ''; apply(); search.focus(); });
addEventListener('scroll', () => tip.classList.remove('on'), { passive: true });

figure.hidden = tools.hidden = false;
page(stack);
if (!still()) rows.forEach(r => {                                 // the sample drops in and piles up, lowest first
  r.dot.animate([{ transform: `translate(${r.x.toFixed(1)}px, ${(-r.y - 200).toFixed(1)}px)` }, { transform: `translate(${r.x.toFixed(1)}px, ${r.y.toFixed(1)}px)` }],
    { duration: 520, delay: 120 + r.k * 74 + (r.i % 4) * 26, easing: 'cubic-bezier(.45, 0, .9, .55)', fill: 'backwards' });
});
