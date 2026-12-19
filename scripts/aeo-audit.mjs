#!/usr/bin/env node
// Automated AEO (Answer Engine Optimization) Audit for www.danielcraigofficial.com
//   node scripts/aeo-audit.mjs
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://www.danielcraigofficial.com';

const ALL_PAGES = [
  'index.html', 'about.html', '007.html', 'movies.html', 'pictures.html', 'upcomings.html', 'fan-club.html',
];
const FAQ_PAGES = ['about.html', '007.html', 'movies.html', 'upcomings.html', 'fan-club.html'];

const fails = [];
const pass = (m) => console.log(`  ✓ ${m}`);
const fail = (m) => { fails.push(m); console.log(`  ✗ ${m}`); };
const strip = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

console.log('▸ 1. SpeakableSpecification, Discovery Links & Entity Parity');
for (const file of ALL_PAGES) {
  const html = await fs.readFile(path.join(ROOT, file), 'utf8');
  if (!html.includes(`href="${SITE}/llms.txt"`)) fail(`${file}: missing <link rel="alternate" ... llms.txt>`);
  if (!html.includes(`href="${SITE}/aeo.json"`)) fail(`${file}: missing <link rel="alternate" ... aeo.json>`);

  const rawLd = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
  if (!rawLd) { fail(`${file}: missing JSON-LD`); continue; }
  const graph = JSON.parse(rawLd)['@graph'] || [];
  const hasSpeakable = graph.some((n) => n.speakable?.['@type'] === 'SpeakableSpecification');
  if (!hasSpeakable) fail(`${file}: missing SpeakableSpecification`);

  if (file === 'index.html' || file === 'about.html') {
    const p = graph.find((n) => n['@type'] === 'Person');
    if (!p?.disambiguatingDescription || (p.sameAs || []).length < 4) {
      fail(`${file}: Person node missing disambiguatingDescription or >=4 sameAs links`);
    }
  }
  if (file === 'index.html' || file === 'fan-club.html') {
    const org = graph.find((n) => Array.isArray(n['@type']) && n['@type'].includes('Organization'));
    if (!org?.contactPoint?.email) fail(`${file}: Organization missing contactPoint.email`);
  }

  pass(`${file.padEnd(14)} Speakable + alternate feeds + entity checks OK`);
}

console.log('\n▸ 2. Visible FAQ Parity vs. FAQPage JSON-LD');
for (const file of FAQ_PAGES) {
  const html = await fs.readFile(path.join(ROOT, file), 'utf8');
  const visibleCount = [...html.matchAll(/<details><summary>(.*?)<\/summary><p[^>]*data-aeo-answer[^>]*>(.*?)<\/p><\/details>/gs)].length;
  const rawLd = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
  const graph = JSON.parse(rawLd)['@graph'] || [];
  const faq = graph.find((n) => n['@type'] === 'FAQPage');
  const schemaCount = faq?.mainEntity?.length || 0;
  if (!visibleCount || visibleCount !== schemaCount) {
    fail(`${file}: visible data-aeo-answer FAQs (${visibleCount}) !== FAQPage schema (${schemaCount})`);
  } else {
    pass(`${file.padEnd(14)} ${visibleCount} visible Q&As === ${schemaCount} FAQPage schema items`);
  }
}

console.log('\n▸ 3. Structured aeo.json, llms.txt & AI Crawler robots.txt');
for (const f of ['aeo.json', 'public/aeo.json']) {
  const data = JSON.parse(await fs.readFile(path.join(ROOT, f), 'utf8'));
  if (!Array.isArray(data.directAnswers) || data.directAnswers.length < 20) {
    fail(`${f}: expected >= 20 directAnswers, got ${data.directAnswers?.length || 0}`);
  } else if (data.directAnswers.some((q) => !String(q.sourceUrl || '').startsWith(SITE))) {
    fail(`${f}: some directAnswers missing canonical ${SITE} sourceUrl`);
  } else {
    pass(`${f} valid (${data.directAnswers.length} verified direct answers, canonical citations)`);
  }
}

const llms = await fs.readFile(path.join(ROOT, 'llms.txt'), 'utf8');
const llmsFull = await fs.readFile(path.join(ROOT, 'llms-full.txt'), 'utf8');
if (!llms.includes(`${SITE}/aeo.json`) || !llms.includes('Direct Answers (AEO')) fail('llms.txt missing AEO direct answers or aeo.json link');
else pass('llms.txt links aeo.json and includes Direct Answers section');
if (!llmsFull.includes(`${SITE}/aeo.json`) || !llmsFull.includes('Direct Answers (AEO')) fail('llms-full.txt missing AEO direct answers or aeo.json link');
else pass('llms-full.txt links aeo.json and includes full Direct Answers section');

const robots = await fs.readFile(path.join(ROOT, 'robots.txt'), 'utf8');
const requiredBots = [
  'GPTBot', 'OAI-SearchBot', 'PerplexityBot', 'Perplexity-User',
  'ClaudeBot', 'Google-Extended', 'Applebot-Extended', 'DuckAssistBot',
];
for (const bot of requiredBots) {
  if (!robots.includes(`User-agent: ${bot}`)) fail(`robots.txt missing ${bot}`);
}
if (!robots.includes('Disallow: /admin') || !robots.includes('Disallow: /api/')) {
  fail('robots.txt must disallow /admin and /api/');
}
pass(`robots.txt allows ${requiredBots.length} AI answer-engine crawlers and blocks /admin + /api/`);

if (fails.length) {
  console.log(`\n✗ AEO Audit FAILED (${fails.length} issues)`);
  process.exit(1);
}
console.log('\n✓ ALL AEO AUDIT CHECKS PASSED (0 errors)');
