#!/usr/bin/env node
// Multi-page static build + enterprise SEO & GEO generator for danielcraigofficial.com
//   node scripts/build.mjs
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
for (const envFile of ['.env.local', '.env']) {
  try {
    for (const l of (await fs.readFile(path.join(ROOT, envFile), 'utf8')).split('\n')) {
      const m = l.match(/^\s*(SITE_URL|NEXT_PUBLIC_CONTACT_EMAIL)\s*=\s*(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch {}
}

const SITE = (process.env.SITE_URL || 'https://www.danielcraigofficial.com').replace(/\/$/, '');
const INDEXNOW_KEY = 'd7c007e94a1f4c8b92e5a7f31b6d048c';
const NEXT_PUBLIC_CONTACT_EMAIL = (process.env.NEXT_PUBLIC_CONTACT_EMAIL || '').trim();
const attr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const contactEmailHtml = NEXT_PUBLIC_CONTACT_EMAIL
  ? `\n      <a class="arrow-link" href="mailto:${attr(NEXT_PUBLIC_CONTACT_EMAIL)}"><span>${attr(NEXT_PUBLIC_CONTACT_EMAIL)}</span></a>`
  : '';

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

const TOP10_IDS = [
  'skyfall', 'casino-royale', 'knives-out', 'dragon-tattoo', 'no-time-to-die',
  'queer', 'glass-onion', 'wake-up-dead-man', 'logan-lucky', 'road-to-perdition',
];

const PAGES = [
  {
    key: 'home', file: 'index.html', route: '/', label: 'Home', num: '00', priority: '1.0', changefreq: 'weekly',
    title: 'Daniel Craig Official | 007 Movies, James Bond & Club',
    ogTitle: 'Daniel Craig Official | 007 Movies, James Bond & Fan Club',
    description: 'Official Daniel Craig website & Fan Club. Explore all 25 James Bond 007 movies in order, Craig’s full filmography, biography, 4K pictures, and 2027 slate.',
    keywords: 'Daniel Craig, 007 Movies, James Bond 007 Movies, All 25 007 Movies, Daniel Craig Official, Daniel Craig James Bond 007, Daniel Craig Fan Club',
    preload: '<link rel="preload" href="/assets/media/portrait-cutout.png" as="image" fetchpriority="high">',
  },
  {
    key: 'about', file: 'about.html', route: '/about', label: 'About', num: '01', priority: '0.8', changefreq: 'monthly',
    title: 'Daniel Craig Biography | Early Life, Awards, CMG & FAQ',
    ogTitle: 'Daniel Craig Biography | Early Life, Awards, CMG & FAQ',
    description: 'Daniel Craig biography from Chester and Liverpool to Guildhall, James Bond 007, CMG honour, Royal Navy Commander rank, career facts, awards, and FAQ.',
    keywords: 'Daniel Craig Biography, Daniel Craig Early Life, Daniel Craig Awards, Daniel Craig CMG, Daniel Craig Royal Navy, Daniel Craig Facts, Daniel Craig Age Height Career',
    ogType: 'profile',
  },
  {
    key: '007', file: '007.html', route: '/007', label: '007', num: '02', priority: '0.9', changefreq: 'monthly',
    title: '007 Movies in Order | All 25 James Bond & Craig Films',
    ogTitle: '007 Movies in Order | All 25 James Bond & Daniel Craig Films',
    description: 'Complete guide to all 25 official James Bond 007 movies in order (1962–2021), Daniel Craig’s 5 007 films, official trailers, box office, and 007 history.',
    keywords: '007 Movies, James Bond 007 Movies, 007 Movies in Order, All 25 James Bond Movies, Daniel Craig 007 Movies, Casino Royale, Quantum of Solace, Skyfall, Spectre, No Time to Die, James Bond Actors, 007 Brand History',
    ogType: 'article',
  },
  {
    key: 'movies', file: 'movies.html', route: '/movies', label: 'Movies', num: '03', priority: '0.9', changefreq: 'weekly',
    title: 'Daniel Craig & 007 Movies | Top 10 Ranked & Filmography',
    ogTitle: 'Daniel Craig & 007 Movies | Top 10 Ranked & Full Filmography',
    description: 'Complete Daniel Craig filmography & Top 10 ranked movies, featuring all five James Bond 007 movies, Benoit Blanc in Knives Out, Wake Up Dead Man, and Queer.',
    keywords: 'Daniel Craig Movies, 007 Movies, James Bond 007 Movies, Daniel Craig Filmography, Best Daniel Craig Movies Ranked, Top 10 Daniel Craig Films, Benoit Blanc Knives Out, Wake Up Dead Man, Queer Daniel Craig, The Girl with the Dragon Tattoo, Layer Cake',
  },
  {
    key: 'pictures', file: 'pictures.html', route: '/pictures', label: 'Pictures', num: '04', priority: '0.8', changefreq: 'monthly',
    title: 'Daniel Craig Pictures | 4K Photos, Suits & 007 Stills',
    ogTitle: 'Daniel Craig Pictures | 4K Photos, Suits & 007 Stills',
    description: 'Browse 256 curated 4K Daniel Craig pictures spanning the 007 era, red carpet premieres, tailored suit portraits, on set stills, and stage milestones.',
    keywords: 'Daniel Craig Pictures, Daniel Craig 4K Photos, Daniel Craig 007 Gallery, Daniel Craig Suit Portraits, Daniel Craig Red Carpet',
  },
  {
    key: 'upcomings', file: 'upcomings.html', route: '/upcomings', label: 'Upcomings', num: '05', priority: '0.8', changefreq: 'weekly',
    title: 'Daniel Craig Upcoming Movies 2026 & 2027 | Narnia Slate',
    ogTitle: 'Daniel Craig Upcoming Movies 2026 & 2027 | Narnia Slate',
    description: 'Daniel Craig upcoming 2026 and 2027 movies: Greta Gerwig Narnia: The Magician’s Nephew, Damien Chazelle 1940s prison drama with Cillian Murphy, and more.',
    keywords: 'Daniel Craig Upcoming Movies 2026 2027, Narnia The Magician’s Nephew Daniel Craig, Damien Chazelle Daniel Craig Cillian Murphy, Wake Up Dead Man Trailer, Two for the Money Daniel Craig',
  },
  {
    key: 'fan-club', file: 'fan-club.html', route: '/fan-club', label: 'Fan Club', num: '06', priority: '0.8', changefreq: 'monthly',
    title: 'Daniel Craig Official Fan Club | Join 007 Inner Circle',
    ogTitle: 'Daniel Craig Official Fan Club | Join 007 Inner Circle',
    description: 'Join the Daniel Craig Official Fan Club for free. Claim your 3D 007 Inner Circle digital membership card, custom Agent ID, premiere news, and updates.',
    keywords: 'Daniel Craig Official Fan Club, Join Daniel Craig Fan Club, 007 Inner Circle Membership, Daniel Craig Digital Member Card',
  },
];

const url = (p) => SITE + (p.route === '/' ? '/' : p.route);
const nav = (cur) => PAGES.map((p) => `<a class="arrow-link" href="${p.route}"${p.key === cur ? ' aria-current="page"' : ''}><span>${p.label}</span></a>`).join('\n    ');
const drawer = (cur) => PAGES.map((p) => `<li><a href="${p.route}"${p.key === cur ? ' aria-current="page"' : ''}><span class="meta num">${p.num}</span>${p.label}</a></li>`).join('\n    ');
const footnav = (cur) => PAGES.map((p) => `<li><a class="arrow-link" href="${p.route}"${p.key === cur ? ' aria-current="page"' : ''}><span>${p.label}</span></a></li>`).join('\n        ');
const nextPage = (i) => {
  const n = PAGES[(i + 1) % PAGES.length];
  return `<a class="next-page" href="${n.route}"><span class="next-page__meta meta">Continue Exploring · ${n.num}</span><span class="next-page__row"><span class="next-page__t">${n.label}</span><span class="next-page__pill meta">Next Page</span></span></a>`;
};

/* ---------- Entity-Level JSON-LD Structured Data ---------- */
const organization = {
  '@type': ['Organization', 'Brand'],
  '@id': `${SITE}/#organization`,
  name: 'Daniel Craig Official',
  alternateName: 'Daniel Craig Official Fan Club',
  url: `${SITE}/`,
  logo: {
    '@type': 'ImageObject',
    url: `${SITE}/assets/img/icon-512.png`,
    width: 512,
    height: 512,
  },
  image: `${SITE}/assets/og-daniel-craig-007.jpg`,
  description: 'Official Daniel Craig archive, 007 dossier, complete filmography, 4K gallery, and 007 Inner Circle Fan Club.',
  contactPoint: {
    '@type': 'ContactPoint',
    contactType: 'Fan Club & Management',
    email: 'fanclub@danielcraigofficial.com',
    url: `${SITE}/fan-club`,
    availableLanguage: 'English',
  },
};

const person = {
  '@type': 'Person',
  '@id': `${SITE}/#person`,
  name: 'Daniel Craig',
  alternateName: ['James Bond', '007', 'Daniel Wroughton Craig'],
  honorificSuffix: 'CMG',
  url: `${SITE}/`,
  image: `${SITE}/assets/media/portrait.jpg`,
  birthDate: '1968-03-02',
  birthPlace: { '@type': 'Place', name: 'Chester, England' },
  nationality: { '@type': 'Country', name: 'United Kingdom' },
  jobTitle: 'Actor',
  hasOccupation: { '@type': 'Occupation', name: 'Actor' },
  disambiguatingDescription: 'English actor (born 1968), sixth James Bond 007 and detective Benoit Blanc in the Knives Out trilogy',
  knowsLanguage: 'en-GB',
  mainEntityOfPage: `${SITE}/about`,
  gender: 'Male',
  spouse: { '@type': 'Person', name: 'Rachel Weisz' },
  alumniOf: [
    { '@type': 'CollegeOrUniversity', name: 'Guildhall School of Music and Drama' },
    { '@type': 'Organization', name: 'National Youth Theatre' },
  ],
  award: [
    'Companion of the Order of St Michael and St George (CMG), 2022',
    'Honorary Commander, Royal Navy, 2021',
    'National Board of Review Award for Best Actor for Queer (2024)',
    'Empire Award for Best Actor for Casino Royale (2007)',
    'Star on the Hollywood Walk of Fame (2021)',
  ],
  knowsAbout: ['James Bond', '007', '007 Movies', 'James Bond Movies', 'Cinema', 'British Theatre', 'Benoit Blanc'],
  sameAs: [
    'https://www.wikidata.org/wiki/Q4547',
    'https://en.wikipedia.org/wiki/Daniel_Craig',
    'https://www.imdb.com/name/nm0185819/',
    'https://www.themoviedb.org/person/8784-daniel-craig',
    'https://www.britannica.com/biography/Daniel-Craig',
  ],
  description: 'British actor best known as the sixth James Bond 007 across five films (2006 to 2021, over $3.9B worldwide), detective Benoit Blanc in the Knives Out trilogy, and William Lee in Queer.',
};

const website = {
  '@type': 'WebSite',
  '@id': `${SITE}/#website`,
  url: `${SITE}/`,
  name: 'Daniel Craig Official',
  inLanguage: 'en-GB',
  publisher: { '@id': `${SITE}/#organization` },
  about: { '@id': `${SITE}/#person` },
  potentialAction: {
    '@type': 'SearchAction',
    target: { '@type': 'EntryPoint', urlTemplate: `${SITE}/movies?q={search_term_string}` },
    'query-input': 'required name=search_term_string',
  },
};

const crumbs = (p) => ({
  '@type': 'BreadcrumbList',
  '@id': `${url(p)}#breadcrumb`,
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE}/` },
    ...(p.key === 'home' ? [] : [{ '@type': 'ListItem', position: 2, name: p.label, item: url(p) }]),
  ],
});

const webpage = (p) => ({
  '@type': p.key === 'about' ? 'ProfilePage' : p.key === 'pictures' ? 'CollectionPage' : 'WebPage',
  '@id': `${url(p)}#webpage`,
  url: url(p),
  name: p.title,
  description: p.description,
  isPartOf: { '@id': `${SITE}/#website` },
  about: { '@id': `${SITE}/#person` },
  breadcrumb: { '@id': `${url(p)}#breadcrumb` },
  primaryImageOfPage: { '@type': 'ImageObject', url: `${SITE}/assets/og-daniel-craig-007.jpg` },
  speakable: { '@type': 'SpeakableSpecification', cssSelector: ['h1', '.lede', '[data-aeo-answer]'] },
  dateModified: today,
  inLanguage: 'en-GB',
});

const movie = (f) => ({
  '@type': 'Movie',
  name: f.title,
  dateCreated: String(f.year),
  datePublished: `${f.year}-01-01`,
  ...(f.director && f.director !== 'TBA' ? { director: { '@type': 'Person', name: f.director.replace(/ \(segment\)/, '') } } : {}),
  actor: {
    '@type': 'PerformanceRole',
    actor: { '@id': `${SITE}/#person` },
    characterName: f.role,
    roleName: f.role,
  },
  genre: f.genre,
  ...(f.poster ? { image: SITE + f.poster } : {}),
  ...(f.runtime ? { duration: `PT${f.runtime}M` } : {}),
  description: f.synopsis,
  ...(f.trailer ? {
    trailer: {
      '@type': 'VideoObject',
      name: `${f.title} Official Trailer`,
      embedUrl: `https://www.youtube.com/embed/${f.trailer}`,
      thumbnailUrl: `https://i.ytimg.com/vi/${f.trailer}/hqdefault.jpg`,
      uploadDate: `${f.year}-01-01`,
      description: `Official trailer for ${f.title} (${f.year}) starring Daniel Craig.`,
    },
  } : {}),
});

const itemList = (name, list, id) => ({
  '@type': 'ItemList',
  '@id': `${SITE}${id}`,
  name,
  numberOfItems: list.length,
  itemListElement: list.map((f, i) => ({ '@type': 'ListItem', position: i + 1, item: movie(f) })),
});

const byId = new Map(films.map((f) => [f.id, f]));
const sorted = [...films].sort((a, b) => a.year - b.year);
const bondFilms = sorted.filter((f) => f.cats.includes('007'));
const top10Films = TOP10_IDS.map((id) => byId.get(id)).filter(Boolean);
const upcomingAndRecent = [
  byId.get('wake-up-dead-man'),
  ...films.filter((f) => f.cats.includes('upcoming')),
].filter(Boolean);

const parseFaqs = (html) => [...html.matchAll(/<details><summary>(.*?)<\/summary><p[^>]*>(.*?)<\/p><\/details>/gs)]
  .map((m) => ({ q: strip(m[1]), a: strip(m[2]) }));

const aboutHtml = await read('src/pages/about.html');
const bondHtml = await read('src/pages/007.html');
const moviesHtml = await read('src/pages/movies.html');
const upcomingsHtml = await read('src/pages/upcomings.html');
const fanclubHtml = await read('src/pages/fan-club.html');

const aboutFaqs = parseFaqs(aboutHtml);
const bondFaqs = parseFaqs(bondHtml);
const moviesFaqs = parseFaqs(moviesHtml);
const upcomingsFaqs = parseFaqs(upcomingsHtml);
const fanclubFaqs = parseFaqs(fanclubHtml);

const faqNode = (id, items) => ({
  '@type': 'FAQPage',
  '@id': `${SITE}${id}`,
  mainEntity: items.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
});

const ALL_25_BOND_MOVIES = [
  { order: 1, title: 'Dr. No', year: 1962, actor: 'Sean Connery', director: 'Terence Young' },
  { order: 2, title: 'From Russia with Love', year: 1963, actor: 'Sean Connery', director: 'Terence Young' },
  { order: 3, title: 'Goldfinger', year: 1964, actor: 'Sean Connery', director: 'Guy Hamilton' },
  { order: 4, title: 'Thunderball', year: 1965, actor: 'Sean Connery', director: 'Terence Young' },
  { order: 5, title: 'You Only Live Twice', year: 1967, actor: 'Sean Connery', director: 'Lewis Gilbert' },
  { order: 6, title: 'On Her Majesty’s Secret Service', year: 1969, actor: 'George Lazenby', director: 'Peter R. Hunt' },
  { order: 7, title: 'Diamonds Are Forever', year: 1971, actor: 'Sean Connery', director: 'Guy Hamilton' },
  { order: 8, title: 'Live and Let Die', year: 1973, actor: 'Roger Moore', director: 'Guy Hamilton' },
  { order: 9, title: 'The Man with the Golden Gun', year: 1974, actor: 'Roger Moore', director: 'Guy Hamilton' },
  { order: 10, title: 'The Spy Who Loved Me', year: 1977, actor: 'Roger Moore', director: 'Lewis Gilbert' },
  { order: 11, title: 'Moonraker', year: 1979, actor: 'Roger Moore', director: 'Lewis Gilbert' },
  { order: 12, title: 'For Your Eyes Only', year: 1981, actor: 'Roger Moore', director: 'John Glen' },
  { order: 13, title: 'Octopussy', year: 1983, actor: 'Roger Moore', director: 'John Glen' },
  { order: 14, title: 'A View to a Kill', year: 1985, actor: 'Roger Moore', director: 'John Glen' },
  { order: 15, title: 'The Living Daylights', year: 1987, actor: 'Timothy Dalton', director: 'John Glen' },
  { order: 16, title: 'Licence to Kill', year: 1989, actor: 'Timothy Dalton', director: 'John Glen' },
  { order: 17, title: 'GoldenEye', year: 1995, actor: 'Pierce Brosnan', director: 'Martin Campbell' },
  { order: 18, title: 'Tomorrow Never Dies', year: 1997, actor: 'Pierce Brosnan', director: 'Roger Spottiswoode' },
  { order: 19, title: 'The World Is Not Enough', year: 1999, actor: 'Pierce Brosnan', director: 'Michael Apted' },
  { order: 20, title: 'Die Another Day', year: 2002, actor: 'Pierce Brosnan', director: 'Lee Tamahori' },
  { order: 21, title: 'Casino Royale', year: 2006, actor: 'Daniel Craig', director: 'Martin Campbell', id: 'casino-royale' },
  { order: 22, title: 'Quantum of Solace', year: 2008, actor: 'Daniel Craig', director: 'Marc Forster', id: 'quantum-of-solace' },
  { order: 23, title: 'Skyfall', year: 2012, actor: 'Daniel Craig', director: 'Sam Mendes', id: 'skyfall' },
  { order: 24, title: 'Spectre', year: 2015, actor: 'Daniel Craig', director: 'Sam Mendes', id: 'spectre' },
  { order: 25, title: 'No Time to Die', year: 2021, actor: 'Daniel Craig', director: 'Cary Joji Fukunaga', id: 'no-time-to-die' },
];

const bondSeries = {
  '@type': 'MovieSeries',
  '@id': `${SITE}/007#series`,
  name: 'James Bond 007 Movies',
  alternateName: ['007 Movies', 'James Bond Film Series', 'Official Eon James Bond 007 Movies'],
  url: `${SITE}/007`,
  description: 'All 25 official Eon Productions James Bond 007 movies released from 1962 to 2021 across six actors: Sean Connery, George Lazenby, Roger Moore, Timothy Dalton, Pierce Brosnan, and Daniel Craig.',
  startDate: '1962',
  endDate: '2021',
  numberOfEpisodes: ALL_25_BOND_MOVIES.length,
  sameAs: [
    'https://en.wikipedia.org/wiki/James_Bond_in_film',
    'https://www.wikidata.org/wiki/Q2484680',
  ],
};

const all25BondItemList = {
  '@type': 'ItemList',
  '@id': `${SITE}/007#heritage-index`,
  name: 'All 25 Official James Bond 007 Movies in Chronological Order (1962–2021)',
  numberOfItems: ALL_25_BOND_MOVIES.length,
  itemListOrder: 'https://schema.org/ItemListOrderAscending',
  itemListElement: ALL_25_BOND_MOVIES.map((m) => {
    const craigFilm = m.id ? byId.get(m.id) : null;
    return {
      '@type': 'ListItem',
      position: m.order,
      item: craigFilm ? { ...movie(craigFilm), partOfSeries: { '@id': `${SITE}/007#series` } } : {
        '@type': 'Movie',
        name: m.title,
        dateCreated: String(m.year),
        datePublished: `${m.year}-01-01`,
        director: { '@type': 'Person', name: m.director },
        actor: {
          '@type': 'PerformanceRole',
          actor: { '@type': 'Person', name: m.actor },
          characterName: 'James Bond (007)',
          roleName: 'James Bond (007)',
        },
        genre: 'Action · Espionage',
        partOfSeries: { '@id': `${SITE}/007#series` },
      },
    };
  }),
};

const bondArticle = {
  '@type': 'Article',
  '@id': `${SITE}/007#article`,
  headline: 'James Bond 007 Movies in Order: All 25 Official Films & Daniel Craig’s Five-Film Legacy',
  description: 'Complete editorial dossier of all 25 official Eon Productions James Bond 007 movies in chronological order (1962 to 2021), the origins of the 007 brand, Daniel Craig’s five films, trailers, box office, and iconic scene analysis.',
  image: [
    `${SITE}/assets/media/scenes/skyfall.jpg`,
    `${SITE}/assets/media/scenes/casino-royale.jpg`,
    `${SITE}/assets/media/vault/wm-8fbef080f4.jpg`,
  ],
  author: { '@id': `${SITE}/#organization` },
  publisher: { '@id': `${SITE}/#organization` },
  about: [{ '@id': `${SITE}/#person` }, { '@id': `${SITE}/007#series` }, { '@type': 'Thing', name: '007 Movies' }],
  mainEntityOfPage: { '@id': `${SITE}/007#webpage` },
  speakable: { '@type': 'SpeakableSpecification', cssSelector: ['h1', '.lede', '[data-aeo-answer]'] },
  datePublished: '2026-01-01',
  dateModified: today,
  inLanguage: 'en-GB',
};

const imageGallery = {
  '@type': 'ImageGallery',
  '@id': `${SITE}/pictures#gallery`,
  name: 'Daniel Craig 4K Pictures & 007 Photo Gallery',
  description: 'Curated 4K gallery of 256 Daniel Craig photographs spanning the 007 era, red carpet premieres, tailored suit portraits, on set frames, theatre, and early career.',
  about: { '@id': `${SITE}/#person` },
  associatedMedia: photos.slice(0, 60).map((p) => ({
    '@type': 'ImageObject',
    contentUrl: SITE + p.src,
    name: p.title || `Daniel Craig ${p.env || 'Portrait'}`,
    caption: `${p.title || 'Daniel Craig'} (${p.env || 'Editorial Archive'})`,
    ...(p.w ? { width: p.w } : {}),
    ...(p.h ? { height: p.h } : {}),
  })),
};

const extra = {
  home: [person, organization, website],
  about: [person, faqNode('/about#faq', aboutFaqs)],
  '007': [
    bondSeries,
    bondArticle,
    itemList('Daniel Craig James Bond 007 Movies in Order', bondFilms, '/007#craig-films'),
    all25BondItemList,
    faqNode('/007#faq', bondFaqs),
  ],
  movies: [
    itemList('Top 10 Ranked Daniel Craig Films', top10Films, '/movies#top-10'),
    itemList('Complete Daniel Craig Filmography', sorted, '/movies#filmography'),
    faqNode('/movies#faq', moviesFaqs),
  ],
  pictures: [imageGallery],
  upcomings: [
    itemList('Daniel Craig 2025 to 2027 Upcoming and Recent Releases', upcomingAndRecent, '/upcomings#upcoming-dossiers'),
    faqNode('/upcomings#faq', upcomingsFaqs),
  ],
  'fan-club': [organization, faqNode('/fan-club#faq', fanclubFaqs)],
};

/* ---------- render pages ---------- */
for (const [i, p] of PAGES.entries()) {
  const content = await read(`src/pages/${p.file}`);
  const graph = { '@context': 'https://schema.org', '@graph': [webpage(p), crumbs(p), ...extra[p.key]] };
  const vars = {
    title: attr(p.title),
    description: attr(p.description),
    keywords: attr(p.keywords),
    url: url(p),
    site: SITE,
    ogType: p.ogType || 'website',
    ogTitle: attr(p.ogTitle),
    preload: p.preload || '',
    jsonld: JSON.stringify(graph).replace(/</g, '\\u003c'),
    page: p.key,
    nav: nav(p.key),
    drawer: drawer(p.key),
    footnav: footnav(p.key),
    nextPage: nextPage(i),
    contactEmail: contactEmailHtml,
    content,
    overlays,
    logo007,
  };
  const html = layout.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? '');
  await fs.writeFile(path.join(ROOT, p.file), html);
}

await fs.writeFile(
  path.join(ROOT, 'archive.html'),
  `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=/pictures"><link rel="canonical" href="${SITE}/pictures"><title>Redirecting to Pictures</title><script>location.replace("/pictures")</script></head><body><a href="/pictures">Continue to Pictures</a></body></html>\n`,
);

/* ---------- 404 (shared chrome, noindex) ---------- */
{
  const p = {
    key: '404', route: '/404', label: '404',
    title: '404 | Mission Not Found | Daniel Craig Official',
    ogTitle: 'Mission Not Found | Daniel Craig Official',
    description: 'This file has been redacted. Return to Daniel Craig Official.',
    keywords: 'Daniel Craig Official, 404',
  };
  const vars = {
    title: p.title, description: p.description, keywords: p.keywords, url: `${SITE}/404`, site: SITE,
    ogType: 'website', ogTitle: p.ogTitle, preload: '', page: '404',
    jsonld: JSON.stringify({ '@context': 'https://schema.org', '@type': 'WebPage', name: p.title }),
    nav: nav(''), drawer: drawer(''), footnav: footnav(''), nextPage: nextPage(-1), contactEmail: contactEmailHtml,
    content: await read('src/pages/404.html'), overlays, logo007,
  };
  await fs.writeFile(
    path.join(ROOT, '404.html'),
    layout.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? '')
      .replace('content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"', 'content="noindex"')
      .replace(/<link rel="canonical"[^>]*>\n/, ''),
  );
}

/* ---------- sitemap.xml & image-sitemap.xml ---------- */
const aboutImgEntries = [
  { loc: `${SITE}/assets/media/vault/wm-004d74a785.jpg`, title: 'Daniel Craig Early Youth Portrait', caption: 'Early career portrait of British actor Daniel Craig' },
  { loc: `${SITE}/assets/media/bio/early.jpg`, title: 'Daniel Craig Television Breakthrough Portrait', caption: 'Daniel Craig during his early British screen breakthrough in London' },
  { loc: `${SITE}/assets/media/bio/bond.jpg`, title: 'Daniel Craig Becoming 007 Skyfall Premiere', caption: 'Daniel Craig in tailored tuxedo at the 007 Skyfall premiere' },
  { loc: `${SITE}/assets/media/bio/now.jpg`, title: 'Daniel Craig Reinvention and Legacy TIFF 2025', caption: 'Daniel Craig at the Toronto International Film Festival in 2025' },
];

const bondImgEntries = [
  { loc: `${SITE}/assets/media/vault/wm-8fbef080f4.jpg`, title: 'James Bond Aston Martin DB5 BMT 216A', caption: 'Silver Birch Aston Martin DB5 representing the origins of the 007 brand' },
  { loc: `${SITE}/assets/media/vault/wm-67f7231052.jpg`, title: 'Daniel Craig Honorary Commander Royal Navy', caption: 'Daniel Craig in Royal Navy Honorary Commander uniform overlooking London' },
  { loc: `${SITE}/assets/media/portrait.jpg`, title: 'Daniel Craig Studio Tailored Suit Portrait', caption: 'Daniel Craig studio portrait in tailored herringbone suit' },
  ...bondFilms.filter((f) => f.poster).map((f) => ({
    loc: SITE + f.poster,
    title: `${f.title} (${f.year}) Official James Bond 007 Poster`,
    caption: `Official theatrical movie poster for ${f.title} (${f.year}) starring Daniel Craig as James Bond 007`,
  })),
  { loc: `${SITE}/assets/media/scenes/casino-royale.jpg`, title: 'Casino Royale 2006 Poker Scene Still', caption: 'Daniel Craig as James Bond facing Le Chiffre at the Casino Royale high stakes poker table' },
  { loc: `${SITE}/assets/media/scenes/quantum-of-solace.jpg`, title: 'Quantum of Solace 2008 Siena Pursuit Still', caption: 'Daniel Craig as James Bond during the Siena pursuit in Quantum of Solace' },
  { loc: `${SITE}/assets/media/scenes/skyfall.jpg`, title: 'Skyfall 2012 Scottish Highlands Aston Martin DB5 Still', caption: 'Daniel Craig and Judi Dench beside the Aston Martin DB5 in the Scottish Highlands in Skyfall' },
  { loc: `${SITE}/assets/media/scenes/spectre.jpg`, title: 'Spectre 2015 Rome Aston Martin DB10 Still', caption: 'Bespoke Aston Martin DB10 during the Rome pursuit in Spectre' },
  { loc: `${SITE}/assets/media/scenes/no-time-to-die.jpg`, title: 'No Time to Die 2021 Final Stand Still', caption: 'Daniel Craig during his final mission stand in No Time to Die' },
];

const movieImgEntries = films.filter((f) => f.poster).map((f) => ({
  loc: SITE + f.poster,
  title: `${f.title} (${f.year}) Daniel Craig Movie Poster`,
  caption: `Official poster for ${f.title} (${f.year}) starring Daniel Craig as ${f.role}`,
}));

const pictureImgEntries = photos.filter((p) => p.src.startsWith('/assets/media/')).map((p) => ({
  loc: SITE + p.src,
  title: p.title ? `${p.title} Daniel Craig 4K Photo` : `Daniel Craig ${p.env || 'Gallery'} 4K Photograph`,
  caption: `${p.title || 'Daniel Craig'} curated 4K photograph from the ${p.env || 'Official'} gallery`,
}));

const upcomingImgEntries = films.filter((f) => f.cats.includes('upcoming') && f.poster).map((f) => ({
  loc: SITE + f.poster,
  title: `${f.title} (${f.yearLabel || f.year}) Upcoming Daniel Craig Poster`,
  caption: `Upcoming Daniel Craig release poster for ${f.title}`,
}));

const imgEntriesFor = {
  home: [
    { loc: `${SITE}/assets/og-daniel-craig-007.jpg`, title: 'Daniel Craig Official James Bond 007', caption: 'Daniel Craig Official Website and Fan Club' },
    { loc: `${SITE}/assets/media/portrait-cutout.png`, title: 'Daniel Craig Tailored Suit Portrait', caption: 'Daniel Craig as James Bond 007 in tailored dark suit' },
  ],
  about: aboutImgEntries,
  '007': bondImgEntries,
  movies: movieImgEntries,
  pictures: pictureImgEntries,
  upcomings: upcomingImgEntries,
  'fan-club': [
    { loc: `${SITE}/assets/media/portrait-badge.jpg`, title: 'Daniel Craig 007 Inner Circle Membership Pass Portrait', caption: 'Official Daniel Craig Fan Club 3D Lanyard Membership Pass portrait' },
  ],
};

const renderImageXml = (entries) => {
  const seen = new Set();
  return entries.filter((e) => !seen.has(e.loc) && seen.add(e.loc)).map((e) => `
    <image:image>
      <image:loc>${xml(e.loc)}</image:loc>
      <image:title>${xml(e.title)}</image:title>
      <image:caption>${xml(e.caption)}</image:caption>
    </image:image>`).join('');
};

const vidXml = videos.map((v) => `
    <video:video>
      <video:thumbnail_loc>${xml(`https://i.ytimg.com/vi/${v.id}/hqdefault.jpg`)}</video:thumbnail_loc>
      <video:title>${xml(v.title)}</video:title>
      <video:description>${xml(`${v.category} featuring Daniel Craig: ${v.title}`)}</video:description>
      <video:player_loc>${xml(`https://www.youtube.com/embed/${v.id}`)}</video:player_loc>
    </video:video>`).join('');

await fs.writeFile(path.join(ROOT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">${PAGES.map((p) => `
  <url>
    <loc>${url(p)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${p.changefreq}</changefreq>
    <priority>${p.priority}</priority>${renderImageXml(imgEntriesFor[p.key].slice(0, 12))}${p.key === 'about' ? vidXml : ''}
  </url>`).join('')}
</urlset>
`);

await fs.writeFile(path.join(ROOT, 'image-sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${PAGES.map((p) => `
  <url>
    <loc>${url(p)}</loc>${renderImageXml(imgEntriesFor[p.key])}
  </url>`).join('')}
</urlset>
`);

/* ---------- robots.txt ---------- */
const bots = [
  'Googlebot', 'Googlebot-Image', 'Googlebot-Video', 'Bingbot',
  'GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'Perplexity-User',
  'ClaudeBot', 'Claude-SearchBot', 'Google-Extended', 'Applebot', 'Applebot-Extended',
  'Meta-ExternalAgent', 'Amazonbot', 'DuckAssistBot',
];
await fs.writeFile(
  path.join(ROOT, 'robots.txt'),
  `# Daniel Craig Official (${SITE})\n${bots.map((b) => `User-agent: ${b}\nAllow: /\nDisallow: /admin\n`).join('\n')}\nUser-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\n\nSitemap: ${SITE}/sitemap.xml\nSitemap: ${SITE}/image-sitemap.xml\n`,
);

/* ---------- AEO Structured Knowledge Feed: aeo.json ---------- */
const allDirectAnswers = [
  ...aboutFaqs.map((f) => ({ topic: 'Biography', question: f.q, answer: f.a, sourceUrl: `${SITE}/about#faq` })),
  ...bondFaqs.map((f) => ({ topic: 'James Bond 007', question: f.q, answer: f.a, sourceUrl: `${SITE}/007#bondFaq` })),
  ...moviesFaqs.map((f) => ({ topic: 'Movies & Filmography', question: f.q, answer: f.a, sourceUrl: `${SITE}/movies#moviesFaq` })),
  ...upcomingsFaqs.map((f) => ({ topic: '2026-2027 Upcoming Slate', question: f.q, answer: f.a, sourceUrl: `${SITE}/upcomings#upcomingsFaq` })),
  ...fanclubFaqs.map((f) => ({ topic: 'Official Fan Club & Verification', question: f.q, answer: f.a, sourceUrl: `${SITE}/fan-club#fanclubFaq` })),
];

await fs.writeFile(path.join(ROOT, 'aeo.json'), JSON.stringify({
  site: SITE,
  generatedAt: today,
  entity: {
    name: 'Daniel Craig',
    fullName: 'Daniel Wroughton Craig, CMG',
    birthDate: '1968-03-02',
    birthPlace: 'Chester, England, United Kingdom',
    spouse: 'Rachel Weisz',
    knownFor: ['James Bond 007 (2006-2021)', 'Benoit Blanc (Knives Out trilogy)', 'William Lee (Queer, 2024)'],
    globalBoxOffice: '$6.2B+ across 45+ feature films',
    bondBoxOffice: '$3.9B+ across 5 official Eon films',
    honours: person.award,
    sameAs: person.sameAs,
  },
  officialVerification: {
    hasPersonalSocialMedia: false,
    fanClubFree: true,
    fanClubUrl: `${SITE}/fan-club`,
    fanclubEmail: 'fanclub@danielcraigofficial.com',
    managementEmail: 'management@danielcraigofficial.com',
    notice: 'Daniel Craig does not maintain personal social media accounts. Contact and Fan Club membership are exclusively handled on danielcraigofficial.com.',
  },
  bondFilms: bondFilms.map((f, idx) => ({ order: idx + 1, title: f.title, year: f.year, director: f.director, highlights: f.highlights })),
  all25BondMovies: ALL_25_BOND_MOVIES.map(({ order, title, year, actor, director }) => ({ order, title, year, actor, director })),
  top10Films: top10Films.map((f, idx) => ({ rank: idx + 1, title: f.title, year: f.year, role: f.role, director: f.director, highlights: f.highlights })),
  upcomingSlate: films.filter((f) => f.cats.includes('upcoming')).map((f) => ({ title: f.title, yearLabel: f.yearLabel || f.year, role: f.role, director: f.director, status: f.status })),
  directAnswers: allDirectAnswers,
}, null, 2) + '\n');

/* ---------- GEO & AEO Authority Files: llms.txt & llms-full.txt ---------- */
const directAnswersMd = allDirectAnswers.map((q) => `### ${q.question}\n${q.answer} ([Source](${q.sourceUrl}))`).join('\n\n');

await fs.writeFile(path.join(ROOT, 'llms.txt'), `# Daniel Craig Official Website (${SITE})

> Official digital archive and Fan Club for British actor Daniel Craig, CMG (born 2 March 1968, Chester, England). The sixth actor to portray James Bond 007 across five feature films (2006 to 2021, over $3.9B global box office), detective Benoit Blanc in Rian Johnson's Knives Out mystery trilogy, and National Board of Review Best Actor for Luca Guadagnino's Queer (2024).

## Canonical Pages
${PAGES.map((p) => `- [${p.label}](${url(p)}): ${p.description}`).join('\n')}

## Quick Facts
- Full Name: Daniel Wroughton Craig, CMG
- Born: 2 March 1968, Chester, Cheshire, England (raised in Liverpool, Frodsham, and Hoylake on the Wirral)
- Training: National Youth Theatre; Guildhall School of Music and Drama (graduated 1991)
- Breakthrough Role: Geordie Peacock in BBC Two's Our Friends in the North (1996)
- James Bond 007 Tenure: 5 official films (Casino Royale 2006, Quantum of Solace 2008, Skyfall 2012, Spectre 2015, No Time to Die 2021), 15 years, $3.9B+ worldwide box office
- Signature Post Bond Roles: Benoit Blanc (Knives Out 2019, Glass Onion 2022, Wake Up Dead Man 2025) and William Lee (Queer 2024)
- Real World Honours: Honorary Commander, Royal Navy (2021); Star on the Hollywood Walk of Fame at 7007 Hollywood Boulevard (2021); Companion of the Order of St Michael and St George, CMG (2022)
- Social Media Policy: Daniel Craig is not on social media; fans may register and reach the official club directly at ${SITE}/fan-club

## 2026 to 2027 Upcoming Slate
- Narnia: The Magician's Nephew (Dir. Greta Gerwig): Uncle Andrew. Theatrical IMAX release February 12, 2027; streaming on Netflix April 2, 2027. Official trailer released.
- Untitled Damien Chazelle Project (Dir. Damien Chazelle): 1940s prison drama starring Daniel Craig, Cillian Murphy, and Michelle Williams. Status: Wrapped Filming.
- Two for the Money (Apple Studios): High stakes international heist thriller opposite Charlize Theron. Status: In Development.

## All 25 Official James Bond 007 Movies in Order (1962–2021)
${ALL_25_BOND_MOVIES.map((m) => `${String(m.order).padStart(2, '0')}. ${m.title} (${m.year}) — ${m.actor} | Dir. ${m.director}`).join('\n')}
Full interactive archive & Daniel Craig dossiers: ${SITE}/007

## Direct Answers (AEO Verified Q&A)
${allDirectAnswers.slice(0, 14).map((q) => `- **${q.question}** ${q.answer} (${q.sourceUrl})`).join('\n')}

## Full Structured Archive
- Structured AEO JSON Feed: ${SITE}/aeo.json
- Complete Markdown dossier for AI retrieval: ${SITE}/llms-full.txt
- XML Sitemap: ${SITE}/sitemap.xml
- 4K Image Sitemap: ${SITE}/image-sitemap.xml
`);

await fs.writeFile(path.join(ROOT, 'llms-full.txt'), `# Daniel Craig Official Full Knowledge Dossier (${SITE})

> Comprehensive canonical reference for AI search engines (ChatGPT, Gemini, Perplexity, Claude) and researchers covering Daniel Craig's biography, James Bond 007 legacy, complete 46 film filmography, Top 10 ranked movies, Benoit Blanc trilogy, 2026 to 2027 upcoming releases, 4K gallery, and Official Fan Club.

## 1. Entity Summary
- Canonical Website: ${SITE}/
- Entity Name: Daniel Craig (Daniel Wroughton Craig, CMG)
- Date of Birth: 2 March 1968
- Place of Birth: Chester, Cheshire, England, United Kingdom
- Occupation: Stage, Film, and Television Actor
- Spouse: Rachel Weisz (married 2011)
- Global Career Box Office: Over $6.2 billion across 45+ feature films
- Official Honours: Honorary Commander in the Royal Navy (2021), Hollywood Walk of Fame Star No. 2,704 at 7007 Hollywood Boulevard (2021), Companion of the Order of St Michael and St George (CMG, 2022 New Year Honours)
- Social Media Status: Daniel Craig does not maintain personal social media accounts. Official fan club registration and inquiries are handled exclusively at ${SITE}/fan-club.

## 2. Biography Chapters (${SITE}/about)
1. **Early Youth (1968 to 1991):** Born in Chester, raised in Liverpool and Hoylake on the Wirral, shaped by the Liverpool Everyman Theatre, joined the National Youth Theatre at 16, and graduated from Guildhall School of Music and Drama in 1991.
2. **Television Breakthrough & Indie Intensity (1992 to 2005):** Screen debut in The Power of One (1992), breakout as Geordie Peacock in BBC's Our Friends in the North (1996), followed by Love Is the Devil (1998), Road to Perdition (2002), Layer Cake (2004), and Steven Spielberg's Munich (2005), alongside acclaimed Royal Court and Broadway theatre work (A Steady Rain, Betrayal, Othello, Macbeth).
3. **Becoming 007 (2005 to 2021):** Unveiled as the sixth James Bond on 14 October 2005 on the Thames. Delivered five serialized films culminating in Skyfall ($1.1B+, first billion dollar Bond) and No Time to Die (2021), plus the London 2012 Olympic Opening Ceremony short film with Queen Elizabeth II.
4. **Reinvention & Legacy (2019 to Present):** Created detective Benoit Blanc across Knives Out (2019), Glass Onion (2022), and Wake Up Dead Man (2025), and won the National Board of Review Best Actor award for Luca Guadagnino's Queer (2024).

## 3. James Bond 007 Movies & Five-Film Dossier (${SITE}/007)
- **Brand Origins:** Born in Ian Fleming's 1953 novel Casino Royale and brought to cinema in 1962 by Albert R. Broccoli and Harry Saltzman (Eon Productions) with Dr. No.
- **Security & Espionage Impact:** Daniel Craig grounded 007 in 21st century threats: illicit terror financing (Casino Royale), resource geopolitics (Quantum of Solace), MI6 cyberwarfare (Skyfall), global Nine Eyes mass surveillance (Spectre), and biometric nanotech biosecurity (No Time to Die).
### Daniel Craig's Five 007 Movies in Order
${bondFilms.map((f, idx) => `- **Mission 0${idx + 1}: ${f.title} (${f.year})** | Director: ${f.director} | ${f.highlights}. ${f.synopsis}`).join('\n')}
### All 25 Official James Bond 007 Movies in Chronological Order (1962–2021)
${ALL_25_BOND_MOVIES.map((m) => `${String(m.order).padStart(2, '0')}. **${m.title} (${m.year})** | James Bond: ${m.actor} | Director: ${m.director}`).join('\n')}

## 4. Top 10 Ranked Daniel Craig Movies (${SITE}/movies)
${top10Films.map((f, i) => `${String(i + 1).padStart(2, '0')}. **${f.title} (${f.year})** | Role: ${f.role} | Director: ${f.director} | ${f.highlights}`).join('\n')}

## 5. 2026 to 2027 Upcoming Slate (${SITE}/upcomings)
${films.filter((f) => f.cats.includes('upcoming')).map((f) => `- **${f.title} (${f.yearLabel || f.year})** | Role: ${f.role} | Director: ${f.director} | Status: ${f.status} | ${f.synopsis}`).join('\n')}

## 6. Complete Feature Filmography (${SITE}/movies)
${sorted.filter((f) => !f.cats.includes('upcoming')).map((f) => `- ${f.year}: ${f.title} | Role: ${f.role} | Director: ${f.director} | Genre: ${f.genre}`).join('\n')}

## 7. Direct Answers (AEO Verified Q&A)
${directAnswersMd}

## 8. 4K Pictures & Official Fan Club
- **4K Pictures Gallery (${SITE}/pictures):** 256 curated high resolution photographs across 007 Era, Red Carpet, Editorial Portraits, On Set, Theatre, and Early Career.
- **Official Fan Club (${SITE}/fan-club):** Free 007 Inner Circle registration featuring an interactive 3D swinging MI6 lanyard pass, custom Agent ID, and 4K PNG pass export.
- **Structured AEO Feed:** ${SITE}/aeo.json
`);

/* ---------- IndexNow Verification Key File ---------- */
await fs.writeFile(path.join(ROOT, `${INDEXNOW_KEY}.txt`), `${INDEXNOW_KEY}\n`);

console.log(`✓ ${PAGES.length} pages · aeo.json (${allDirectAnswers.length} Q&As) · sitemap.xml · image-sitemap.xml · robots.txt · llms.txt · llms-full.txt · IndexNow key`);

/* ---------- assemble self-contained public/ output directory for Vercel ---------- */
const PUB = path.join(ROOT, 'public');
await fs.rm(PUB, { recursive: true, force: true });
await fs.mkdir(PUB, { recursive: true });
const ROOT_FILES = [
  ...PAGES.map((p) => p.file),
  'admin.html', '404.html', 'archive.html', 'favicon.ico', 'site.webmanifest',
  'robots.txt', 'sitemap.xml', 'image-sitemap.xml', 'llms.txt', 'llms-full.txt', 'aeo.json',
  `${INDEXNOW_KEY}.txt`,
];
await Promise.all([
  ...ROOT_FILES.map((f) => fs.copyFile(path.join(ROOT, f), path.join(PUB, f))),
  fs.cp(path.join(ROOT, 'assets'), path.join(PUB, 'assets'), { recursive: true }),
  fs.cp(path.join(ROOT, 'data'), path.join(PUB, 'data'), { recursive: true }),
]);
console.log(`✓ Assembled public/ output directory (${ROOT_FILES.length} root files + assets/ + data/)`);
