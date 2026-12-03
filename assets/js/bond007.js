import { $, $$, openModal } from './core.js';

export function initBond007() {
  /* ---------- 1. Filterable 25-Film Heritage Index ---------- */
  const filters = $('#eraFilters');
  const list = $('#heritageList');
  if (filters && list) {
    const rows = $$('.heritage-row', list);
    const countEl = $('#eraCount');
    filters.addEventListener('click', (e) => {
      const btn = e.target.closest('.wfilter');
      if (!btn) return;
      const era = btn.dataset.era;
      $$('.wfilter', filters).forEach((p) => p.setAttribute('aria-pressed', p === btn));
      let shown = 0;
      rows.forEach((r) => {
        const ok = era === 'all' || r.dataset.era === era;
        r.classList.toggle('is-hidden', !ok);
        if (ok) shown++;
      });
      if (countEl) countEl.textContent = `Showing ${shown} of ${rows.length} Films`;
      window.ScrollTrigger?.refresh();
    });
  }

  /* ---------- 2. Editorial & Scene Frames Lightbox (007 & About) ---------- */
  const figures = $$('[data-editorial-photo], #sceneFrames .frame-story__media');
  const lb = $('#lightbox'), img = $('#lbImg'), cap = $('#lbCap');
  if (!lb || !img || !figures.length) return;

  const items = figures.map((fig) => {
    const im = $('img', fig);
    const story = fig.closest('.frame-story');
    const title = fig.dataset.editorialPhoto || (story ? $('h3', story)?.textContent?.trim() : '') || im.alt || '';
    return { src: im.getAttribute('src'), alt: im.alt, title };
  });

  let idx = 0;
  const show = (i) => {
    idx = (i + items.length) % items.length;
    const s = items[idx];
    img.src = s.src;
    img.alt = s.alt;
    if (cap) cap.innerHTML = `<span class="num">${idx + 1} / ${items.length}</span> · ${s.title}`;
  };

  figures.forEach((fig, i) => {
    fig.addEventListener('click', () => { show(i); openModal(lb); });
    fig.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); show(i); openModal(lb); }
    });
  });

  $('#lbPrev')?.addEventListener('click', () => { if (lb.classList.contains('is-open')) show(idx - 1); });
  $('#lbNext')?.addEventListener('click', () => { if (lb.classList.contains('is-open')) show(idx + 1); });
  document.addEventListener('keydown', (e) => {
    if (!lb.classList.contains('is-open')) return;
    if (e.key === 'ArrowLeft') show(idx - 1);
    if (e.key === 'ArrowRight') show(idx + 1);
  });
}
