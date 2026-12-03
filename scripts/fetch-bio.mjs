#!/usr/bin/env node
// Downloads chapter photography for the biography (places) + selected portraits from Commons.
//   node scripts/fetch-bio.mjs
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'assets', 'media', 'bio');
const UA = 'DanielCraigFanSite/1.0 (https://github.com/; media verification script) node-fetch';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PLACES = {
  chester: 'Eastgate Clock Chester',
  everyman: 'Everyman Theatre Liverpool Hope Street',
  guildhall: 'Guildhall School of Music and Drama Milton Court',
  broadway: 'Broadway theatre district Times Square night',
};

async function j(u) { for (let i = 0; i < 5; i++) { const r = await fetch(u, { headers: { 'User-Agent': UA } }); if (r.status === 429) { await sleep(4000 * (i + 1)); continue; } if (!r.ok) throw new Error(r.status + ' ' + u); return r.json(); } throw new Error('rate limited'); }
async function dl(url, dest) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url, { headers: { 'User-Agent': UA } });
    if (r.status === 429) { await sleep(3000 * (i + 1)); continue; }
    if (!r.ok) throw new Error(r.status + ' ' + url);
    await fs.writeFile(dest, Buffer.from(await r.arrayBuffer())); return;
  }
}
export async function commonsThumb(title, width = 1000) {
  const d = await j(`https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=${width}&titles=${encodeURIComponent(title)}`);
  const p = Object.values(d.query.pages)[0]; const ii = p.imageinfo?.[0];
  return ii ? { url: ii.thumburl || ii.url, page: ii.descriptionurl, artist: (ii.extmetadata?.Artist?.value || '').replace(/<[^>]+>/g, '').trim(), license: ii.extmetadata?.LicenseShortName?.value } : null;
}

await fs.mkdir(OUT, { recursive: true });
const credits = {};
for (const [key, q] of Object.entries(PLACES)) {
  if (await fs.access(path.join(OUT, `${key}.jpg`)).then(() => true, () => false)) continue;
  const d = await j(`https://commons.wikimedia.org/w/api.php?action=query&format=json&list=search&srnamespace=6&srlimit=10&srsearch=${encodeURIComponent(q + ' filetype:bitmap')}`);
  const hit = d.query.search.find((h) => /\.jpe?g$/i.test(h.title));
  if (!hit) { console.warn('✗', key); continue; }
  const t = await commonsThumb(hit.title);
  await dl(t.url, path.join(OUT, `${key}.jpg`)); credits[key] = { file: hit.title, ...t };
  console.log('✓', key, hit.title); await sleep(400);
}
// Portrait picks (by Commons file title) passed as CLI args: key=File:Title.jpg
for (const arg of process.argv.slice(2)) {
  const [key, ...rest] = arg.split('='); const title = rest.join('=');
  const t = await commonsThumb(title, 1280); if (!t) { console.warn('✗', key); continue; }
  await dl(t.url, path.join(OUT, `${key}.jpg`)); credits[key] = { file: title, ...t };
  console.log('✓', key, title); await sleep(400);
}
const cf = path.join(OUT, 'credits.json');
const prev = JSON.parse(await fs.readFile(cf, 'utf8').catch(() => '{}'));
await fs.writeFile(cf, JSON.stringify({ ...prev, ...credits }, null, 1));
