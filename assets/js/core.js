// Shared helpers: data loading, modal manager, YouTube embeds, scroll lock.
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const isTouch = matchMedia('(hover: none)').matches;
export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const cache = new Map();
export function loadJSON(url) {
  if (!cache.has(url)) cache.set(url, fetch(url).then((r) => { if (!r.ok) throw new Error(url); return r.json(); }));
  return cache.get(url);
}

export const ytEmbed = (id, opts = '') =>
  `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1&playsinline=1${opts}`;

/* ---------------- modal manager ---------------- */
const stack = [];
let lastFocus = null;
export const ui = { lenis: null };

export function openModal(el) {
  if (!stack.length) lastFocus = document.activeElement;
  stack.push(el);
  el.classList.add('is-open');
  ui.lenis?.stop();
  document.documentElement.style.overflow = 'hidden';
  requestAnimationFrame(() => el.querySelector('.modal__close')?.focus({ preventScroll: true }));
}

export function closeModal(el = stack[stack.length - 1]) {
  if (!el) return false;
  el.classList.remove('is-open');
  const i = stack.indexOf(el); if (i > -1) stack.splice(i, 1);
  el.dispatchEvent(new CustomEvent('modal:close'));
  if (!stack.length) {
    ui.lenis?.start();
    document.documentElement.style.overflow = '';
    lastFocus?.focus?.({ preventScroll: true });
  }
  return true;
}
export const modalOpen = () => stack.length > 0;

document.addEventListener('click', (e) => {
  const c = e.target.closest('[data-close]');
  if (c) closeModal(c.closest('.modal'));
});
// simple focus trap
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab' || !stack.length) return;
  const m = stack[stack.length - 1];
  const f = $$('button, [href], input, select, iframe, [tabindex]:not([tabindex="-1"])', m).filter((x) => x.offsetParent !== null);
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
