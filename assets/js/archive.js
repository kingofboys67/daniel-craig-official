import { $, $$, esc, loadJSON, openModal, ytEmbed } from './core.js';

export const ENVS = [
  '007 Era',
  'Red Carpet',
  'Editorial Portraits',
  'On Set',
  'Theatre',
  'Early Career',
];
const BATCH = 36;

export async function initArchive() {
  const photos = await loadJSON('/data/photos.json').catch(() => []);
  if ($('#masonry')) initPhotos(photos);
  if ($('#vgrid')) {
    const videos = await loadJSON('/data/videos.json').catch(() => []);
    initVideos(videos);
    initTabs();
  }
}

function initTabs() {
  const tabs = [$('#tabPhotos'), $('#tabVideos')].filter(Boolean);
  if (tabs.length < 2) return;
  tabs.forEach((t) => t.addEventListener('click', () => {
    tabs.forEach((x) => x.setAttribute('aria-selected', x === t));
    $('#photoPanel').hidden = t.id !== 'tabPhotos';
    $('#videoPanel').hidden = t.id !== 'tabVideos';
    window.ScrollTrigger?.refresh();
  }));
}

/* ---------------- pictures gallery ---------------- */
function initPhotos(photos) {
  const totalEl = $('#photoTotal');
  if (totalEl) totalEl.textContent = photos.length;

  const pills = $('#photoFilters');
  const count = (env) => photos.filter((p) => p.env === env).length;
  pills.innerHTML = `<button class="pill" data-env="all" aria-pressed="true">All<sup>${photos.length}</sup></button>` +
    ENVS.map((e) => {
      const n = count(e);
      return `<button class="pill" data-env="${esc(e)}" aria-pressed="false"${n ? '' : ' disabled style="opacity:.35"'}>${esc(e)}<sup>${n}</sup></button>`;
    }).join('');

  const grid = $('#masonry');
  const more = $('#photoMore');
  let list = photos, shown = 0;

  const card = (p, i) => `
    <figure class="ph" data-i="${i}" tabindex="0" role="button" aria-label="Open Daniel Craig picture ${i + 1}">
      <img src="${p.src}" alt="${esc(p.title ? `${p.title} Daniel Craig ${p.env || ''}`.trim() : `Daniel Craig ${p.env || '4K Portrait'}`)}" width="${p.w}" height="${p.h}" loading="${i < 8 ? 'eager' : 'lazy'}" decoding="async">
    </figure>`;

  const renderMore = () => {
    const next = list.slice(shown, shown + BATCH);
    grid.insertAdjacentHTML('beforeend', next.map((p, k) => card(p, shown + k)).join(''));
    shown += next.length;
    $$('img:not([data-bound])', grid).forEach((img) => {
      img.dataset.bound = 1;
      const done = () => img.classList.add('is-loaded');
      img.complete && img.naturalWidth ? done() : img.addEventListener('load', done, { once: true });
    });
    const shownEl = $('#photoShown');
    if (shownEl) shownEl.textContent = `${shown} / ${list.length}`;
    if (more) more.hidden = shown >= list.length;
    window.ScrollTrigger?.refresh();
  };

  const reset = (env) => {
    list = env === 'all' ? photos : photos.filter((p) => p.env === env);
    grid.innerHTML = '';
    shown = 0;
    renderMore();
  };

  if (more) more.addEventListener('click', renderMore);
  pills.addEventListener('click', (e) => {
    const b = e.target.closest('.pill'); if (!b || b.disabled) return;
    $$('.pill', pills).forEach((p) => p.setAttribute('aria-pressed', p === b));
    reset(b.dataset.env);
  });
  reset('all');

  // full-screen lightbox (zero source credits or attribution captions)
  const lb = $('#lightbox'), img = $('#lbImg'), cap = $('#lbCap');
  let idx = 0;
  const show = (i) => {
    idx = (i + list.length) % list.length;
    const p = list[idx];
    img.src = p.src;
    img.alt = p.title || 'Daniel Craig';
    if (cap) cap.innerHTML = `<span class="num">${idx + 1} / ${list.length}</span> · ${esc(p.env)}`;
  };
  const open = (fig) => { show(+fig.dataset.i); openModal(lb); };
  grid.addEventListener('click', (e) => { const f = e.target.closest('.ph'); if (f) open(f); });
  grid.addEventListener('keydown', (e) => { const f = e.target.closest('.ph'); if (f && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(f); } });
  $('#lbPrev').addEventListener('click', () => show(idx - 1));
  $('#lbNext').addEventListener('click', () => show(idx + 1));
  document.addEventListener('keydown', (e) => {
    if (!lb.classList.contains('is-open')) return;
    if (e.key === 'ArrowLeft') show(idx - 1);
    if (e.key === 'ArrowRight') show(idx + 1);
  });
  let sx = 0;
  lb.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
  lb.addEventListener('touchend', (e) => { const dx = e.changedTouches[0].clientX - sx; if (Math.abs(dx) > 50) show(idx + (dx < 0 ? 1 : -1)); });
}

/* ---------------- videos ---------------- */
function initVideos(videos) {
  const totalEl = $('#videoTotal');
  if (totalEl) totalEl.textContent = videos.length;
  const cats = [...new Set(videos.map((v) => v.category))];
  const pills = $('#videoFilters'), grid = $('#vgrid');
  if (!pills || !grid) return;
  pills.innerHTML = `<button class="pill" data-cat="all" aria-pressed="true">All<sup>${videos.length}</sup></button>` +
    cats.map((c) => `<button class="pill" data-cat="${esc(c)}" aria-pressed="false">${esc(c)}<sup>${videos.filter((v) => v.category === c).length}</sup></button>`).join('');
  grid.innerHTML = videos.map((v) => `
    <button class="vcard" data-video="${v.id}" data-cat="${esc(v.category)}">
      <span class="vcard__img"><img src="${v.thumb || `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`}" alt="" width="640" height="360" loading="lazy" decoding="async"><span class="play"><i></i></span></span>
      <span class="meta">${esc(v.category)} · ${esc(v.channel)}</span>
      <h3>${esc(v.title)}</h3>
    </button>`).join('');
  pills.addEventListener('click', (e) => {
    const b = e.target.closest('.pill'); if (!b) return;
    $$('.pill', pills).forEach((p) => p.setAttribute('aria-pressed', p === b));
    $$('.vcard', grid).forEach((c) => { c.hidden = b.dataset.cat !== 'all' && c.dataset.cat !== b.dataset.cat; });
    window.ScrollTrigger?.refresh();
  });
  const byId = new Map(videos.map((v) => [v.id, v]));
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-video]'); if (!t) return;
    const v = byId.get(t.dataset.video) || { id: t.dataset.video, title: 'Video', channel: '', category: '' };
    $('#vmPlayer').innerHTML = `<iframe src="${ytEmbed(v.id)}" title="${esc(v.title)}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
    $('#vmTitle').textContent = v.title; $('#vmMeta').textContent = `${v.category} · ${v.channel}`;
    openModal($('#videoModal'));
  });
  $('#videoModal').addEventListener('modal:close', () => { $('#vmPlayer').innerHTML = ''; });
}
