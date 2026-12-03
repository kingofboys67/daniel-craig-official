#!/usr/bin/env node
// Verifies the 007 logo CTA transition loader (desktop + mobile + back/forward) and
// the frameless 3D hero cutout across 4K, desktop, iPad, and mobile viewports.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const BASE = (process.argv[2] || 'http://localhost:5173').replace(/\/$/, '');
const OUT = process.argv[3] || path.join(os.tmpdir(), 'dc-qa4');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
await fs.mkdir(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'dcqa4-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=9334', `--user-data-dir=${profile}`, '--no-first-run', '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
let ver; for (let i = 0; i < 40 && !ver; i++) { await sleep(250); ver = await fetch('http://127.0.0.1:9334/json/list').then((r) => r.json()).catch(() => null); }
const page = ver.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));

let id = 0; const pending = new Map(); const events = [];
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } else events.push(d); });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: `(async()=>{${expr}})()`, awaitPromise: true, returnByValue: true }); return r.result?.result?.value ?? r.result?.exceptionDetails?.exception?.description; };
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82 }); await fs.writeFile(path.join(OUT, `${name}.jpg`), Buffer.from(r.result.data, 'base64')); };
const errs = () => ({
  consoleErrors: events.filter((e) => e.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(e.params.type)).map((e) => e.params.args.map((a) => a.value ?? a.description).join(' ')),
  exceptions: events.filter((e) => e.method === 'Runtime.exceptionThrown').map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text),
  httpErrors: events.filter((e) => e.method === 'Network.responseReceived' && e.params.response.status >= 400).map((e) => `${e.params.response.status} ${e.params.response.url}`),
  failed: events.filter((e) => e.method === 'Network.loadingFailed' && !/ERR_ABORTED|BLOCKED_BY_CLIENT/.test(e.params.errorText)).map((e) => e.params.errorText),
});

await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable'); await send('Page.enable');

const report = { viewports: {}, transitions: {} };

// 1. Hero frameless 3D cutout check across 4K, desktop, iPad, mobile
for (const [vp, w, h, mobile] of [['4k', 2560, 1440, false], ['desktop', 1440, 900, false], ['ipad', 820, 1180, true], ['mobile', 390, 844, true]]) {
  events.length = 0;
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  await send('Page.navigate', { url: BASE + '/' });
  await sleep(2800);
  await shot(`hero-${vp}`);
  report.viewports[vp] = {
    overflowX: await ev(`return document.documentElement.scrollWidth - innerWidth`),
    cutoutLoaded: await ev(`const i=document.querySelector('.hero__portrait img'); return i ? {src:i.getAttribute('src'), w:i.naturalWidth, h:i.naturalHeight, ok:i.complete&&i.naturalWidth>0} : null`),
    hasSvg007: await ev(`return !!document.querySelector('#transition007 svg.logo-007')`),
    curtainHidden: await ev(`const c=document.getElementById('transition007'); return document.documentElement.classList.contains('is-entered') && !document.documentElement.classList.contains('is-leaving') && getComputedStyle(c).visibility === 'hidden'`),
    ...errs(),
  };
}

// 2. Desktop CTA & Nav 007 transition test + mid-animation screenshot
events.length = 0;
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: BASE + '/' });
await sleep(2400);

// Click "Join Fan Club" hero CTA and capture the 007 loader mid-animation (~320ms)
await ev(`document.querySelector('.hero__ctas a[href="/fan-club"]').click()`);
await sleep(320);
const midLeave = await ev(`return { leaving: document.documentElement.classList.contains('is-leaving'), label: document.querySelector('.curtain__label')?.textContent, svgVisible: getComputedStyle(document.getElementById('transition007')).visibility }`);
await shot('transition-007-mid');
await sleep(1800);
const afterFanClub = await ev(`return { path: location.pathname, entered: document.documentElement.classList.contains('is-entered'), leaving: document.documentElement.classList.contains('is-leaving') }`);
report.transitions.heroJoinFanClub = { midLeave, afterFanClub };

// Click through every top nav link cleanly
const navResults = [];
for (const route of ['/about', '/007', '/movies', '/upcomings', '/']) {
  await ev(`document.querySelector('.bar__nav a[href="${route}"]').click()`);
  await sleep(260);
  const fired = await ev(`return document.documentElement.classList.contains('is-leaving')`);
  await sleep(1600);
  const landed = await ev(`return { path: location.pathname, entered: document.documentElement.classList.contains('is-entered'), leaving: document.documentElement.classList.contains('is-leaving') }`);
  navResults.push({ route, fired, landed });
}
report.transitions.desktopNav = navResults;

// Click "Enter 007 Dossier" CTA, then test browser Back button (bfcache/pageshow safety)
await ev(`document.querySelector('.hero__ctas a[href="/007"]').click()`);
await sleep(1900);
const at007 = await ev(`return location.pathname`);
await ev(`history.back()`);
await sleep(1400);
const afterBack = await ev(`return { path: location.pathname, entered: document.documentElement.classList.contains('is-entered'), leaving: document.documentElement.classList.contains('is-leaving'), hidden: getComputedStyle(document.getElementById('transition007')).visibility }`);
report.transitions.backButtonSafety = { at007, afterBack };
report.transitions.desktopErrors = errs();

// 3. Mobile menu drawer tap + 007 transition test
events.length = 0;
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await send('Page.navigate', { url: BASE + '/' });
await sleep(2400);
await ev(`document.getElementById('menuBtn').click()`);
await sleep(1000);
await shot('mobile-drawer');
await ev(`document.querySelector('.drawer__list a[href="/007"]').click()`);
await sleep(300);
const mobileMid = await ev(`return { leaving: document.documentElement.classList.contains('is-leaving'), label: document.querySelector('.curtain__label')?.textContent }`);
await shot('transition-007-mobile');
await sleep(1800);
const mobileAfter = await ev(`return { path: location.pathname, entered: document.documentElement.classList.contains('is-entered'), leaving: document.documentElement.classList.contains('is-leaving'), ovf: document.documentElement.scrollWidth - innerWidth }`);
report.transitions.mobileDrawerTap = { mobileMid, mobileAfter, ...errs() };

console.log(JSON.stringify(report, null, 2));
ws.close(); chrome.kill();
