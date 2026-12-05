import { $, $$, esc, loadJSON, openModal, ytEmbed } from './core.js';

const CATS = [
  ['all', 'All'],
  ['007', '007 Era'],
  ['blanc', 'Benoit Blanc'],
  ['prestige', 'Prestige & Drama'],
  ['action', 'Action & Thriller'],
  ['early', 'Early Career'],
];

const TOP10 = [
  'skyfall',
  'casino-royale',
  'knives-out',
  'dragon-tattoo',
  'no-time-to-die',
  'queer',
  'glass-onion',
  'wake-up-dead-man',
  'logan-lucky',
  'road-to-perdition',
];

const SELECTED = ['skyfall', 'casino-royale', 'no-time-to-die', 'knives-out', 'queer'];

let films = [], byId = new Map();

const posterHTML = (f, cls = '', eager = false) => f.poster
  ? `<img src="${f.poster}" alt="${esc(f.title)} ${f.year} Daniel Craig official movie poster" width="1000" height="1500" loading="${eager ? 'eager' : 'lazy'}" decoding="async" class="${cls}" data-ph-title="${esc(f.title)}" data-ph-year="${f.yearLabel || f.year}">`
  : `<div class="film__ph"><span class="meta">${f.yearLabel || f.year}</span><b>${esc(f.title)}</b><span class="meta">${esc(f.status || f.role)}</span></div>`;

const folderCard = (f, rank = null, eager = false) => {
  const rankStr = rank ? `NO. ${String(rank).padStart(2, '0')}` : null;
  const tabLeft = rankStr || String(f.yearLabel || f.year);
  const tabRight = rankStr
    ? String(f.year)
    : (f.cats.includes('007') ? '007 ERA' : f.cats.includes('blanc') ? 'BLANC' : esc(f.genre));
  const dirShort = f.director && f.director !== 'TBA' ? f.director.replace(/ \(segment\)/, '') : '';
  return `
    <button class="folder${rank ? ' folder--ranked' : ''}" data-film="${f.id}"${rank ? ` data-rank="${rank}"` : ''} data-cats="${f.cats.join(' ')}" data-q="${esc(`${f.title} ${f.role} ${f.director} ${f.genre} ${f.year}`.toLowerCase())}" aria-label="Open dossier for ${esc(f.title)} (${f.year})">
      <span class="folder__tab">
        <span class="folder__tab-badge num">${tabLeft}</span>
        <span class="folder__tab-tag num">${tabRight}</span>
      </span>
      <span class="folder__body">
        <span class="folder__back" aria-hidden="true"></span>
        <span class="folder__sheet" aria-hidden="true">
          <span class="folder__sheet-kicker">${dirShort ? `DIR. ${esc(dirShort).toUpperCase()}` : 'FILM DOSSIER'}</span>
          <span class="folder__sheet-role">${esc(f.role)}</span>
          <span class="folder__sheet-lines"><i></i><i></i></span>
        </span>
        <span class="folder__flap">
          ${posterHTML(f, '', eager)}
          <span class="folder__sheen" aria-hidden="true"></span>
          <span class="folder__hint" aria-hidden="true">Open Dossier &amp; Trailer</span>
        </span>
      </span>
      <span class="folder__foot">
        <strong class="folder__title">${esc(f.title)}</strong>
        <span class="folder__sub">${dirShort ? `Dir. ${esc(dirShort)}` : esc(f.genre)} · ${esc(f.role)}</span>
      </span>
    </button>`;
};

export async function initFilms() {
  films = await loadJSON('/data/films.json');
  byId = new Map(films.map((f) => [f.id, f]));
  renderWork();
  renderTop10();
  renderCatalog();
  fillFavSelect();

  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-film]');
    if (!t) return;
    e.preventDefault();
    if (t.classList.contains('folder')) {
      t.classList.add('is-pulling');
      setTimeout(() => {
        openFilm(t.dataset.film, t.dataset.rank ? +t.dataset.rank : null);
        setTimeout(() => t.classList.remove('is-pulling'), 360);
      }, 170);
    } else {
      openFilm(t.dataset.film);
    }
  });

  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-film][role="button"]')) {
      e.preventDefault();
      openFilm(e.target.dataset.film);
    }
  });

  return films;
}

export const getFilms = () => films;

/* ---------- Home: selected work ---------- */
function renderWork() {
  const list = $('#workList'); if (!list) return;
  const eraFor = (f) => (f.cats.includes('007') ? '007 Era' : f.cats.includes('blanc') ? 'Mystery' : 'Prestige Drama');
  list.innerHTML = SELECTED.map((id) => byId.get(id)).filter(Boolean).map((f, i) => `
    <button class="work__row" data-film="${f.id}" data-reveal aria-label="${esc(f.title)}, open dossier">
      <span class="n meta num">${String(i + 1).padStart(2, '0')}</span>
      <span class="work__poster">${posterHTML(f)}</span>
      <span class="work__title-wrap">
        <span class="t">${esc(f.title)}</span>
        <span class="work__dir meta">Dir. ${esc(f.director)}</span>
      </span>
      <span class="r">${esc(f.role)} <span class="work__era${f.cats.includes('007') ? ' work__era--007' : ''}">· ${eraFor(f)}</span></span>
      <span class="y num">${f.year}</span>
    </button>`).join('');
}

/* ---------- Movies: Top 10 ranked poster folders ---------- */
function renderTop10() {
  const host = $('#top10Grid'); if (!host) return;
  host.innerHTML = TOP10.map((id, i) => {
    const f = byId.get(id);
    return f ? folderCard(f, i + 1, i < 5) : '';
  }).join('');
}

/* ---------- Movies: complete filmography poster folders ---------- */
function renderCatalog() {
  const cat = $('#catalog'); if (!cat) return;
  const released = films
    .filter((f) => !f.cats.includes('upcoming'))
    .sort((a, b) => b.year - a.year || a.title.localeCompare(b.title));

  cat.innerHTML = released.map((f, i) => folderCard(f, null, i < 5)).join('');

  const pills = $('#filmFilters');
  pills.innerHTML = CATS.map(([k, label]) => {
    const n = k === 'all' ? released.length : released.filter((f) => f.cats.includes(k)).length;
    return `<button class="wfilter" data-cat="${k}" aria-pressed="${k === 'all'}">${esc(label)}<sup class="num">${n}</sup></button>`;
  }).join('');

  let active = 'all', q = '';
  const apply = () => {
    let shown = 0;
    $$('.folder', cat).forEach((el) => {
      const ok = (active === 'all' || el.dataset.cats.split(' ').includes(active)) && (!q || el.dataset.q.includes(q));
      el.classList.toggle('is-hidden', !ok);
      if (ok) shown++;
    });
    const countEl = $('#filmCount');
    if (countEl) countEl.textContent = `Showing ${shown} of ${released.length} Films`;
    $('#filmEmpty').hidden = shown > 0;
    window.ScrollTrigger?.refresh();
  };

  pills.addEventListener('click', (e) => {
    const b = e.target.closest('.wfilter'); if (!b) return;
    active = b.dataset.cat;
    $$('.wfilter', pills).forEach((p) => p.setAttribute('aria-pressed', p === b));
    apply();
    window.gsap?.from($$('.folder:not(.is-hidden)', cat).slice(0, 15), {
      opacity: 0, y: 24, duration: .55, stagger: .025, ease: 'power3.out', clearProps: 'transform,opacity',
    });
  });

  $('#filmSearch')?.addEventListener('input', (e) => {
    q = e.target.value.trim().toLowerCase();
    apply();
  });

  apply();
}

function fillFavSelect() {
  const s = $('#f-film'); if (!s) return;
  s.insertAdjacentHTML('beforeend', [...films].filter((f) => !f.cats.includes('upcoming')).sort((a, b) => b.year - a.year)
    .map((f) => `<option value="${esc(f.title)}">${esc(f.title)} (${f.year})</option>`).join(''));
}

/* ---------- pull-out film dossier modal ---------- */
export function openFilm(id, explicitRank = null) {
  const f = byId.get(id); if (!f) return;
  const m = $('#filmModal');
  const player = $('#fmPlayer');
  const rankIdx = explicitRank || (TOP10.indexOf(f.id) >= 0 ? TOP10.indexOf(f.id) + 1 : null);

  if (f.trailer) {
    player.innerHTML = `<iframe src="${ytEmbed(f.trailer)}" title="${esc(f.title)} official trailer" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
  } else {
    player.innerHTML = `<div class="player__ph" style="background-image:url('${f.poster || '/assets/media/reel.jpg'}')"><div><p class="meta meta--caps">${f.cats.includes('upcoming') ? 'trailer not yet released' : 'official trailer archive'}</p>
      <p class="h3" style="margin:14px 0">${esc(f.title)}</p>
      <a class="cta cta--white cta--sm" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=${encodeURIComponent(f.title + ' ' + f.year + ' official trailer')}"><span class="cta__roll"><span>Watch on YouTube</span></span></a></div></div>`;
  }

  const poster = $('#fmPoster');
  if (f.poster) {
    poster.src = f.poster;
    poster.alt = `${f.title} (${f.year}) poster`;
    poster.parentElement.hidden = false;
  } else {
    poster.parentElement.hidden = true;
  }

  const kickerParts = [
    rankIdx ? `TOP 10 · NO. ${String(rankIdx).padStart(2, '0')}` : 'ARCHIVAL DOSSIER',
    f.yearLabel || f.year,
    f.genre,
    f.runtime ? `${f.runtime} min` : null,
  ].filter(Boolean);
  $('#fmKicker').textContent = kickerParts.join(' · ');

  $('#fmTitle').textContent = f.title;
  const yearEl = $('#fmYear');
  if (yearEl) yearEl.textContent = f.yearLabel || f.year;
  const dirEl = $('#fmDirector');
  if (dirEl) dirEl.textContent = f.director || 'TBA';
  const roleEl = $('#fmRole');
  if (roleEl) roleEl.textContent = f.role || 'Lead';

  $('#fmSynopsis').textContent = f.synopsis;
  const hlWrap = $('#fmHlWrap');
  if (f.highlights) {
    $('#fmHighlights').textContent = f.highlights;
    if (hlWrap) hlWrap.hidden = false;
  } else if (hlWrap) {
    hlWrap.hidden = true;
  }

  $('#fmDossier').innerHTML = [
    ['Director', f.director || 'TBA'],
    ['Role', f.role || 'Lead'],
    ['Release', f.yearLabel || f.year],
    ['Genre', f.genre],
    f.runtime ? ['Runtime', `${f.runtime} min`] : null,
    rankIdx ? ['Ranking', `No. ${String(rankIdx).padStart(2, '0')} of 10`] : null,
    f.status ? ['Status', f.status] : null,
  ].filter(Boolean).map(([k, v]) => `<dt>${k}</dt><dd>${esc(String(v))}</dd>`).join('');

  if (!m.dataset.bound) {
    m.dataset.bound = 1;
    m.addEventListener('modal:close', () => {
      player.innerHTML = '';
    });
  }

  openModal(m);

  // Pull-out dossier physical slide animation
  const box = $('.dossier-sheet', m);
  if (box && window.gsap) {
    window.gsap.fromTo(box,
      { y: 64, scale: .95, opacity: 0 },
      { y: 0, scale: 1, opacity: 1, duration: .52, ease: 'power4.out', clearProps: 'transform,opacity' },
    );
  }
}
