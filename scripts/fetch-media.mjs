#!/usr/bin/env node
/**
 * Daniel Craig — media ingestion & verification pipeline.
 *
 *   node scripts/fetch-media.mjs [--photos] [--posters] [--videos] [--limit=250]
 *
 * Sources
 *  - Wikimedia Commons  (free-licensed photography, recursive category crawl)
 *  - Wikipedia          (film infobox posters via the PageImages API)
 *  - TMDB (optional)    (posters/backdrops/profile images when TMDB_API_KEY is set)
 *  - YouTube            (videos; YouTube Data API when YOUTUBE_API_KEY is set,
 *                        otherwise public search page; every id verified via oEmbed)
 *
 * Guarantees
 *  - unique source URL + unique Commons SHA-1 (no duplicate files)
 *  - environment classification + per-event cluster cap (no repeated backdrops)
 *  - aspect-ratio metadata stored so the gallery reserves space (CLS 0)
 *  - posters downloaded locally so the site has zero third-party 404s
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const MEDIA = path.join(ROOT, 'assets', 'media');
const UA = 'DanielCraigFanSite/1.0 (https://github.com/; media verification script) node-fetch';
const args = new Set(process.argv.slice(2));
const all = !['--photos', '--posters', '--videos'].some((a) => args.has(a));
const LIMIT = Number([...args].find((a) => a.startsWith('--limit='))?.split('=')[1] || 250);
const CLUSTER_CAP = 6; // max photos from the same event / backdrop

await loadEnv();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loadEnv() {
  try {
    const txt = await fs.readFile(path.join(ROOT, '.env'), 'utf8');
    for (const line of txt.split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch {}
}

async function getJSON(url, tries = 6) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA, 'Api-User-Agent': UA } });
      if (r.status === 429) { await sleep(4000 * (i + 1)); continue; }
      if (!r.ok) throw new Error(`${r.status} ${url}`);
      return await r.json();
    } catch (e) { if (i === tries - 1) throw e; await sleep(1500); }
  }
  throw new Error(`rate limited ${url}`);
}

async function download(url, dest) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA } });
    if (r.status === 429) { await sleep(3000 * (i + 1)); continue; }
    if (!r.ok) throw new Error(`${r.status} ${url}`);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 2000) throw new Error(`tiny file ${url}`);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, buf);
    return buf.length;
  }
  throw new Error(`rate limited ${url}`);
}

const strip = (html = '') => String(html).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

/* ------------------------------------------------------------------ */
/* 1. PHOTOS — Wikimedia Commons                                        */
/* ------------------------------------------------------------------ */
const ENV_RULES = [
  ['Press Junkets & Festivals', /\b(festival|berlinale|cannes|venice|venezia|tiff|toronto|comic.?con|photocall|press conference|junket|mostra|lido|mff|pardo|locarno|nyff|panel)\b/i],
  ['Royal Honors & Ceremonies', /\b(royal navy|navy|commander|investiture|buckingham|honou?ra?ry|cmg|queen|prince|olympic|united nations|secretary-general|unmas)\b/i],
  ['Red Carpet & Premieres', /\b(premiere|première|avp|carpet|awards?|bafta|oscars?|golden globes?|gala|arrivals?|AA)\b/i],
  ['Broadway & Theatre', /\b(broadway|theatre|theater|macbeth|othello|betrayal|steady rain|everyman)\b/i],
  ['On-Set & Behind the Scenes', /\b(on set|filming|film set|shoot|shooting|location|behind the scenes|making of)\b/i],
  ['Candid & Street Style', /\b(street|candid|airport|walking|yacht|fc game|match|stadium|signing|autograph)\b/i],
  ['007 Iconography', /\b(bond|007|aston martin|db5|db10|skyfall|spectre|quantum|casino royale|no time to die|omega|seamaster)\b/i],
];
const BLOCK_TITLES = /(street circus|busker|mccallum|brady national|vietnam cinema|wax|tussaud|figura de cera|signature|caricature|statue)/i;

function classify(title, cats, year, fallback) {
  const t = title.replace(/^File:/, '').replace(/[_]/g, ' ');
  for (const [env, re] of ENV_RULES) if (re.test(t)) return env;
  if (year && year < 2006 && !fallback) return 'Vintage & Early Career (1990s–2000s)';
  if (fallback) return fallback;
  const c = cats.join(' ');
  for (const [env, re] of ENV_RULES) if (re.test(c)) return env;
  return 'Editorial & Magazine Portraits';
}

// Craig-era context categories (locations, cars, watches, premieres) — capped per category.
const EXTRA_CATEGORIES = [
  ['Category:Skyfall (film)', 1, 18, 'On-Set & Behind the Scenes'],
  ['Category:No Time to Die', 0, 20, 'On-Set & Behind the Scenes'],
  ['Category:Casino Royale (2006 film)', 1, 18, 'On-Set & Behind the Scenes'],
  ['Category:Quantum of Solace (film)', 1, 10, 'On-Set & Behind the Scenes'],
  ['Category:Spectre (film)', 1, 10, 'On-Set & Behind the Scenes'],
  ['Category:Glass Onion: A Knives Out Mystery', 1, 10, 'On-Set & Behind the Scenes'],
  ['Category:Knives Out (film)', 1, 4, 'On-Set & Behind the Scenes'],
  ['Category:Everyman Theatre, Liverpool', 0, 4, 'Broadway & Theatre'],
  ['Category:Aston Martin DB5', 1, 8, '007 Iconography'],
  ['Category:Bond in Motion', 1, 8, '007 Iconography'],
  ['Category:Omega Seamaster', 0, 6, '007 Iconography'],
];

function clusterKey(title) {
  // Normalise filename into an "event signature": drop numbering, dates, crops.
  return title.replace(/^File:/, '').replace(/\.[a-z]+$/i, '')
    .replace(/\(cropped\)|cropped|crop|\d{2,}|[-_,.()]/gi, ' ')
    .replace(/\b(daniel|craig|and|the|in|at|of)\b/gi, ' ')
    .replace(/\s+/g, ' ').trim().toLowerCase().split(' ').slice(0, 4).join(' ');
}

async function commonsCategoryFiles(root, maxDepth = 2) {
  const seenCats = new Set(); const files = new Map();
  const queue = [[root, 0]];
  while (queue.length) {
    const [cat, depth] = queue.shift();
    if (seenCats.has(cat)) continue; seenCats.add(cat);
    let cont = '';
    do {
      const u = `https://commons.wikimedia.org/w/api.php?action=query&format=json&list=categorymembers&cmtitle=${encodeURIComponent(cat)}&cmlimit=500&cmtype=file|subcat${cont}`;
      const j = await getJSON(u);
      for (const m of j.query.categorymembers) {
        if (m.ns === 6 && /\.(jpe?g|png|webp)$/i.test(m.title)) files.set(m.title, cat);
        if (m.ns === 14 && depth < maxDepth && !/(signature|caricature|wax|tussaud|statue|logo)/i.test(m.title)) queue.push([m.title, depth + 1]);
      }
      cont = j.continue ? `&cmcontinue=${encodeURIComponent(j.continue.cmcontinue)}` : '';
    } while (cont);
  }
  return files;
}

async function commonsInfo(titles) {
  const out = [];
  for (let i = 0; i < titles.length; i += 40) {
    const batch = titles.slice(i, i + 40).join('|');
    const u = `https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo|categories&cllimit=max&iiprop=url|size|sha1|extmetadata|mime&iiurlwidth=960&titles=${encodeURIComponent(batch)}`;
    const j = await getJSON(u).catch(async () => { await sleep(15000); return getJSON(u); });
    for (const p of Object.values(j.query.pages)) if (p.imageinfo) out.push(p);
    await sleep(400);
  }
  return out;
}

async function fetchPhotos() {
  console.log('▸ Commons: crawling categories…');
  const roots = ['Category:Daniel Craig'];
  const files = new Map();
  for (const r of roots) for (const [k, v] of await commonsCategoryFiles(r, 2)) files.set(k, v);
  // Full-text search of the File namespace widens coverage beyond the category tree.
  const SEARCHES = ['"Daniel Craig"', 'Daniel Craig premiere', 'Daniel Craig festival', 'Daniel Craig Bond', 'Daniel Craig Broadway',
    'Daniel Craig Skyfall', 'Daniel Craig Spectre', 'Daniel Craig Berlinale', 'Daniel Craig Venice', 'Daniel Craig Cannes', 'Daniel Craig Toronto',
    'Daniel Craig Knives Out', 'Daniel Craig Queer', 'Daniel Craig No Time to Die', 'Daniel Craig Glass Onion', 'Daniel Craig Comic-Con', 'Daniel Craig Rachel Weisz'];
  for (const q of SEARCHES) {
    let off = 0;
    for (let page = 0; page < 3; page++) {
      const j = await getJSON(`https://commons.wikimedia.org/w/api.php?action=query&format=json&list=search&srnamespace=6&srlimit=500&sroffset=${off}&srsearch=${encodeURIComponent(q + ' filetype:bitmap')}`).catch(() => null);
      const hits = j?.query?.search || [];
      for (const h of hits) if (/daniel[ _-]?craig/i.test(h.title) && /\.(jpe?g|png|webp)$/i.test(h.title)) files.set(h.title, 'search');
      if (!j?.continue) break; off = j.continue.sroffset;
    }
  }
  const craigCount = files.size;
  const extraMeta = new Map(), extraUsed = new Map();
  for (const [cat, depth, cap, env] of EXTRA_CATEGORIES) {
    const f = await commonsCategoryFiles(cat, depth).catch(() => new Map());
    for (const k of f.keys()) if (!files.has(k)) { files.set(k, cat); extraMeta.set(k, { cat, cap, env }); }
  }
  console.log(`  ${craigCount} Daniel Craig files + ${extraMeta.size} context files`);
  const pages = await commonsInfo([...files.keys()]);

  const seenUrl = new Set(), seenSha = new Set(), clusterCount = new Map();
  const photos = [];
  for (const p of pages) {
    const ii = p.imageinfo[0]; const md = ii.extmetadata || {};
    if (!/image\/(jpeg|png|webp)/.test(ii.mime)) continue;
    if (BLOCK_TITLES.test(p.title)) continue;
    if (ii.width < 500 || ii.height < 500) continue;              // resolution floor
    if (seenUrl.has(ii.url) || seenSha.has(ii.sha1)) continue;     // hard dedupe
    const lic = md.LicenseShortName?.value || '';
    if (/fair use|non-free/i.test(lic)) continue;
    const cats = (p.categories || []).map((c) => c.title);
    const dateStr = strip(md.DateTimeOriginal?.value || md.DateTime?.value || '');
    const year = Number((dateStr.match(/(19|20)\d{2}/) || [])[0]) || null;
    const ck = clusterKey(p.title);
    if ((clusterCount.get(ck) || 0) >= CLUSTER_CAP) continue;      // backdrop diversity
    clusterCount.set(ck, (clusterCount.get(ck) || 0) + 1);
    seenUrl.add(ii.url); seenSha.add(ii.sha1);
    const meta = extraMeta.get(p.title);
    if (meta) { const used = extraUsed.get(meta.cat) || 0; if (used >= meta.cap) continue; extraUsed.set(meta.cat, used + 1); }
    const env = classify(p.title, cats, year, meta?.env);
    photos.push({
      id: `wm-${ii.sha1.slice(0, 10)}`,
      src: ii.thumburl || ii.url,
      full: ii.width > 2400 ? ii.thumburl?.replace(/\/\d+px-/, '/2400px-') || ii.url : ii.url,
      w: ii.thumbwidth || ii.width, h: ii.thumbheight || ii.height,
      env, cluster: ck, year,
      title: strip(md.ObjectName?.value) || p.title.replace(/^File:|\.[a-z]+$/gi, ''),
      caption: strip(md.ImageDescription?.value).slice(0, 220),
      credit: strip(md.Artist?.value).slice(0, 80) || 'Wikimedia Commons',
      license: lic, page: ii.descriptionurl, source: 'Wikimedia Commons',
    });
  }
  console.log(`  ${photos.length} verified unique Commons photos`);
  return photos;
}

/* ------------------------------------------------------------------ */
/* 2. POSTERS — Wikipedia PageImages (+ optional TMDB)                  */
/* ------------------------------------------------------------------ */
async function fetchPosters(films) {
  console.log('▸ Wikipedia posters…');
  const withWiki = films.filter((f) => f.wiki);
  for (let i = 0; i < withWiki.length; i += 20) {
    const batch = withWiki.slice(i, i + 20);
    const u = `https://en.wikipedia.org/w/api.php?action=query&format=json&redirects=1&prop=pageimages&pilicense=any&piprop=thumbnail|original&pithumbsize=600&titles=${encodeURIComponent(batch.map((f) => f.wiki).join('|'))}`;
    const j = await getJSON(u);
    const norm = new Map();
    for (const n of j.query.normalized || []) norm.set(n.from, n.to);
    for (const r of j.query.redirects || []) norm.set(r.from, r.to);
    const byTitle = new Map(Object.values(j.query.pages).map((p) => [p.title, p]));
    for (const f of batch) {
      let t = f.wiki; for (let k = 0; k < 3 && norm.has(t); k++) t = norm.get(t);
      const p = byTitle.get(t);
      if (p?.thumbnail?.source) f._posterRemote = p.thumbnail.source.split('?')[0];
    }
  }
  // Fallback: full-text search for the film article when the exact title has no image.
  for (const f of withWiki.filter((x) => !x._posterRemote && !x.poster)) {
    const j = await getJSON(`https://en.wikipedia.org/w/api.php?action=query&format=json&generator=search&gsrlimit=1&gsrsearch=${encodeURIComponent(`${f.title} ${f.year} film`)}&prop=pageimages&pilicense=any&piprop=thumbnail&pithumbsize=600`).catch(() => null);
    const p = j && Object.values(j.query?.pages || {})[0];
    if (p?.thumbnail?.source && new RegExp(f.title.split(/[:&]/)[0].trim().slice(0, 8), 'i').test(p.title)) { f._posterRemote = p.thumbnail.source.split('?')[0]; console.log(`  ↳ ${f.title} via search: ${p.title}`); }
    await sleep(200);
  }
  if (process.env.TMDB_API_KEY) await tmdbPosters(films);
  let ok = 0;
  for (const f of films) {
    if (!f._posterRemote) continue;
    const dest = path.join(MEDIA, 'posters', `${f.id}.jpg`);
    try {
      await fs.access(dest).catch(async () => { await download(f._posterRemote, dest); await sleep(250); });
      f.poster = `/assets/media/posters/${f.id}.jpg`; f.posterSource = f._posterRemote; ok++;
    } catch (e) { console.warn('  ✗ poster', f.id, e.message); }
    delete f._posterRemote;
  }
  console.log(`  ${ok}/${films.length} posters stored locally`);
}

async function tmdbPosters(films) {
  const key = process.env.TMDB_API_KEY;
  for (const f of films.filter((x) => !x._posterRemote)) {
    const j = await getJSON(`https://api.themoviedb.org/3/search/movie?api_key=${key}&query=${encodeURIComponent(f.title)}&year=${f.year}`).catch(() => null);
    const hit = j?.results?.[0];
    if (hit?.poster_path) f._posterRemote = `https://image.tmdb.org/t/p/w500${hit.poster_path}`;
  }
}

/* ------------------------------------------------------------------ */
/* 3. VIDEOS — YouTube (verified by oEmbed = exists + embeddable)       */
/* ------------------------------------------------------------------ */
const VIDEO_QUERIES = [
  ['Interviews', 'Daniel Craig Graham Norton Show'],
  ['Interviews', 'Daniel Craig Late Show Stephen Colbert interview'],
  ['Interviews', 'Daniel Craig Jimmy Kimmel Live interview'],
  ['Interviews', 'Daniel Craig Tonight Show Jimmy Fallon'],
  ['Interviews', 'Daniel Craig Variety Actors on Actors'],
  ['Interviews', 'Daniel Craig Saturday Night Live monologue'],
  ['Interviews', 'Daniel Craig Queer interview Venice Film Festival'],
  ['Interviews', 'Daniel Craig Glass Onion interview Benoit Blanc accent'],
  ['Interviews', 'Daniel Craig Late Late Show James Corden'],
  ['Interviews', 'Daniel Craig BBC interview No Time to Die'],
  ['Interviews', 'Daniel Craig Wake Up Dead Man interview'],
  ['Behind the Scenes & Stunts', 'Being James Bond Daniel Craig documentary'],
  ['Behind the Scenes & Stunts', 'Skyfall behind the scenes featurette'],
  ['Behind the Scenes & Stunts', 'No Time To Die behind the scenes stunts'],
  ['Behind the Scenes & Stunts', 'Spectre Mexico City Day of the Dead behind the scenes'],
  ['Behind the Scenes & Stunts', 'Casino Royale parkour crane chase behind the scenes'],
  ['Behind the Scenes & Stunts', 'Quantum of Solace behind the scenes'],
  ['Behind the Scenes & Stunts', 'No Time To Die Aston Martin DB5 Matera stunt behind the scenes'],
  ['Behind the Scenes & Stunts', 'Daniel Craig farewell speech crew No Time to Die'],
  ['Behind the Scenes & Stunts', 'Knives Out behind the scenes featurette'],
  ['Premieres & Royal Events', 'No Time To Die world premiere Royal Albert Hall'],
  ['Premieres & Royal Events', 'Spectre royal world premiere London'],
  ['Premieres & Royal Events', 'Skyfall royal world premiere Royal Albert Hall'],
  ['Premieres & Royal Events', 'London 2012 Olympics opening ceremony Happy and Glorious James Bond Queen'],
  ['Premieres & Royal Events', 'Glass Onion premiere London Film Festival Daniel Craig'],
  ['Retrospectives & Tributes', 'Daniel Craig James Bond retrospective'],
  ['Retrospectives & Tributes', 'Daniel Craig Bond opening title sequences'],
  ['Retrospectives & Tributes', 'Skyfall Adele official music video'],
  ['Retrospectives & Tributes', 'Billie Eilish No Time To Die official music video'],
  ['Retrospectives & Tributes', 'Sam Smith Writings on the Wall official video'],
  ['Retrospectives & Tributes', 'Chris Cornell You Know My Name Casino Royale'],
  ['Retrospectives & Tributes', 'Daniel Craig Belvedere vodka Taika Waititi commercial'],
  ['Premieres & Royal Events', 'Daniel Craig Hollywood Walk of Fame star ceremony'],
  ['Premieres & Royal Events', 'Daniel Craig honorary Commander Royal Navy'],
  ['Premieres & Royal Events', 'Casino Royale royal world premiere 2006 Leicester Square'],
  ['Interviews', 'Daniel Craig Macbeth Broadway interview'],
  ['Interviews', 'Daniel Craig 60 Minutes interview'],
  ['Behind the Scenes & Stunts', 'Spectre helicopter stunt Mexico City making of'],
  ['Behind the Scenes & Stunts', 'No Time To Die making of featurette Daniel Craig'],
  ['Retrospectives & Tributes', 'Daniel Craig every Bond film tribute'],
  ['Retrospectives & Tributes', 'Spectre official music video Sam Smith'],
];

async function ytSearch(q) {
  for (let i = 0; i < 3; i++) { try { return await ytSearchRaw(q); } catch (e) { console.warn('  ! search retry', q, e.message); await sleep(5000 * (i + 1)); } }
  return [];
}
async function ytSearchRaw(q) {
  const key = process.env.YOUTUBE_API_KEY;
  if (key) {
    const j = await getJSON(`https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=6&q=${encodeURIComponent(q)}&key=${key}`).catch(() => null);
    return (j?.items || []).map((i) => i.id.videoId);
  }
  const r = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&hl=en`, { headers: { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36', 'Accept-Language': 'en', Cookie: 'SOCS=CAI; CONSENT=YES+1' } });
  const html = await r.text();
  const ids = [...html.matchAll(/"videoRenderer":\{"videoId":"([\w-]{11})"/g)].map((m) => m[1]);
  return [...new Set(ids)].slice(0, 8);
}

async function oembed(id) {
  let r; try { r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent('https://www.youtube.com/watch?v=' + id)}`, { headers: { Cookie: 'SOCS=CAI; CONSENT=YES+1' } }); } catch { return null; }
  if (!r.ok) return null; // 401 = embedding disabled, 404 = removed/private
  return r.json();
}

async function resolveVideo(q, seen, must = [], needTrailer = false) {
  const ids = await ytSearch(q);
  for (const id of ids) {
    if (seen.has(id)) continue;
    const meta = await oembed(id);
    if (!meta) continue;
    const t = meta.title.toLowerCase();
    if (must.length && !must.every((w) => t.includes(w))) continue;
    if (/(reaction|reacts|review|explained|fan.?made|concept|parody|ai generated|full movie|ranking|ranked|vs\.?)/i.test(meta.title)) continue;
    if (needTrailer && !/(trailer|teaser)/i.test(meta.title)) continue;
    seen.add(id);
    return { id, title: meta.title, channel: meta.author_name };
  }
  return null;
}

async function fetchVideos(films) {
  console.log('▸ YouTube: resolving & verifying…');
  const seen = new Set(); const videos = [];
  const prev = JSON.parse(await fs.readFile(path.join(DATA, 'videos.json'), 'utf8').catch(() => '[]'));
  const prevByQuery = new Map(prev.filter((v) => v.query).map((v) => [v.query, v]));
  // 1) trailers — reuse + re-verify known ids, search the rest
  for (const f of films.filter((x) => x.trailerQuery)) {
    let v = null;
    if (f.trailer) { const meta = await oembed(f.trailer); if (meta) { v = { id: f.trailer, title: meta.title, channel: meta.author_name }; seen.add(f.trailer); } }
    if (!v) {
      const must = [f.title.split(':')[0].toLowerCase().replace(/&/g, '').split(' ').filter((w) => w.length > 3)[0] || ''];
      v = (await resolveVideo(f.trailerQuery, seen, must.filter(Boolean), true)) || (await resolveVideo(f.trailerQuery, seen, [], true));
      await sleep(1500);
    }
    if (v) { f.trailer = v.id; videos.push({ ...v, category: 'Official Trailers', film: f.id, year: f.year, query: f.trailerQuery }); console.log(`  ✓ ${f.title}: ${v.title}`); }
    else { delete f.trailer; console.log(`  ✗ ${f.title}`); }
  }
  // 2) interviews, BTS, premieres, tributes (all queries; composed below)
  const others = [];
  for (const [category, q] of VIDEO_QUERIES) {
    let v = null; const p = prevByQuery.get(q);
    if (p && !seen.has(p.id) && (await oembed(p.id))) { v = p; seen.add(p.id); }
    if (!v) { v = await resolveVideo(q, seen); await sleep(1500); }
    if (v) { others.push({ id: v.id, title: v.title, channel: v.channel, category, query: q }); console.log(`  ✓ [${category}] ${v.title}`); }
  }
  // Compose 50: priority trailers first, then round-robin across categories, then remaining trailers.
  const PRIORITY = ['casino-royale', 'quantum-of-solace', 'skyfall', 'spectre', 'no-time-to-die', 'knives-out', 'glass-onion', 'wake-up-dead-man', 'queer', 'layer-cake', 'dragon-tattoo', 'munich', 'road-to-perdition', 'logan-lucky', 'defiance', 'golden-compass', 'tintin', 'tomb-raider', 'cowboys-aliens', 'love-is-the-devil'];
  const trailers = PRIORITY.map((id) => videos.find((v) => v.film === id)).filter(Boolean);
  const rest = videos.filter((v) => !trailers.includes(v));
  const groups = {}; for (const o of others) (groups[o.category] ||= []).push(o);
  const rr = []; for (let i = 0; rr.length < others.length; i++) for (const g of Object.values(groups)) if (g[i]) rr.push(g[i]);
  const composed = [...trailers, ...rr, ...rest].slice(0, 50);
  return composed.map((v) => ({ ...v, thumb: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg` }));
}

/* ------------------------------------------------------------------ */
async function main() {
  await fs.mkdir(DATA, { recursive: true });
  const films = JSON.parse(await fs.readFile(path.join(DATA, 'films.src.json'), 'utf8'));
  const prev = JSON.parse(await fs.readFile(path.join(DATA, 'films.json'), 'utf8').catch(() => '[]'));
  const prevById = new Map(prev.map((f) => [f.id, f]));
  for (const f of films) { const p = prevById.get(f.id); if (p) { f.poster ??= p.poster; f.posterSource ??= p.posterSource; f.trailer ??= p.trailer; } }

  if (all || args.has('--posters')) await fetchPosters(films);
  if (all || args.has('--videos')) {
    const videos = await fetchVideos(films);
    await fs.writeFile(path.join(DATA, 'videos.json'), JSON.stringify(videos, null, 1));
    console.log(`  → data/videos.json (${videos.length})`);
  }
  await fs.writeFile(path.join(DATA, 'films.json'), JSON.stringify(films, null, 1));

  if (all || args.has('--photos')) {
    let photos = await fetchPhotos();
    // Posters fill the "Film Stills & Posters" environment (local, unique per film).
    for (const f of films.filter((x) => x.poster)) photos.push({
      id: `poster-${f.id}`, src: f.poster, full: f.poster, w: 400, h: 600, env: f.cats.includes('early') ? 'Vintage & Early Career (1990s–2000s)' : 'Film Stills & Posters',
      cluster: `poster ${f.id}`, year: f.year, title: `${f.title} (${f.year}) — poster`, caption: `${f.role} · Dir. ${f.director}`,
      credit: 'Studio key art (via Wikipedia)', license: 'Fair use — promotional', page: f.posterSource, source: 'Wikipedia',
    });
    // Verified YouTube frame-grabs (stills) — one per video, never repeated.
    const vids = JSON.parse(await fs.readFile(path.join(DATA, 'videos.json'), 'utf8').catch(() => '[]'));
    const vEnv = { 'Official Trailers': 'Film Stills & Posters', 'Interviews': 'Press Junkets & Festivals', 'Behind the Scenes & Stunts': 'On-Set & Behind the Scenes',
      'Premieres & Royal Events': 'Red Carpet & Premieres', 'Retrospectives & Tributes': '007 Iconography' };
    for (const v of vids) photos.push({
      id: `yt-${v.id}`, src: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`, full: `https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`, w: 480, h: 360,
      env: v.year && v.year < 2006 ? 'Vintage & Early Career (1990s–2000s)' : vEnv[v.category] || 'Film Stills & Posters', cluster: `yt ${v.id}`, year: v.year || null, title: v.title, caption: `Still frame · ${v.channel}`,
      credit: v.channel, license: 'YouTube thumbnail', page: `https://www.youtube.com/watch?v=${v.id}`, source: 'YouTube', video: v.id,
    });
    const seen = new Set(); photos = photos.filter((p) => !seen.has(p.src) && seen.add(p.src)).slice(0, LIMIT);
    await fs.writeFile(path.join(DATA, 'photos.json'), JSON.stringify(photos, null, 1));
    const byEnv = photos.reduce((a, p) => ((a[p.env] = (a[p.env] || 0) + 1), a), {});
    console.log(`  → data/photos.json (${photos.length})`, byEnv);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
