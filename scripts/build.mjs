#!/usr/bin/env node
// Multi-page static build: src/layout.html + src/pages/*.html → /index.html, /007.html, /movies.html,
// /about.html, /archive.html, /fan-club.html — each with its own <title>, description, canonical,
// Open Graph, active navigation and page-specific JSON-LD. Also writes sitemap.xml, robots.txt, llms.txt.
//   node scripts/build.mjs
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
try { for (const l of (await fs.readFile(path.join(ROOT, '.env'), 'utf8')).split('\n')) { const m = l.match(/^\s*(SITE_URL|NEXT_PUBLIC_CONTACT_EMAIL)\s*=\s*(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, ''); } } catch {}
const SITE = (process.env.SITE_URL || 'https://danielcraigofficial.com').replace(/\/$/, '');
// Optional public contact email (remains blank until custom domain mailbox is purchased & configured)
const NEXT_PUBLIC_CONTACT_EMAIL = (process.env.NEXT_PUBLIC_CONTACT_EMAIL || '').trim();
const contactEmailHtml = NEXT_PUBLIC_CONTACT_EMAIL ? `\n      <a class="arrow-link" href="mailto:${attr(NEXT_PUBLIC_CONTACT_EMAIL)}"><span>${attr(NEXT_PUBLIC_CONTACT_EMAIL)}</span></a>` : '';
const read = (p) => fs.readFile(path.join(ROOT, p), 'utf8');
const films = JSON.parse(await read('data/films.json'));
const videos = JSON.parse(await read('data/videos.json').catch(() => '[]'));
const photos = JSON.parse(await read('data/photos.json').catch(() => '[]'));
const layout = await read('src/layout.html');
const overlays = await read('src/partials/_overlays.html');
const logo007 = await read('src/partials/_logo-007.svg');
const today = new Date().toISOString().slice(0, 10);
const strip = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const xml = (s) => String(s).replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');

const PAGES = [
  { key: 'home', file: 'index.html', route: '/', label: 'Home', num: '00',
    title: 'Daniel Craig Official Website · Actor, James Bond 007, Benoit Blanc',
    ogTitle: 'Daniel Craig Actor · 007',
    description: 'The official home of Daniel Craig, James Bond for five films, detective Benoit Blanc, and star of Queer. Upcoming projects, selected work, the 007 dossier, pictures and the Official Fan Club.',
    preload: '<link rel="preload" href="/assets/media/portrait-cutout.png" as="image" fetchpriority="high">' },
  { key: 'about', file: 'about.html', route: '/about', label: 'About', num: '01',
    title: 'About Daniel Craig · Biography, Quick Facts, Awards & FAQ',
    ogTitle: 'Daniel Craig · Biography, Quick Facts, Awards & FAQ',
    description: 'Daniel Craig\u2019s biography from his childhood in Chester and Liverpool to the National Youth Theatre, Broadway, James Bond, Knives Out and Queer, with career stats, quick facts, awards and FAQ.', ogType: 'profile' },
  { key: '007', file: '007.html', route: '/007', label: '007', num: '02',
    title: 'Daniel Craig as James Bond 007 · The Complete Dossier (2006 to 2021)',
    ogTitle: 'The 007 Dossier · Daniel Craig as James Bond',
    description: 'Daniel Craig\u2019s five James Bond films (Casino Royale, Quantum of Solace, Skyfall, Spectre and No Time to Die) with mission dossiers, trailers, box office, cars, watches, and his Royal Navy and CMG honours.' },
  { key: 'movies', file: 'movies.html', route: '/movies', label: 'Movies', num: '03',
    title: 'Daniel Craig Movies · Complete Filmography & Trailers (1992 to 2027)',
    ogTitle: 'Every Daniel Craig Film · Complete Filmography',
    description: 'Every Daniel Craig film from The Power of One (1992) to Narnia (2027): searchable, filterable filmography with roles, directors, runtimes and official trailers, plus his Top 10 Ranked Films.' },
  { key: 'pictures', file: 'pictures.html', route: '/pictures', label: 'Pictures', num: '04',
    title: 'Daniel Craig Pictures · Official 4K Photo Gallery & Archive',
    ogTitle: 'Daniel Craig Pictures · 4K Photo Gallery',
    description: 'Browse 256 curated 4K photographs of Daniel Craig across the 007 era, red carpet premieres, editorial portraits, on set stills, theatre and early career milestones.' },
  { key: 'upcomings', file: 'upcomings.html', route: '/upcomings', label: 'Upcomings', num: '05',
    title: 'Daniel Craig Upcoming Movies (2026 / 2027) · Narnia, Damien Chazelle, Two for the Money',
    ogTitle: 'Daniel Craig · Upcoming Slate (2026 / 2027)',
    description: 'Daniel Craig\u2019s upcoming 2026 and 2027 films: Greta Gerwig\u2019s Narnia: The Magician\u2019s Nephew (February 12, 2027 in IMAX and April 2, 2027 on Netflix), Damien Chazelle\u2019s 1940s prison drama with Cillian Murphy and Michelle Williams (wrapped filming), and Apple Studios\u2019 Two for the Money opposite Charlize Theron.' },
  { key: 'fan-club', file: 'fan-club.html', route: '/fan-club', label: 'Fan Club', num: '06',
    title: 'Join the Daniel Craig Official Fan Club · 007 Inner Circle',
    ogTitle: 'Daniel Craig Official Fan Club · 007 Inner Circle',
    description: 'Join the Daniel Craig Official Fan Club for free and generate your personal MI6 digital membership card with Agent ID, premiere news, archive drops and more.' },
];

const url = (p) => SITE + (p.route === '/' ? '/' : p.route);
const nav = (cur) => PAGES.map((p) => `<a class="arrow-link" href="${p.route}"${p.key === cur ? ' aria-current="page"' : ''}><span>${p.label}</span></a>`).join('\n    ');
const drawer = (cur) => PAGES.map((p) => `<li><a href="${p.route}"${p.key === cur ? ' aria-current="page"' : ''}><span class="meta num">${p.num}</span>${p.label}</a></li>`).join('\n    ');
const footnav = (cur) => PAGES.map((p) => `<li><a class="arrow-link" href="${p.route}"${p.key === cur ? ' aria-current="page"' : ''}><span>${p.label}</span></a></li>`).join('\n        ');
const nextPage = (i) => { const n = PAGES[(i + 1) % PAGES.length]; return `<a class="next-page" href="${n.route}"><span class="next-page__meta meta">Continue Exploring · ${n.num}</span><span class="next-page__row"><span class="next-page__t">${n.label}</span><span class="next-page__pill meta">Next Page</span></span></a>`; };

/* ---------- JSON-LD ---------- */
const person = {
  '@type': 'Person', '@id': `${SITE}/#person`, name: 'Daniel Craig', alternateName: 'Daniel Wroughton Craig', url: `${SITE}/`,
  image: `${SITE}/assets/media/portrait.jpg`, birthDate: '1968-03-02', birthPlace: { '@type': 'Place', name: 'Chester, Cheshire, England' },
  nationality: { '@type': 'Country', name: 'United Kingdom' }, jobTitle: 'Actor', gender: 'Male', spouse: { '@type': 'Person', name: 'Rachel Weisz' },
  alumniOf: [{ '@type': 'CollegeOrUniversity', name: 'Guildhall School of Music and Drama' }, { '@type': 'Organization', name: 'National Youth Theatre' }],
  award: ['Companion of the Order of St Michael and St George (CMG), 2022', 'Honorary Commander, Royal Navy, 2021', 'National Board of Review Award for Best Actor — Queer (2024)', 'Empire Award for Best Actor — Casino Royale (2007)', 'Star on the Hollywood Walk of Fame (2021)'],
  knowsAbout: ['James Bond', 'Benoit Blanc', 'Acting', 'Theatre'],
  sameAs: ['https://en.wikipedia.org/wiki/Daniel_Craig', 'https://www.imdb.com/name/nm0185819/', 'https://www.wikidata.org/wiki/Q4547'],
  description: 'English actor best known for playing James Bond in five films (2006–2021) and detective Benoit Blanc in the Knives Out series.',
};
const website = { '@type': 'WebSite', '@id': `${SITE}/#website`, url: `${SITE}/`, name: 'Daniel Craig — Official', inLanguage: 'en-GB', about: { '@id': `${SITE}/#person` },
  potentialAction: { '@type': 'SearchAction', target: { '@type': 'EntryPoint', urlTemplate: `${SITE}/movies?q={search_term_string}` }, 'query-input': 'required name=search_term_string' } };
const crumbs = (p) => ({ '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` }, ...(p.key === 'home' ? [] : [{ '@type': 'ListItem', position: 2, name: p.label, item: url(p) }])] });
const webpage = (p) => ({ '@type': p.key === 'about' ? 'ProfilePage' : p.key === 'pictures' ? 'CollectionPage' : 'WebPage', '@id': `${url(p)}#webpage`, url: url(p), name: p.title, description: p.description, isPartOf: { '@id': `${SITE}/#website` }, about: { '@id': `${SITE}/#person` }, inLanguage: 'en-GB' });
const movie = (f) => ({
  '@type': 'Movie', name: f.title, dateCreated: String(f.year), ...(f.director && f.director !== 'TBA' ? { director: { '@type': 'Person', name: f.director.replace(/ \(segment\)/, '') } } : {}),
  actor: { '@type': 'PerformanceRole', roleName: f.role, actor: { '@id': `${SITE}/#person` } }, genre: f.genre,
  ...(f.poster ? { image: SITE + f.poster } : {}), ...(f.runtime ? { duration: `PT${f.runtime}M` } : {}), description: f.synopsis,
  ...(f.trailer ? { trailer: { '@type': 'VideoObject', name: `${f.title} — trailer`, embedUrl: `https://www.youtube.com/embed/${f.trailer}`, thumbnailUrl: `https://i.ytimg.com/vi/${f.trailer}/hqdefault.jpg`, uploadDate: `${f.year}-01-01`, description: `Official trailer for ${f.title} (${f.year}).` } } : {}),
});
const itemList = (name, list, id) => ({ '@type': 'ItemList', '@id': `${SITE}${id}`, name, numberOfItems: list.length, itemListElement: list.map((f, i) => ({ '@type': 'ListItem', position: i + 1, item: movie(f) })) });
const sorted = [...films].sort((a, b) => a.year - b.year);
const aboutHtml = await read('src/pages/about.html');
const faqs = [...aboutHtml.matchAll(/<details><summary>(.*?)<\/summary><p>(.*?)<\/p><\/details>/gs)].map((m) => ({ q: strip(m[1]), a: strip(m[2]) }));
const extra = {
  home: [person, website],
  about: [person, { '@type': 'FAQPage', '@id': `${SITE}/about#faq`, mainEntity: faqs.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })) }],
  '007': [itemList('Daniel Craig James Bond films', sorted.filter((f) => f.cats.includes('007')), '/007#bond-films')],
  movies: [itemList('Daniel Craig filmography', sorted, '/movies#filmography')],
  pictures: [],
  upcomings: [itemList('Daniel Craig upcoming films', sorted.filter((f) => f.cats.includes('upcoming')), '/upcomings#slate')],
  'fan-club': [],
};

/* ---------- render pages ---------- */
for (const [i, p] of PAGES.entries()) {
  const content = await read(`src/pages/${p.file}`);
  const graph = { '@context': 'https://schema.org', '@graph': [webpage(p), crumbs(p), ...extra[p.key]] };
  const vars = {
    title: attr(p.title), description: attr(p.description), url: url(p), site: SITE, ogType: p.ogType || 'website', ogTitle: attr(p.ogTitle),
    preload: p.preload || '', jsonld: JSON.stringify(graph).replace(/</g, '\\u003c'), page: p.key,
    nav: nav(p.key), drawer: drawer(p.key), footnav: footnav(p.key), nextPage: nextPage(i), contactEmail: contactEmailHtml, content, overlays, logo007,
  };
  const html = layout.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? '');
  await fs.writeFile(path.join(ROOT, p.file), html);
}
await fs.writeFile(path.join(ROOT, 'archive.html'), '<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=/pictures"><link rel="canonical" href="' + SITE + '/pictures"><title>Redirecting to Pictures…</title><script>location.replace("/pictures")</script></head><body><a href="/pictures">Continue to Pictures</a></body></html>\n');

/* ---------- 404 (shared chrome, noindex) ---------- */
{
  const p = { key: '404', route: '/404', label: '404', title: '404 · Mission Not Found · Daniel Craig', ogTitle: 'Mission not found', description: 'This file has been redacted. Return to Daniel Craig Official.' };
  const vars = { title: p.title, description: p.description, url: `${SITE}/404`, site: SITE, ogType: 'website', ogTitle: p.ogTitle, preload: '', page: '404',
    jsonld: JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebPage', name: p.title }), nav: nav(''), drawer: drawer(''), footnav: footnav(''), nextPage: nextPage(-1), contactEmail: contactEmailHtml,
    content: await read('src/pages/404.html'), overlays, logo007 };
  await fs.writeFile(path.join(ROOT, '404.html'), layout.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? '').replace('content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"', 'content="noindex"').replace(/<link rel="canonical"[^>]*>\n/, ''));
}

/* ---------- sitemap.xml ---------- */
const imgFor = {
  home: [`${SITE}/assets/media/portrait.jpg`],
  about: [
    `${SITE}/assets/media/vault/wm-004d74a785.jpg`,
    `${SITE}/assets/media/bio/early.jpg`,
    `${SITE}/assets/media/bio/bond.jpg`,
    `${SITE}/assets/media/bio/now.jpg`,
  ],
  '007': [
    `${SITE}/assets/media/vault/wm-8fbef080f4.jpg`,
    `${SITE}/assets/media/vault/wm-67f7231052.jpg`,
    `${SITE}/assets/media/portrait.jpg`,
    ...sorted.filter((f) => f.cats.includes('007') && f.poster).map((f) => SITE + f.poster),
    ...['casino-royale', 'quantum-of-solace', 'skyfall', 'spectre', 'no-time-to-die'].map((s) => `${SITE}/assets/media/scenes/${s}.jpg`),
  ],
  movies: films.filter((f) => f.poster).map((f) => SITE + f.poster),
  pictures: photos.filter((p) => p.src.startsWith('/assets/media/')).map((p) => SITE + p.src),
  upcomings: sorted.filter((f) => f.cats.includes('upcoming') && f.poster).map((f) => SITE + f.poster),
  'fan-club': [`${SITE}/assets/media/portrait.jpg`],
};
const vidXml = videos.map((v) => `
    <video:video>
      <video:thumbnail_loc>${xml(`https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`)}</video:thumbnail_loc>
      <video:title>${xml(v.title)}</video:title>
      <video:description>${xml(`${v.category} — ${v.title}`)}</video:description>
      <video:player_loc>${xml(`https://www.youtube.com/embed/${v.id}`)}</video:player_loc>
    </video:video>`).join('');
await fs.writeFile(path.join(ROOT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">${PAGES.map((p) => `
  <url>
    <loc>${url(p)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${p.key === 'home' ? 'weekly' : 'monthly'}</changefreq>
    <priority>${p.key === 'home' ? '1.0' : '0.8'}</priority>${[...new Set(imgFor[p.key])].map((u) => `\n    <image:image><image:loc>${xml(u)}</image:loc></image:image>`).join('')}${p.key === 'about' ? vidXml : ''}
  </url>`).join('')}
</urlset>
`);

/* ---------- robots.txt ---------- */
const bots = ['Googlebot', 'Googlebot-Image', 'Googlebot-Video', 'Bingbot', 'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'ClaudeBot', 'Claude-SearchBot', 'Google-Extended', 'Applebot'];
await fs.writeFile(path.join(ROOT, 'robots.txt'), `# Daniel Craig — Official\n${bots.map((b) => `User-agent: ${b}\nAllow: /\n`).join('\n')}\nUser-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${SITE}/sitemap.xml\n`);

/* ---------- llms.txt ---------- */
await fs.writeFile(path.join(ROOT, 'llms.txt'), `# Daniel Craig — Official Website

> The official home of British actor Daniel Craig (born 2 March 1968, Chester, England): the sixth actor to play James Bond (five films, 2006–2021, >$3.9B worldwide), detective Benoit Blanc in Rian Johnson's Knives Out series, and National Board of Review Best Actor for Queer (2024). CMG (2022) and Honorary Commander, Royal Navy (2021).

## Pages
${PAGES.map((p) => `- [${p.label}](${url(p)}): ${p.description}`).join('\n')}

## Quick facts
- Full name: Daniel Wroughton Craig
- Born: 2 March 1968, Chester, England; raised in Liverpool, Frodsham and Hoylake (Wirral)
- Training: National Youth Theatre; Guildhall School of Music and Drama (graduated 1991)
- Breakthrough: Geordie Peacock in BBC's Our Friends in the North (1996)
- Spouse: Rachel Weisz (married 2011)
- Honours: CMG (2022 New Year Honours); Honorary Commander, Royal Navy (2021); Hollywood Walk of Fame star (2021)

## James Bond films
${sorted.filter((f) => f.cats.includes('007')).map((f) => `- ${f.title} (${f.year}) — dir. ${f.director}. ${f.highlights}`).join('\n')}

## Upcoming
${films.filter((f) => f.cats.includes('upcoming')).map((f) => `- ${f.title} (${f.yearLabel || f.year}) — ${f.role}; ${f.highlights}`).join('\n')}

## Filmography
${sorted.filter((f) => !f.cats.includes('upcoming')).map((f) => `- ${f.year} — ${f.title} — ${f.role} (dir. ${f.director})`).join('\n')}

## FAQ
${faqs.map((f) => `### ${f.q}\n${f.a}`).join('\n\n')}
`);
console.log(`✓ ${PAGES.length} pages · sitemap (${PAGES.length} URLs) · robots.txt · llms.txt · ${faqs.length} FAQs`);

/* ---------- assemble self-contained public/ output directory for Vercel ---------- */
const PUB = path.join(ROOT, 'public');
await fs.rm(PUB, { recursive: true, force: true });
await fs.mkdir(PUB, { recursive: true });
const ROOT_FILES = [
  ...PAGES.map((p) => p.file),
  '404.html', 'archive.html', 'favicon.ico', 'site.webmanifest', 'robots.txt', 'sitemap.xml', 'llms.txt',
];
await Promise.all([
  ...ROOT_FILES.map((f) => fs.copyFile(path.join(ROOT, f), path.join(PUB, f))),
  fs.cp(path.join(ROOT, 'assets'), path.join(PUB, 'assets'), { recursive: true }),
  fs.cp(path.join(ROOT, 'data'), path.join(PUB, 'data'), { recursive: true }),
]);
console.log(`✓ Assembled public/ output directory (${ROOT_FILES.length} root files + assets/ + data/)`);
