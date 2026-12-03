#!/usr/bin/env node
// Static QA audit: local asset integrity, data integrity, JSON-LD validity, SEO files.
//   node scripts/qa.mjs            (offline checks)
//   node scripts/qa.mjs --remote   (also HEAD-checks every remote image + oEmbed-checks every video)
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const remote = process.argv.includes('--remote');
const exists = (p) => fs.access(path.join(ROOT, p.replace(/^\//, '').split(/[?#]/)[0])).then(() => true, () => false);
const fails = [], warns = [];
const ok = (m) => console.log('  ✓', m);

const PAGES = ['index.html', 'about.html', '007.html', 'movies.html', 'pictures.html', 'upcomings.html', 'fan-club.html', '404.html'];
const htmls = Object.fromEntries(await Promise.all(PAGES.map(async (p) => [p, await fs.readFile(path.join(ROOT, p), 'utf8')])));
const html = Object.values(htmls).join('\n');
const films = JSON.parse(await fs.readFile(path.join(ROOT, 'data/films.json'), 'utf8'));
const photos = JSON.parse(await fs.readFile(path.join(ROOT, 'data/photos.json'), 'utf8'));
const videos = JSON.parse(await fs.readFile(path.join(ROOT, 'data/videos.json'), 'utf8'));

console.log('▸ Routes');
const ROUTES = ['/', '/about', '/007', '/movies', '/pictures', '/upcomings', '/fan-club'];
for (const [p, h] of Object.entries(htmls)) {
  for (const m of h.matchAll(/href="(\/[^"#?]*)/g)) { const r = m[1]; if (r === '/' || /\.[a-z0-9]+$/i.test(r)) continue; if (!ROUTES.includes(r)) fails.push(`${p}: unknown route ${r}`); else if (!(await exists(r.slice(1) + '.html'))) fails.push(`missing page for ${r}`); }
  if (p !== '404.html') { const t = h.match(/<title>(.*?)<\/title>/)?.[1]; const c = h.match(/rel="canonical" href="([^"]+)"/)?.[1]; const cur = h.match(/class="bar__nav"[\s\S]*?aria-current="page"/); if (!t || !c || !cur) fails.push(`${p}: missing title/canonical/active nav`); else ok(`${p.padEnd(14)} ${c}  ·  ${t.slice(0, 60)}`); }
  if ((h.match(/<h1[\s>]/g) || []).length !== 1) fails.push(`${p}: expected exactly one <h1>`);
}
const home = htmls['index.html'];
for (const banned of ['id="catalog"', 'id="masonry"', 'id="joinForm"', 'id="faqList"', 'id="missionTrack"', 'class="chapter"']) if (home.includes(banned)) fails.push(`home page still contains full section ${banned}`);
ok('home page contains no full-section dumps');
const sm = await fs.readFile(path.join(ROOT, 'sitemap.xml'), 'utf8');
ok(`sitemap URLs: ${[...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).join(', ')}`);
console.log('▸ Local references');
const refs = [...html.matchAll(/(?:src|href|poster|data-src)="(\/[^"#]*?)"/g)].map((m) => m[1]).filter((u) => u !== "/" && !ROUTES.includes(u));
for (const r of new Set(refs)) if (!(await exists(r))) fails.push(`missing ${r}`);
ok(`${new Set(refs).size} local refs checked`);
const css = await fs.readFile(path.join(ROOT, 'assets/css/main.css'), 'utf8') + await fs.readFile(path.join(ROOT, 'assets/fonts/fonts.css'), 'utf8');
for (const m of css.matchAll(/url\(['"]?(\/[^'")]+)['"]?\)/g)) if (!(await exists(m[1]))) fails.push(`css missing ${m[1]}`);

console.log('▸ Data');
for (const f of films) if (f.poster && !(await exists(f.poster))) fails.push(`poster missing ${f.id}`);
ok(`${films.length} films · ${films.filter((f) => f.poster).length} posters · ${films.filter((f) => f.trailer).length} trailers`);
const ids = new Set(); for (const p of photos) { if (ids.has(p.src)) fails.push(`duplicate photo ${p.src}`); ids.add(p.src); if (p.src.startsWith('/') && !(await exists(p.src))) fails.push(`photo missing ${p.src}`); }
ok(`${photos.length} unique photos`);
const byEnv = photos.reduce((a, p) => ((a[p.env] = (a[p.env] || 0) + 1), a), {}); console.log('   ', byEnv);
const vids = new Set(videos.map((v) => v.id)); if (vids.size !== videos.length) fails.push('duplicate videos');
ok(`${videos.length} unique videos`);
if (videos.length < 50) warns.push(`only ${videos.length}/50 videos verified`);
if (photos.length < 250) warns.push(`only ${photos.length}/250 photos verified`);

console.log('▸ SEO');
const ld = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s);
if (!ld) fails.push('JSON-LD missing'); else { try { const g = JSON.parse(ld[1]); ok(`JSON-LD types: ${g['@graph'].map((x) => x['@type']).join(', ')}`); } catch (e) { fails.push('JSON-LD invalid ' + e.message); } }
for (const f of ['robots.txt', 'sitemap.xml', 'llms.txt', 'site.webmanifest', 'favicon.ico', '404.html']) if (!(await exists(f))) fails.push(`missing ${f}`);
for (const tag of ['<title>', 'name="description"', 'rel="canonical"', 'og:image', 'twitter:card', 'fetchpriority="high"']) if (!html.includes(tag)) fails.push(`head missing ${tag}`);
ok('head metadata + crawl files');

if (remote) {
  console.log('▸ Remote media');
  const urls = photos.filter((p) => /^https?:/.test(p.src)).map((p) => p.src);
  let bad = 0;
  for (let i = 0; i < urls.length; i += 8) {
    await Promise.all(urls.slice(i, i + 8).map(async (u) => {
      const r = await fetch(u, { method: 'HEAD', headers: { 'User-Agent': 'DanielCraigFanSite-QA/1.0 (https://github.com/)' } }).catch(() => null);
      if (!r || !r.ok) { bad++; fails.push(`remote image ${r?.status} ${u}`); }
    }));
  }
  ok(`${urls.length - bad}/${urls.length} remote images OK`);
  let vbad = 0;
  for (const v of videos) { const r = await fetch(`https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${v.id}`).catch(() => null); if (!r?.ok) { vbad++; fails.push(`video ${v.id} not embeddable`); } }
  ok(`${videos.length - vbad}/${videos.length} videos embeddable`);
}

warns.forEach((w) => console.log('  ! ' + w));
if (fails.length) { console.log(`\n✗ ${fails.length} failures`); fails.slice(0, 40).forEach((f) => console.log('   - ' + f)); process.exit(1); }
console.log('\n✓ QA passed');
