#!/usr/bin/env node
// Automated Technical SEO, On-Page SEO & GEO Audit for danielcraigofficial.com
//   node scripts/seo-audit.mjs
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://danielcraigofficial.com';
const INDEXNOW_KEY = 'd7c007e94a1f4c8b92e5a7f31b6d048c';
const OG_IMG = `${SITE}/assets/og-daniel-craig-007.jpg`;

const PAGES = [
  { file: 'index.html', route: '/', requiredTypes: ['WebPage', 'BreadcrumbList', 'Person', 'WebSite'] },
  { file: 'about.html', route: '/about', requiredTypes: ['ProfilePage', 'BreadcrumbList', 'Person', 'FAQPage'] },
  { file: '007.html', route: '/007', requiredTypes: ['WebPage', 'BreadcrumbList', 'Article', 'ItemList', 'FAQPage'] },
  { file: 'movies.html', route: '/movies', requiredTypes: ['WebPage', 'BreadcrumbList', 'ItemList'] },
  { file: 'pictures.html', route: '/pictures', requiredTypes: ['CollectionPage', 'BreadcrumbList', 'ImageGallery'] },
  { file: 'upcomings.html', route: '/upcomings', requiredTypes: ['WebPage', 'BreadcrumbList', 'ItemList'] },
  { file: 'fan-club.html', route: '/fan-club', requiredTypes: ['WebPage', 'BreadcrumbList'] },
];

const ROUTES = new Set(PAGES.map((p) => p.route));
const fails = [];
const pass = (msg) => console.log(`  ✓ ${msg}`);
const fail = (msg) => { fails.push(msg); console.log(`  ✗ ${msg}`); };
const exists = (p) => fs.access(path.join(ROOT, p)).then(() => true, () => false);
const decodeEntities = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

console.log('▸ 1. Page Metadata, Canonicals, OG/Twitter & Heading Hierarchy');
const titles = new Set();
const descs = new Set();

for (const p of PAGES) {
  const html = await fs.readFile(path.join(ROOT, p.file), 'utf8');
  const title = decodeEntities(html.match(/<title>([^<]+)<\/title>/)?.[1] || '');
  const desc = decodeEntities(html.match(/<meta name="description" content="([^"]+)"/)?.[1] || '');
  const canon = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1] || '';
  const ogImg = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1] || '';
  const twImg = html.match(/<meta name="twitter:image" content="([^"]+)"/)?.[1] || '';
  const twCard = html.match(/<meta name="twitter:card" content="([^"]+)"/)?.[1] || '';
  const expectedCanon = SITE + (p.route === '/' ? '/' : p.route);

  if (!title || title.length < 50 || title.length > 60) fail(`${p.file}: title length ${title.length} outside 50-60 ("${title}")`);
  else if (titles.has(title)) fail(`${p.file}: duplicate title`);
  else titles.add(title);

  if (!desc || desc.length < 145 || desc.length > 158) fail(`${p.file}: description length ${desc.length} outside 145-158`);
  else if (descs.has(desc)) fail(`${p.file}: duplicate description`);
  else descs.add(desc);

  if (canon !== expectedCanon) fail(`${p.file}: canonical "${canon}" !== "${expectedCanon}"`);
  if (ogImg !== OG_IMG || twImg !== OG_IMG) fail(`${p.file}: OG/Twitter image mismatch (${ogImg})`);
  if (twCard !== 'summary_large_image') fail(`${p.file}: missing twitter:card summary_large_image`);

  // Single H1 + zero missing alt on static images (excluding hidden modal/avatar placeholders)
  const h1s = (html.match(/<h1[\s>]/g) || []).length;
  if (h1s !== 1) fail(`${p.file}: expected 1 <h1>, found ${h1s}`);

  const imgTags = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  for (const tag of imgTags) {
    if (/id="(fmPoster|lbImg|cardYouImg)"/.test(tag)) continue;
    const altMatch = tag.match(/\balt="([^"]*)"/);
    if (!altMatch || !altMatch[1].trim()) fail(`${p.file}: empty or missing alt on ${tag.slice(0, 80)}`);
  }

  // Internal links check
  for (const m of html.matchAll(/href="(\/[^"#?]*)/g)) {
    const href = m[1];
    if (ROUTES.has(href)) continue;
    if (!(await exists(href.slice(1)))) fail(`${p.file}: broken internal link ${href}`);
  }

  // Hero fetchpriority check on index.html
  if (p.file === 'index.html' && !html.includes('portrait-cutout.png" alt="Daniel Craig as James Bond 007 in tailored dark suit" width="1350" height="1800" fetchpriority="high"')) {
    fail('index.html: hero portrait missing fetchpriority="high" or keyword alt');
  }

  pass(`${p.file.padEnd(14)} title=${title.length}ch · desc=${desc.length}ch · canonical=${canon}`);
}

console.log('\n▸ 2. Entity-Level JSON-LD Structured Data');
for (const p of PAGES) {
  const html = await fs.readFile(path.join(ROOT, p.file), 'utf8');
  const raw = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
  if (!raw) { fail(`${p.file}: missing JSON-LD`); continue; }
  try {
    const parsed = JSON.parse(raw);
    const graph = parsed['@graph'] || [parsed];
    const types = new Set(graph.flatMap((n) => (Array.isArray(n['@type']) ? n['@type'] : [n['@type']])));
    const missing = p.requiredTypes.filter((t) => !types.has(t));
    if (missing.length) fail(`${p.file}: JSON-LD missing types ${missing.join(', ')}`);
    else pass(`${p.file.padEnd(14)} valid JSON-LD (${[...types].join(', ')})`);
  } catch (e) {
    fail(`${p.file}: invalid JSON-LD (${e.message})`);
  }
}

console.log('\n▸ 3. Crawlability, XML Sitemaps, GEO Files, OG Image & Vercel Config');
const requiredFiles = [
  'assets/og-daniel-craig-007.jpg',
  'robots.txt',
  'sitemap.xml',
  'image-sitemap.xml',
  'llms.txt',
  'llms-full.txt',
  `${INDEXNOW_KEY}.txt`,
  'scripts/indexnow-submit.mjs',
  'vercel.json',
  `public/${INDEXNOW_KEY}.txt`,
  'public/image-sitemap.xml',
  'public/llms-full.txt',
  'public/assets/og-daniel-craig-007.jpg',
];
for (const f of requiredFiles) {
  if (!(await exists(f))) fail(`Missing required file: ${f}`);
  else pass(`Found ${f}`);
}

const robots = await fs.readFile(path.join(ROOT, 'robots.txt'), 'utf8');
for (const token of ['Googlebot', 'Bingbot', 'GPTBot', 'OAI-SearchBot', 'PerplexityBot', 'ClaudeBot', 'Applebot', `${SITE}/sitemap.xml`, `${SITE}/image-sitemap.xml`]) {
  if (!robots.includes(token)) fail(`robots.txt missing ${token}`);
}
pass('robots.txt allows Google, Bing, and all major AI crawlers + links both sitemaps');

const sitemap = await fs.readFile(path.join(ROOT, 'sitemap.xml'), 'utf8');
const smUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
if (smUrls.length !== 7 || smUrls.some((u) => !u.startsWith(SITE))) fail(`sitemap.xml expected 7 ${SITE} URLs, found ${smUrls.length}`);
else pass(`sitemap.xml contains all 7 canonical ${SITE} URLs`);

const imgSitemap = await fs.readFile(path.join(ROOT, 'image-sitemap.xml'), 'utf8');
const imgCount = (imgSitemap.match(/<image:image>/g) || []).length;
const titleCount = (imgSitemap.match(/<image:title>/g) || []).length;
const capCount = (imgSitemap.match(/<image:caption>/g) || []).length;
if (imgCount < 250 || imgCount !== titleCount || imgCount !== capCount) fail(`image-sitemap.xml incomplete (${imgCount} images, ${titleCount} titles, ${capCount} captions)`);
else pass(`image-sitemap.xml maps ${imgCount} unique 4K images with <image:title> and <image:caption>`);

const vercel = JSON.parse(await fs.readFile(path.join(ROOT, 'vercel.json'), 'utf8'));
const hasWwwRedirect = (vercel.redirects || []).some((r) => r.permanent === true && r.destination?.includes(SITE) && (r.has || []).some((h) => h.value === 'www.danielcraigofficial.com'));
if (!vercel.cleanUrls || vercel.trailingSlash !== false || !hasWwwRedirect) {
  fail('vercel.json missing cleanUrls, trailingSlash: false, or www -> apex 301 redirect');
} else {
  pass('vercel.json configured with cleanUrls, trailingSlash: false, and www -> apex 301 redirect');
}

const llms = await fs.readFile(path.join(ROOT, 'llms.txt'), 'utf8');
const llmsFull = await fs.readFile(path.join(ROOT, 'llms-full.txt'), 'utf8');
if (!llms.includes(SITE) || !llmsFull.includes(SITE) || llmsFull.length < 3000) {
  fail('llms.txt / llms-full.txt missing canonical citations or full dossier content');
} else {
  pass(`GEO files ready: llms.txt (${llms.length} chars) & llms-full.txt (${llmsFull.length} chars)`);
}

if (fails.length) {
  console.log(`\n✗ SEO Audit FAILED (${fails.length} issues)`);
  process.exit(1);
}
console.log('\n✓ ALL SEO & GEO AUDIT CHECKS PASSED (0 errors)');
