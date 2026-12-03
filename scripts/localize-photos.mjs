#!/usr/bin/env node
// Self-hosts the photo-vault thumbnails (Wikimedia Commons) so the gallery never depends on
// third-party hotlinking or rate limits. Attribution metadata is kept in data/photos.json.
//   node scripts/localize-photos.mjs
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'assets', 'media', 'vault');
const UA = 'DanielCraigFanSite/1.0 (https://github.com/; media verification script) node-fetch';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const file = path.join(ROOT, 'data', 'photos.json');
const photos = JSON.parse(await fs.readFile(file, 'utf8'));
await fs.mkdir(OUT, { recursive: true });

let done = 0, failed = 0;
for (const p of photos) {
  if (p.source !== 'Wikimedia Commons' || p.src.startsWith('/')) continue;
  const dest = path.join(OUT, `${p.id}.jpg`);
  const have = await fs.stat(dest).then((s) => s.size > 2000, () => false);
  if (!have) {
    let ok = false;
    for (let i = 0; i < 6 && !ok; i++) {
      const r = await fetch(p.src.split('?')[0], { headers: { 'User-Agent': UA } }).catch(() => null);
      if (r?.status === 429 || !r) { await sleep(5000 * (i + 1)); continue; }
      if (!r.ok) break;
      await fs.writeFile(dest, Buffer.from(await r.arrayBuffer())); ok = true;
    }
    if (!ok) { failed++; console.warn('✗', p.id, p.src); continue; }
    await sleep(700);
  }
  p.remote = p.src.split('?')[0];
  p.src = `/assets/media/vault/${p.id}.jpg`;
  if (p.full) p.full = p.full.split('?')[0];
  done++;
}
await fs.writeFile(file, JSON.stringify(photos, null, 1));
console.log(`✓ ${done} vault photos self-hosted · ${failed} failed`);
