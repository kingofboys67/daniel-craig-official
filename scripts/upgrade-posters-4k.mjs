#!/usr/bin/env node
// Upgrades all film posters in assets/media/posters/ from low-res Wikipedia fair-use thumbnails (~250px)
// to high-resolution / 4K-clear theatrical posters via IMDb Suggestion CDN + Apple iTunes Movie Artwork API.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const POSTERS = path.join(ROOT, 'assets', 'media', 'posters');
const filmsFile = path.join(ROOT, 'data', 'films.json');
const srcFile = path.join(ROOT, 'data', 'films.src.json');
const films = JSON.parse(await fs.readFile(filmsFile, 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

await fs.mkdir(POSTERS, { recursive: true });

function norm(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

async function findImdbPoster(film) {
  const queries = [
    `${film.title} ${film.year}`,
    film.title,
  ];
  for (const q of queries) {
    const slug = q.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    const first = slug[0] || 'a';
    const url = `https://v3.sg.media-imdb.com/suggestion/${first}/${encodeURIComponent(slug.slice(0, 40))}.json`;
    try {
      const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (!r.ok) continue;
      const d = await r.json();
      const items = (d.d || []).filter((x) => x.i?.imageUrl && (!x.qid || /movie|feature|tvMovie|video|short/i.test(x.qid)));
      const target = norm(film.title.split(':')[0]);
      // Match by year (±1) and title prefix or Craig in cast
      let hit = items.find((x) => Math.abs((x.y || 0) - film.year) <= 1 && (norm(x.l || '').includes(target) || target.includes(norm(x.l || '')) || /craig/i.test(x.s || '')));
      if (!hit && film.cats.includes('upcoming')) {
        hit = items.find((x) => norm(x.l || '') === norm(film.title) && (!x.y || x.y >= 2025));
      }
      if (hit?.i?.imageUrl) {
        // Request 1400px width high-DPI poster from Amazon Media CDN (or original if smaller)
        const base = hit.i.imageUrl.replace(/\._V1_.*$/, '._V1_FMjpg_UX1400_.jpg');
        return { url: base, orig: hit.i.imageUrl, w: hit.i.width, h: hit.i.height, source: `IMDb (${hit.id})` };
      }
    } catch {}
  }
  return null;
}

async function findItunesPoster(film) {
  try {
    const u = `https://itunes.apple.com/search?term=${encodeURIComponent(film.title)}&entity=movie&limit=10`;
    const r = await fetch(u);
    if (!r.ok) return null;
    const d = await r.json();
    const target = norm(film.title.split(':')[0]);
    const hit = (d.results || []).find((x) => {
      const y = Number((x.releaseDate || '').slice(0, 4));
      return Math.abs(y - film.year) <= 1 && (norm(x.trackName || '').includes(target) || target.includes(norm(x.trackName || '')));
    });
    if (hit?.artworkUrl100) {
      return { url: hit.artworkUrl100.replace(/100x100bb\.jpg$/, '2000x3000bb.jpg'), source: 'Apple TV 4K Artwork' };
    }
  } catch {}
  return null;
}

let upgraded = 0;
for (const f of films) {
  const hit = (await findImdbPoster(f)) || (await findItunesPoster(f));
  if (!hit) {
    console.log(`  - keep existing: ${f.title} (${f.year})`);
    continue;
  }
  try {
    let r = await fetch(hit.url, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!r.ok && hit.orig) r = await fetch(hit.orig, { headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length < 15000) throw new Error(`too small (${buf.length}B)`);
    const dest = path.join(POSTERS, `${f.id}.jpg`);
    await fs.writeFile(dest, buf);
    f.poster = `/assets/media/posters/${f.id}.jpg`;
    f.posterSource = hit.url;
    upgraded++;
    console.log(`  ✓ ${f.title} (${f.year}) ← ${hit.source} (${Math.round(buf.length / 1024)}KB)`);
  } catch (e) {
    console.warn(`  ✗ ${f.title}: ${e.message}`);
  }
  await sleep(120);
}

await fs.writeFile(filmsFile, JSON.stringify(films, null, 1));
const src = JSON.parse(await fs.readFile(srcFile, 'utf8'));
const byId = new Map(films.map((f) => [f.id, f]));
for (const s of src) {
  const f = byId.get(s.id);
  if (f?.poster) { s.poster = f.poster; s.posterSource = f.posterSource; }
}
await fs.writeFile(srcFile, JSON.stringify(src, null, 1));
console.log(`\n✓ Upgraded ${upgraded}/${films.length} posters to high-res/4K`);
