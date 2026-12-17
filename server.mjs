#!/usr/bin/env node
// Zero-dependency local preview server: static files + POST /api/join.
//   node server.mjs            → http://localhost:5173
import http from 'node:http';
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleJoin } from './lib/join-handler.mjs';
import { handleTrack } from './api/track.js';
import { handleNewsletter } from './api/newsletter.js';
import { handleAdminAuth } from './api/admin/auth.js';
import { handleAdminOverview } from './api/admin/overview.js';
import { handleAdminReply } from './api/admin/reply.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = +(process.env.PORT || 5173);

// load .env.local (highest priority) then .env
for (const envFile of ['.env.local', '.env']) {
  try {
    for (const line of (await fs.readFile(path.join(ROOT, envFile), 'utf8')).split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
  } catch {}
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.mp4': 'video/mp4', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.webmanifest': 'application/manifest+json' };
const BLOCK = /^\/(\.[^/]*|lib|scripts|src|node_modules|server\.mjs|api|package\.json|README\.md|vercel\.json)(\/|$)/;
const hits = new Map();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const t0 = Date.now();
  res.on('finish', () => console.log(`${res.statusCode} ${req.method} ${url.pathname} ${Date.now() - t0}ms`));

  const readJsonBody = async () => {
    let raw = '';
    for await (const c of req) { raw += c; if (raw.length > 3e6) break; }
    try { return raw ? JSON.parse(raw) : {}; } catch { return null; }
  };

  if (url.pathname === '/api/track') {
    if (req.method !== 'POST') { res.writeHead(405, { Allow: 'POST' }); return res.end(); }
    const out = await handleTrack(await readJsonBody(), req.headers, process.env);
    res.writeHead(out.status);
    return res.end();
  }

  if (url.pathname === '/api/newsletter') {
    if (req.method !== 'POST') { res.writeHead(405, { Allow: 'POST' }); return res.end(); }
    const out = await handleNewsletter(await readJsonBody(), process.env, {
      ipCountry: String(req.headers['x-vercel-ip-country'] || '').trim(),
      ipCity: String(req.headers['x-vercel-ip-city'] || '').trim(),
    });
    res.writeHead(out.status, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(out.body));
  }

  if (url.pathname === '/api/admin/auth') {
    const out = await handleAdminAuth(req, res, ['POST', 'PUT'].includes(req.method) ? await readJsonBody() : {}, process.env);
    res.writeHead(out.status, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(out.body));
  }

  if (url.pathname === '/api/admin/overview') {
    if (req.method !== 'GET') { res.writeHead(405, { Allow: 'GET' }); return res.end(); }
    const out = await handleAdminOverview(req, res, url.searchParams.get('range') || '30d', process.env);
    if (!out) return;
    res.writeHead(out.status, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(out.body));
  }

  if (url.pathname === '/api/admin/reply') {
    const out = await handleAdminReply(req, res, ['POST', 'PATCH'].includes(req.method) ? await readJsonBody() : {}, process.env);
    if (!out) return;
    res.writeHead(out.status, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(out.body));
  }

  if (url.pathname === '/api/fanclub-signup' || url.pathname === '/api/join') {
    if (req.method !== 'POST') { res.writeHead(405, { Allow: 'POST' }); return res.end(); }
    const ip = req.socket.remoteAddress; const now = Date.now();
    const h = (hits.get(ip) || []).filter((t) => now - t < 60_000); h.push(now); hits.set(ip, h);
    if (h.length > 8) { res.writeHead(429, { 'Content-Type': 'application/json' }); return res.end('{"ok":false,"error":"Too many requests"}'); }
    const body = await readJsonBody();
    const out = await handleJoin(body, process.env, ROOT, {
      ipCountry: String(req.headers['x-vercel-ip-country'] || '').trim(),
      ipCity: String(req.headers['x-vercel-ip-city'] || '').trim(),
      userAgent: String(req.headers['user-agent'] || '').slice(0, 240),
    });
    res.writeHead(out.status, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify(out.body));
  }

  let p = decodeURIComponent(url.pathname);
  if (BLOCK.test(p)) { res.writeHead(404); return res.end('Not found'); }
  if (p.endsWith('/')) p += 'index.html';
  let file = path.join(ROOT, path.normalize(p));
  if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  let stat = await fs.stat(file).catch(() => null);
  if (!stat && !path.extname(file)) { file += '.html'; stat = await fs.stat(file).catch(() => null); }
  if (!stat || stat.isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
    return createReadStream(path.join(ROOT, '404.html')).pipe(res);
  }
  const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const headers = { 'Content-Type': type, 'Cache-Control': /\.(woff2|jpg|png|mp4|webp)$/.test(file) ? 'public, max-age=86400' : 'no-cache', 'X-Content-Type-Options': 'nosniff' };
  // Range support so <video> can seek
  const range = req.headers.range;
  if (range && type === 'video/mp4') {
    const [s, e] = range.replace('bytes=', '').split('-').map(Number); const end = e || stat.size - 1;
    res.writeHead(206, { ...headers, 'Content-Range': `bytes ${s}-${end}/${stat.size}`, 'Accept-Ranges': 'bytes', 'Content-Length': end - s + 1 });
    return createReadStream(file, { start: s, end }).pipe(res);
  }
  res.writeHead(200, { ...headers, 'Content-Length': stat.size });
  createReadStream(file).pipe(res);
});
const hasResendKey = (process.env.RESEND_API_KEY || '').trim() && !/^re_(your|placeholder|xxx)/i.test((process.env.RESEND_API_KEY || '').trim());
const hasInbox = Boolean(process.env.FANCLUB_INBOX_EMAIL || process.env.MANAGEMENT_INBOX_EMAIL || process.env.ADMIN_NOTIFICATION_EMAIL || process.env.FANCLUB_NOTIFY_TO);
server.listen(PORT, () => console.log(`\n  007 ▸ Daniel Craig site running at http://localhost:${PORT}\n  Fan Club API: POST /api/fanclub-signup (${hasResendKey && hasInbox ? 'Resend active' : 'pre-domain local fallback → .data/submissions.ndjson'})\n`));
