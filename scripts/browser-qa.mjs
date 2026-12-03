#!/usr/bin/env node
// Headless Chrome QA via the DevTools Protocol (no dependencies).
//   node scripts/browser-qa.mjs [url] [outDir]
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const URL_ = process.argv[2] || 'http://localhost:5173/';
const OUT = process.argv[3] || path.join(os.tmpdir(), 'dc-qa');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
await fs.mkdir(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'dcqa-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=9333', `--user-data-dir=${profile}`, '--no-first-run', '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
let ver; for (let i = 0; i < 40 && !ver; i++) { await sleep(250); ver = await fetch('http://127.0.0.1:9333/json/list').then((r) => r.json()).catch(() => null); }
const page = ver.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pending = new Map(); const events = [];
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } else events.push(d); });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: `(async()=>{${expr}})()`, awaitPromise: true, returnByValue: true }); return r.result?.result?.value ?? r.result?.exceptionDetails?.exception?.description; };
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 70 }); await fs.writeFile(path.join(OUT, `${name}.jpg`), Buffer.from(r.result.data, 'base64')); };
const key = async (k) => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code: k, windowsVirtualKeyCode: k === 'Escape' ? 27 : 0 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code: k, windowsVirtualKeyCode: k === 'Escape' ? 27 : 0 }); };
const report = {};

await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable'); await send('Page.enable');

const ROUTES = ['/', '/about', '/007', '/movies', '/upcomings', '/fan-club'];
const BASE = URL_.replace(/\/$/, '');
const go = async (route, wait = 3500) => { await send('Page.navigate', { url: BASE + route }); await sleep(wait); };
const errs = () => ({
  consoleErrors: events.filter((e) => e.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(e.params.type)).map((e) => e.params.args.map((a) => a.value ?? a.description).join(' ')),
  exceptions: events.filter((e) => e.method === 'Runtime.exceptionThrown').map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text),
  httpErrors: events.filter((e) => e.method === 'Network.responseReceived' && e.params.response.status >= 400).map((e) => `${e.params.response.status} ${e.params.response.url}`),
  failed: events.filter((e) => e.method === 'Network.loadingFailed' && !/ERR_ABORTED|BLOCKED_BY_CLIENT/.test(e.params.errorText)).map((e) => e.params.errorText),
});
for (const [name, w, h, mobile] of [['desktop', 1440, 900, false], ['ipad', 820, 1180, true], ['mobile', 390, 844, true]]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  report[name] = {};
  for (const route of ROUTES) {
    events.length = 0;
    await go(route);
    const slug = route === '/' ? 'home' : route.slice(1);
    await shot(`${name}-${slug}-1`);
    const H = await ev(`return document.documentElement.scrollHeight`);
    for (let y = 0; y < H; y += h * 0.85) { await ev(`window.scrollTo(0, ${y})`); await sleep(160); }
    await ev(`window.scrollTo(0, ${Math.round(h * 1.1)})`); await sleep(1200); await shot(`${name}-${slug}-2`);
    report[name][route] = { title: await ev(`return document.title`), active: await ev(`return document.querySelector('.bar__nav [aria-current="page"]')?.textContent || '(none)'`),
      overflowX: await ev(`return document.documentElement.scrollWidth - innerWidth`), heightPx: H, ...errs() };
  }
}
// desktop functional checks across routes
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
const f = {}; events.length = 0;
await go('/');
f.homeWorkRows = await ev(`return document.querySelectorAll('.work__row').length`);
f.homeGates = await ev(`return [...document.querySelectorAll('.gate')].map(a=>a.getAttribute('href')).join(' ')`);
f.homeHasFullSections = await ev(`return ['#catalog','#masonry','#joinForm','#faqList','#missionTrack'].filter(s=>document.querySelector(s)).join(',') || 'none'`);
await ev(`document.querySelector('.work__row').click()`); await sleep(1200);
f.homeWorkModal = await ev(`return document.getElementById('filmModal').classList.contains('is-open') + ' ' + document.getElementById('fmTitle').textContent`);
await key('Escape'); await sleep(500);
// navigate via nav link with curtain transition
await ev(`document.querySelector('.bar__nav a[href="/007"]').click()`); await sleep(3500);
f.navTo007 = await ev(`return location.pathname + ' | entered=' + document.documentElement.classList.contains('is-entered')`);
await ev(`document.querySelector('.mission [data-film="skyfall"]').click()`); await sleep(1200);
f.trailer007 = await ev(`return (document.querySelector('#fmPlayer iframe')?.src||'none').slice(0,60)`);
await key('Escape'); await sleep(500);
// drawer nav
await ev(`document.getElementById('menuBtn').click()`); await sleep(1000);
await ev(`document.querySelector('.drawer__list a[href="/movies"]').click()`); await sleep(3500);
f.drawerToMovies = await ev(`return location.pathname`);
await ev(`document.querySelector('#filmFilters [data-cat="007"]').click()`); await sleep(400);
f.filter007 = await ev(`return document.getElementById('filmCount').textContent`);
await go('/movies?q=knives', 3000);
f.searchParam = await ev(`return document.getElementById('filmCount').textContent`);
await ev(`document.querySelector('#catalog .film[data-film="queer"]').click()`); await sleep(1000);
f.catalogModal = await ev(`return document.getElementById('fmTitle').textContent`); await key('Escape');
await go('/about');
await ev(`document.querySelector('#faqList details summary').click()`); await sleep(300);
f.faqOpen = await ev(`return document.querySelector('#faqList details').open`);
await ev(`document.getElementById('archive').scrollIntoView()`); await sleep(1200);
await ev(`document.querySelector('#masonry .ph').click()`); await sleep(1000);
f.lightbox = await ev(`return document.getElementById('lightbox').classList.contains('is-open')`); await key('Escape'); await sleep(400);
await ev(`document.getElementById('tabVideos').click()`); await sleep(500);
await ev(`document.querySelector('#vgrid .vcard').click()`); await sleep(1000);
f.videoModal = await ev(`return !!document.querySelector('#vmPlayer iframe')`); await key('Escape');
await go('/upcomings');
f.upcomingsCards = await ev(`return document.querySelectorAll('.upc-card').length`);
await go('/fan-club');
await ev(`const n=document.getElementById('f-name'); n.value='QA Tester'; n.dispatchEvent(new Event('input'));
  document.getElementById('f-email').value='qa@example.com'; document.getElementById('f-phone').value='+44 20 7946 0007';
  document.getElementById('f-country').value='United Kingdom'; document.getElementById('f-consent').checked=true;`);
await ev(`document.getElementById('joinBtn').click()`); await sleep(1500);
f.signup = await ev(`return document.querySelector('.confirm')?.innerText.replace(/\s+/g,' ').slice(0,60) || document.getElementById('formStatus').textContent`);
await shot('desktop-fanclub-confirm');
await ev(`document.activeElement?.blur()`); await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 700, y: 400 });
await key('Escape'); await sleep(700); f.fxOn = await ev(`return document.documentElement.classList.contains('fx-on')`);
await key('Escape'); await sleep(300); f.fxOff = await ev(`return !document.documentElement.classList.contains('fx-on')`);
await go('/#movies', 3000); f.legacyHashRedirect = await ev(`return location.pathname`);
await go('/does-not-exist', 2500); f.notFound = await ev(`return document.title`);
f.errors = errs(); f.errors.httpErrors = f.errors.httpErrors.filter((u) => !u.includes('does-not-exist'));
report.functional = f;
console.log(JSON.stringify(report, null, 1));
ws.close(); chrome.kill();
