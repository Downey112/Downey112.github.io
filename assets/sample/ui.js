// Shared by the three pages: headings that grow, the motion switch, and a header that wears the colour under it.
export const root = document.documentElement, $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), smooth = v => { v = clamp(v); return v * v * (3 - 2 * v); };
export const still = () => root.dataset.motion === 'off';

// Headings are split into letters that grow from the baseline, the middle ones first.
export function headings() {
  const seen = new IntersectionObserver(list => list.forEach(e => { if (e.isIntersecting) { e.target.classList.add('up'); seen.unobserve(e.target); } }), { rootMargin: '0px 0px -18% 0px' });
  $$('.grow-line').forEach(h => {                                // whole lines stay in one piece, so the browser's own search still finds them
    const line = Object.assign(document.createElement('span'), { className: 'ch-l', textContent: h.textContent }); h.replaceChildren(line); h.classList.add('rise'); seen.observe(h);
  });
  $$('.ch h2, .page-title, .grow').forEach(h => {
    const text = h.textContent, mid = (text.length - 1) / 2; let i = 0;
    h.setAttribute('aria-label', text); h.classList.add('rise');
    h.replaceChildren(...text.split(' ').flatMap((w, k) => {
      const word = Object.assign(document.createElement('span'), { style: 'display:inline-block;white-space:nowrap' }); word.setAttribute('aria-hidden', 'true');
      for (const c of w) { const l = Object.assign(document.createElement('span'), { className: 'ch-l', textContent: c }); l.style.setProperty('--d', Math.round(Math.abs(i++ - mid) * 24)); word.append(l); }
      i++;
      return k ? [' ', word] : [word];
    }));
    seen.observe(h);
  });
}

// The choice is remembered on all three pages. `around` lets a page keep the reader's place while its layout changes.
export function motionSwitch(around = apply => apply()) {
  const button = $('.motion'), label = $('span', button), say = () => { label.textContent = still() ? 'Play motion' : 'Pause motion'; };
  const set = (on, save) => around(() => {
    root.dataset.motion = on ? 'on' : 'off'; say();
    if (save) { try { localStorage.setItem('motion', on ? 'on' : 'off'); } catch (e) { /* private mode */ } }
    if (!on) $$('.rise').forEach(h => h.classList.add('up'));
  });
  button.hidden = false; say(); button.addEventListener('click', () => set(still(), true));
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', e => { let m = null; try { m = localStorage.getItem('motion'); } catch (err) { /* private mode */ } if (!m && !button.hidden) set(!e.matches); });
  return button;
}

// sections: { el, i, ground, top } in page order, with `top` kept up to date by the page.
export function header(sections) {
  const bar = $('.bar'), tints = Object.fromEntries(sections.map(s => [s.ground, getComputedStyle(s.el).getPropertyValue('--bg').trim()]));
  let was = '';
  const under = y => sections.findLast(s => s.top <= y) || sections[0];
  return {
    bar, under, light: g => g === 'telang' || g === 'pandan' || g === 'ink',
    // See-through while a section stands still. Once text scrolls under it, it takes the colour of the ground below,
    // split exactly where two grounds meet.
    paint(y, calm = s => y <= s.top + 14) {
      const at = under(y), next = sections[at.i + 1], cut = next ? next.top - y : 1e9, on = cut < bar.h / 2 ? next : at;
      if (bar.dataset.on !== on.ground) bar.dataset.on = on.ground;
      const a = tints[at.ground], paint = calm(at) ? '' : cut < bar.h ? `linear-gradient(${a} ${cut.toFixed(1)}px, ${tints[next.ground]} ${cut.toFixed(1)}px)` : a;
      if (was !== paint) bar.style.background = was = paint;
    },
  };
}

// The project list and the About page scroll normally: measure on resize, then one small header update per frame.
export function page(onLayout) {
  headings();
  const sections = $$('[data-ground]').map((el, i) => ({ el, i, ground: el.dataset.ground })), head = header(sections); let raf = 0;
  const paint = () => { raf = 0; head.paint(scrollY, s => !s.i && scrollY <= 14); };
  const measure = () => {
    head.bar.h = head.bar.offsetHeight; root.classList.add('flat');
    sections.forEach(s => { s.top = s.el.getBoundingClientRect().top + scrollY; });
    root.classList.remove('flat'); onLayout?.(); paint();
  };
  motionSwitch(apply => { apply(); measure(); });
  addEventListener('scroll', () => { raf ||= requestAnimationFrame(paint); }, { passive: true });
  new ResizeObserver(measure).observe(document.body); measure();
  return sections;
}
