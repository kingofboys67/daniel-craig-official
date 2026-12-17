import { $, $$, ui, closeModal, modalOpen, reduced, isTouch, loadJSON } from './core.js';
import { initFilms } from './films.js';
import { initArchive } from './archive.js';
import { initFanClub } from './fanclub.js';
import { initEffects } from './effects.js';
import { initBond007 } from './bond007.js';

/* ---------- broken image guard: zero visible broken images ---------- */
document.addEventListener('error', (e) => {
  const img = e.target; if (img.tagName !== 'IMG' || img.dataset.failed) return;
  img.dataset.failed = 1;
  if (img.dataset.phTitle) {
    const ph = document.createElement('div'); ph.className = 'film__ph';
    ph.innerHTML = `<span class="meta">${img.dataset.phYear}</span><b></b>`; ph.querySelector('b').textContent = img.dataset.phTitle;
    img.replaceWith(ph);
  } else if (img.closest('.ph')) img.closest('.ph').remove();
  else if (img.closest('.vcard__img, .preview, #lbImg, .mcard')) { /* keep layout */ }
  else img.style.visibility = 'hidden';
}, true);

const ready = () => new Promise((r) => (document.readyState === 'loading' ? addEventListener('DOMContentLoaded', r) : r()));
await ready();
const gsap = window.gsap, ST = window.ScrollTrigger;
gsap.registerPlugin(ST);

/* ---------- Lenis smooth scroll ---------- */
let lenis = null;
if (!reduced && window.Lenis) {
  lenis = new window.Lenis({ lerp: 0.09, wheelMultiplier: 1, smoothWheel: true });
  ui.lenis = lenis;
  lenis.on('scroll', ST.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
const scrollTo = (target) => {
  const el = typeof target === 'string' ? $(target) : target; if (!el) return;
  lenis ? lenis.scrollTo(el, { offset: 0, duration: 1.6, easing: (t) => 1 - Math.pow(1 - t, 4) }) : el.scrollIntoView({ behavior: 'smooth' });
};

/* ---------- 007 logo CTA & navigation transition loader ---------- */
const curtain = $('#transition007');
let transitionTl = null, navigating = false, navFailsafe = 0;

function resetTransition() {
  clearTimeout(navFailsafe);
  transitionTl?.kill(); transitionTl = null; navigating = false;
  if (curtain) {
    gsap.set(curtain, { clearProps: 'transform,opacity,visibility' });
    gsap.set($$('.curtain__ring, .logo-007__fill, .logo-007__stroke, .curtain__label', curtain), { clearProps: 'all' });
    const glint = $('.logo-007__glint', curtain);
    if (glint) glint.setAttribute('x', '-240');
  }
  document.documentElement.classList.remove('is-leaving');
  document.documentElement.classList.add('is-entered');
  if (!modalOpen() && !$('#drawer')?.classList.contains('is-open')) lenis?.start();
}

addEventListener('pageshow', (e) => {
  if (e.persisted || navigating || document.documentElement.classList.contains('is-leaving')) resetTransition();
  else { document.documentElement.classList.remove('is-leaving'); document.documentElement.classList.add('is-entered'); }
});
addEventListener('popstate', resetTransition);
resetTransition();

function play007Transition(label, onMidpoint, isSamePage = false) {
  if (reduced || !curtain || !gsap) { onMidpoint(); return; }
  if (navigating) return;
  navigating = true;
  clearTimeout(navFailsafe);
  lenis?.stop();

  const lbl = $('.curtain__label', curtain);
  const paths = $$('.draw-path', curtain);
  const fill = $('.logo-007__fill', curtain);
  const stroke = $('.logo-007__stroke', curtain);
  const glint = $('.logo-007__glint', curtain);
  const rings = $$('.curtain__ring', curtain);

  if (lbl) lbl.textContent = label || '';
  paths.forEach((p) => {
    const len = Math.ceil(p.getTotalLength?.() || 400);
    p.style.strokeDasharray = `${len}`;
    p.style.strokeDashoffset = `${len}`;
  });
  if (glint) glint.setAttribute('x', '-240');

  document.documentElement.classList.remove('is-entered');
  document.documentElement.classList.add('is-leaving');

  transitionTl?.kill();
  transitionTl = gsap.timeline();
  transitionTl
    .fromTo(curtain, { yPercent: 100, opacity: 1, visibility: 'visible' }, { yPercent: 0, duration: .22, ease: 'power4.out' }, 0)
    .fromTo(rings, { scale: .55, opacity: 0 }, {
      scale: 1.38,
      keyframes: [{ opacity: .4, duration: .16 }, { opacity: 0, duration: .34 }],
      stagger: .055, ease: 'power2.out',
    }, .06)
    .to(paths, { strokeDashoffset: 0, duration: .28, stagger: .02, ease: 'power2.inOut' }, .07)
    .fromTo(fill, { opacity: 0 }, { opacity: 1, duration: .2, ease: 'power2.out' }, .20)
    .fromTo(stroke, { opacity: 1 }, { opacity: .35, duration: .22, ease: 'power2.out' }, .24)
    .to(glint, { attr: { x: 460 }, duration: .30, ease: 'power2.inOut' }, .24)
    .fromTo(lbl, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: .18, ease: 'power3.out' }, .24)
    .add(() => {
      onMidpoint();
      if (isSamePage) {
        gsap.to(curtain, { yPercent: -101, duration: .46, ease: 'expo.inOut', onComplete: resetTransition });
      } else {
        navFailsafe = setTimeout(resetTransition, 4000);
      }
    }, .56);
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (!a || e.defaultPrevented || a.classList.contains('skip')) return;
  const href = a.getAttribute('href');
  if (!href || a.target === '_blank' || a.hasAttribute('download') || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
  if (/^(mailto:|tel:|javascript:)/i.test(href)) return;

  const cleanLabel = (a.querySelector('.gate__t, .next-page__t')?.textContent || a.textContent || '')
    .replace(/^\s*\d{2}\s*/, '').replace(/[→←]/g, '').trim().replace(/\s+/g, ' ').slice(0, 26);

  if (href.startsWith('#')) {
    const target = $(href);
    if (!target) return;
    e.preventDefault();
    closeDrawer();
    play007Transition(cleanLabel || href.slice(1), () => {
      const top = target.getBoundingClientRect().top + scrollY;
      lenis ? lenis.scrollTo(top, { immediate: true }) : window.scrollTo(0, top);
    }, true);
    return;
  }

  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin) return;

  const normPath = (p) => p.replace(/\/index\.html$/, '/').replace(/\.html$/, '').replace(/\/+$/, '') || '/';
  const samePath = normPath(url.pathname) === normPath(location.pathname);

  e.preventDefault();
  closeDrawer();

  if (samePath) {
    play007Transition(cleanLabel || 'Top', () => {
      const target = url.hash ? $(url.hash) : null;
      const top = target ? target.getBoundingClientRect().top + scrollY : 0;
      lenis ? lenis.scrollTo(top, { immediate: true }) : window.scrollTo(0, top);
    }, true);
    return;
  }

  play007Transition(cleanLabel, () => { location.href = url.href; }, false);
});

/* ---------- top bar: locked top + scroll progress ---------- */
const bar = $('#bar'), progress = $('.progress');
const onScroll = () => {
  const y = scrollY, max = document.documentElement.scrollHeight - innerHeight;
  progress.style.transform = `scaleX(${max > 0 ? Math.min(1, Math.max(0, y / max)) : 0})`;
};
addEventListener('scroll', onScroll, { passive: true });
onScroll();

/* ---------- drawer ---------- */
const drawer = $('#drawer'), menuBtn = $('#menuBtn');
function openDrawer() { drawer.classList.add('is-open'); menuBtn.setAttribute('aria-expanded', 'true'); lenis?.stop(); $('#menuClose').focus(); }
function closeDrawer() { if (!drawer.classList.contains('is-open')) return; drawer.classList.remove('is-open'); menuBtn.setAttribute('aria-expanded', 'false'); lenis?.start(); }
menuBtn.addEventListener('click', openDrawer);
$('#menuClose').addEventListener('click', () => { closeDrawer(); menuBtn.focus(); });

/* ---------- Live London Chronometer (Europe/London GMT/BST + 007 Watch) ---------- */
const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
const tzFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', timeZoneName: 'short' });
const dateFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: '2-digit', month: 'short' });
const partsFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

const watchH = $('#watchHour'), watchM = $('#watchMin'), watchS = $('#watchSec');
let lastSecKey = '', watchRaf = 0, clockTimer = 0;

const updateDigital = (now) => {
  const t = fmt.format(now);
  if (t === lastSecKey) return;
  lastSecKey = t;
  const tz = tzFmt.formatToParts(now).find((p) => p.type === 'timeZoneName')?.value || 'GMT';
  const d = dateFmt.format(now).replace(',', '').toUpperCase();
  $$('[data-clock]').forEach((el) => (el.textContent = t));
  $$('[data-clock-short]').forEach((el) => (el.textContent = `London ${t.slice(0, 5)} ${tz}`));
  $$('[data-clock-long]').forEach((el) => (el.textContent = `London, UK · ${t} ${tz}`));
  $$('[data-tz]').forEach((el) => (el.textContent = tz === 'GMT' ? 'GMT' : 'BST'));
  $$('[data-london-date]').forEach((el) => (el.textContent = `${d} · ${tz}`));
};

const updateWatchHands = (now) => {
  if (!watchH || !watchM || !watchS) return;
  const parts = Object.fromEntries(partsFmt.formatToParts(now).map((p) => [p.type, +p.value]));
  const hr = (parts.hour || 0) % 12;
  const mn = parts.minute || 0;
  const sc = (parts.second || 0) + (reduced ? 0 : now.getMilliseconds() / 1000);
  const sDeg = sc * 6;
  const mDeg = (mn + sc / 60) * 6;
  const hDeg = (hr + mn / 60 + sc / 3600) * 30;
  watchH.setAttribute('transform', `rotate(${hDeg.toFixed(2)} 100 100)`);
  watchM.setAttribute('transform', `rotate(${mDeg.toFixed(2)} 100 100)`);
  watchS.setAttribute('transform', `rotate(${sDeg.toFixed(2)} 100 100)`);
};

const startClock = () => {
  const now = new Date();
  updateDigital(now);
  updateWatchHands(now);
  clearInterval(clockTimer);
  cancelAnimationFrame(watchRaf);
  if (reduced || !watchS) {
    clockTimer = setInterval(() => { const n = new Date(); updateDigital(n); updateWatchHands(n); }, 1000);
  } else {
    const loop = () => {
      if (!document.hidden) {
        const n = new Date();
        updateDigital(n);
        updateWatchHands(n);
      }
      watchRaf = requestAnimationFrame(loop);
    };
    watchRaf = requestAnimationFrame(loop);
  }
};
const stopClock = () => { clearInterval(clockTimer); cancelAnimationFrame(watchRaf); };
startClock();
document.addEventListener('visibilitychange', () => (document.hidden ? stopClock() : startClock()));
addEventListener('pagehide', stopClock);
$$('[data-year]').forEach((el) => (el.textContent = new Date().getFullYear()));

/* ---------- ESC: close layer → else toggle MI6 effects ---------- */
const fx = initEffects();
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (modalOpen()) { closeModal(); return; }
  if (drawer.classList.contains('is-open')) { closeDrawer(); menuBtn.focus(); return; }
  if (e.target.matches?.('input, select, textarea')) { e.target.blur(); return; }
  fx.toggle();
});

/* ---------- split headings into masked words ---------- */
function split(el) {
  const walk = (node) => {
    [...node.childNodes].forEach((n) => {
      if (n.nodeType === 3) {
        const frag = document.createDocumentFragment();
        n.textContent.split(/(\s+)/).forEach((w) => {
          if (!w) return;
          if (/^\s+$/.test(w)) { frag.append(' '); return; }
          const o = document.createElement('span'); o.className = 'mask'; o.style.display = 'inline-block'; o.style.verticalAlign = 'top';
          const i = document.createElement('span'); i.textContent = w; o.append(i); frag.append(o);
        });
        n.replaceWith(frag);
      } else if (n.nodeType === 1 && n.tagName !== 'BR') walk(n);
    });
  };
  walk(el);
  return $$('.mask > span', el);
}

/* ---------- hero intro + background stage ---------- */
async function hero() {
  if (!$('#slides')) return;
  const films = await loadJSON('/data/films.json').catch(() => []);
  const ids = ['skyfall', 'casino-royale', 'spectre', 'no-time-to-die', 'quantum-of-solace', 'knives-out', 'queer', 'dragon-tattoo'];
  const slides = ids.map((id) => films.find((f) => f.id === id)).filter((f) => f?.poster);
  const host = $('#slides');
  host.innerHTML = slides.map((f, i) => `<img class="slide${i === 0 ? ' is-on' : ''}" src="${f.poster}" alt="" ${i ? 'loading="lazy"' : ''} decoding="async">`).join('');
  const els = $$('.slide', host); let k = 0;
  if (els.length > 1 && !reduced) setInterval(() => { els[k].classList.remove('is-on'); k = (k + 1) % els.length; els[k].classList.add('is-on'); }, 4800);
  // silent atmospheric reel, loaded after first paint so LCP stays on the portrait
  const v = $('#reel');
  const startReel = () => { if (!v.dataset.src || reduced || navigator.connection?.saveData || innerWidth < 760) return; v.src = v.dataset.src; v.play().catch(() => {}); };
  ('requestIdleCallback' in window ? requestIdleCallback : setTimeout)(startReel, { timeout: 2500 });

  const words = $$('#hero-title .mask > span');
  const cutout = $('.hero__cutout-stage');
  const rim = $('.hero__rim');
  const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
  tl.from(words, { yPercent: 110, duration: 1.5, stagger: .12, delay: .15 })
    .from(cutout, { opacity: 0, y: 44, scale: .94, rotateX: 5, duration: 1.6, ease: 'expo.out' }, .05)
    .from(rim, { opacity: 0, scale: .8, duration: 1.9, ease: 'power3.out' }, .1)
    .from('.hero__kicker > *, .hero__foot > *, .hero__ctas > *', { opacity: 0, y: 20, duration: 1.1, stagger: .06 }, .65)
    .from('.bar', { opacity: 0, duration: 1 }, .45);

  // Subtle weighted ambient 3D depth float (classy, no mouse-cursor tracking)
  if (!reduced && cutout) {
    gsap.to(cutout, {
      y: -8, rotateY: -1.5, rotateX: 1,
      duration: 4.8, repeat: -1, yoyo: true, ease: 'sine.inOut', delay: 1.7,
    });
  }
  gsap.to('.hero__portrait', { yPercent: -8, scale: 1.03, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });
  if (rim) gsap.to(rim, { yPercent: -14, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });
  gsap.to('.hero__copy', { yPercent: -18, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });
  gsap.to('.stage', { yPercent: 18, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });
}

/* ---------- section choreography ---------- */
function choreography() {
  $$('[data-split]').forEach((el) => {
    const w = split(el);
    gsap.from(w, { yPercent: 110, duration: 1.3, ease: 'expo.out', stagger: .06, scrollTrigger: { trigger: el, start: 'top 85%' } });
  });
  // generic reveals (CSS transitions, batched)
  const rio = new IntersectionObserver((ents) => ents.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('is-in'); rio.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px' });
  const observeReveals = () => $$('[data-reveal]:not(.is-in)').forEach((el, i) => { el.style.transitionDelay = `${(i % 6) * 60}ms`; rio.observe(el); });
  observeReveals(); new MutationObserver(observeReveals).observe(document.body, { childList: true, subtree: true });

  // counters
  $$('[data-count]').forEach((el) => {
    const end = parseFloat(el.dataset.count), dec = +el.dataset.decimals || 0, o = { v: 0 };
    ST.create({ trigger: el, start: 'top 90%', once: true, onEnter: () => gsap.to(o, { v: end, duration: 2, ease: 'power3.out', onUpdate: () => (el.textContent = o.v.toFixed(dec)) }) });
  });
  // parallax media
  $$('[data-parallax]').forEach((el) => {
    if (el.closest('.hero')) return;
    gsap.fromTo(el, { yPercent: -(+el.dataset.parallax) }, { yPercent: +el.dataset.parallax, ease: 'none', scrollTrigger: { trigger: el.parentElement, start: 'top bottom', end: 'bottom top', scrub: true } });
  });
  $$('.chapter__media img').forEach((img) => gsap.fromTo(img, { scale: 1.15 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: img, start: 'top bottom', end: 'bottom top', scrub: true } }));
  // kinetic back-writing: scroll-linked drift
  $$('.backwrite .track, .backwrite:not(:has(.track))').forEach((el) => {
    const dir = +(el.dataset.marquee || 1) || 1;
    gsap.fromTo(el, { xPercent: dir > 0 ? 0 : -25 }, { xPercent: dir > 0 ? -25 : 0, ease: 'none', scrollTrigger: { trigger: el.closest('section, footer'), start: 'top bottom', end: 'bottom top', scrub: 1 } });
  });

  // 007 missions — pinned horizontal dossier on desktop, swipe on touch/mobile
  if (!$('#missionTrack')) return;
  const mm = gsap.matchMedia();
  mm.add('(min-width: 761px)', () => {
    const track = $('#missionTrack'); const wrap = $('#missions');
    const dist = () => track.scrollWidth - wrap.clientWidth;
    const tw = gsap.to(track, { x: () => -dist(), ease: 'none', scrollTrigger: { trigger: wrap, start: 'center center', end: () => `+=${dist()}`, pin: true, scrub: 1, invalidateOnRefresh: true, anticipatePin: 1 } });
    $$('.mission', track).forEach((m) => gsap.from(m.querySelector('.mission__body'), { opacity: .2, x: 60, ease: 'none', scrollTrigger: { trigger: m, containerAnimation: tw, start: 'left 95%', end: 'left 40%', scrub: true } }));
  });
  mm.add('(max-width: 760px)', () => {
    const t = $('#missionTrack'); t.style.overflowX = 'auto'; t.style.scrollSnapType = 'x mandatory'; t.style.paddingBottom = '12px';
    $$('.mission', t).forEach((m) => (m.style.scrollSnapAlign = 'start'));
    return () => { t.removeAttribute('style'); };
  });
}

/* ---------- boot ---------- */
// Legacy single-page anchors (/#about etc.) → dedicated routes (#movies stays on Home to smooth-scroll to the Movies section)
const LEGACY = { '#section-007': '/007', '#about': '/about', '#faq': '/about#faq', '#archive': '/pictures', '#pictures': '/pictures', '#fan-club': '/fan-club', '#desk': '/upcomings' };
if (location.pathname === '/' && LEGACY[location.hash]) location.replace(LEGACY[location.hash]);
if (location.pathname === '/archive' || location.pathname === '/archive.html') location.replace('/pictures');

/* ---------- Lightweight visitor traffic beacon & footer newsletter ---------- */
function trackVisit() {
  try {
    if (location.pathname.startsWith('/admin')) return;
    let sid = sessionStorage.getItem('dc-sid');
    if (!sid) {
      sid = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      sessionStorage.setItem('dc-sid', sid);
    }
    const qs = new URLSearchParams(location.search);
    const body = JSON.stringify({
      path: location.pathname || '/',
      referrer: document.referrer || '',
      utmSource: qs.get('utm_source') || '',
      utmMedium: qs.get('utm_medium') || '',
      utmCampaign: qs.get('utm_campaign') || '',
      sid,
    });
    if (navigator.sendBeacon) {
      navigator.sendBeacon('/api/track', new Blob([body], { type: 'application/json' }));
    } else {
      fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
    }
  } catch {}
}

function initNewsletter() {
  const form = $('#newsletterForm'); if (!form) return;
  const statusEl = $('#nlStatus'); const btn = $('#nlBtn');
  const setStatus = (msg, err) => { if (!statusEl) return; statusEl.textContent = msg; statusEl.style.color = err ? '#ff6b70' : '#C8A86B'; };
  const setLabel = (t) => { const s = btn?.querySelector('.cta__roll span'); if (s) s.textContent = t; else if (btn) btn.textContent = t; };
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); setStatus('');
    const name = ($('#nl-name')?.value || '').trim();
    const email = ($('#nl-email')?.value || '').trim();
    const company = (form.querySelector('[name="company"]')?.value || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      setStatus('Enter a valid email address.', true); $('#nl-email')?.focus(); return;
    }
    if (btn) btn.disabled = true; setLabel('Sending…');
    try {
      const r = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ name, email, company, source: location.pathname || '/' }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.ok === false) throw new Error(j.error || `HTTP ${r.status}`);
      form.reset();
      setStatus(j.delivered ? 'Subscribed — check your inbox for confirmation.' : 'Subscribed — added to the dispatch list.');
    } catch (err) {
      setStatus(err.message || 'Could not subscribe right now.', true);
    } finally {
      if (btn) btn.disabled = false; setLabel('Subscribe');
    }
  });
}

const page = document.body.dataset.page;
trackVisit();
await Promise.all([hero(), initFilms().catch((e) => console.warn('films', e))]);
choreography();
if ($('#masonry')) initArchive().catch((e) => console.warn('archive', e));
if ($('#heritageList') || $('#sceneFrames') || $('[data-editorial-photo]')) initBond007();
initFanClub();
initNewsletter();
addEventListener('load', () => ST.refresh());
if (location.hash && $(location.hash)) setTimeout(() => scrollTo(location.hash), 500);
if (page === 'movies') { const q = new URLSearchParams(location.search).get('q'); const s = $('#filmSearch'); if (q && s) { s.value = q; s.dispatchEvent(new Event('input')); } }
