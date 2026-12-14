#!/usr/bin/env node
// IndexNow Instant Indexing Submission Script for https://danielcraigofficial.com
// Submits all 7 canonical URLs to api.indexnow.org (fans out to Bing, Yandex, Seznam, Naver, Yep).
//   node scripts/indexnow-submit.mjs             (live POST after deployment)
//   node scripts/indexnow-submit.mjs --dry-run   (prints payload without network call)
const HOST = 'www.danielcraigofficial.com';
const SITE = `https://${HOST}`;
const KEY = 'd7c007e94a1f4c8b92e5a7f31b6d048c';
const KEY_LOCATION = `${SITE}/${KEY}.txt`;

const URL_LIST = [
  `${SITE}/`,
  `${SITE}/about`,
  `${SITE}/007`,
  `${SITE}/movies`,
  `${SITE}/pictures`,
  `${SITE}/upcomings`,
  `${SITE}/fan-club`,
];

const payload = {
  host: HOST,
  key: KEY,
  keyLocation: KEY_LOCATION,
  urlList: URL_LIST,
};

if (process.argv.includes('--dry-run')) {
  console.log('IndexNow dry-run payload:\n' + JSON.stringify(payload, null, 2));
  process.exit(0);
}

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify(payload),
});

const text = await res.text().catch(() => '');
if (!res.ok) {
  console.error(`✗ IndexNow submission failed (${res.status}): ${text}`);
  process.exit(1);
}
console.log(`✓ IndexNow accepted (${res.status}) for ${URL_LIST.length} URLs on ${HOST}`);
