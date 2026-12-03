#!/usr/bin/env node
// QA verification for the wider Carter-inspired CTA buttons across all pages and
// the dangling, swinging, flipping 3D Lanyard Identity Pass on /fan-club.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const BASE = (process.argv[2] || 'http://localhost:5173').replace(/\/$/, '');
const OUT = process.argv[3] || path.join(os.tmpdir(), 'dc-qa5');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
await fs.mkdir(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'dcqa5-'));
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=9337', `--user-data-dir=${profile}`, '--no-first-run', '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
let ver; for (let i = 0; i < 40 && !ver; i++) { await sleep(250); ver = await fetch('http://127.0.0.1:9337/json/list').then((r) => r.json()).catch(() => null); }
const page = ver.find((t) => t.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));

let id = 0; const pending = new Map(); const events = [];
ws.addEventListener('message', (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } else events.push(d); });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => { const r = await send('Runtime.evaluate', { expression: `(async()=>{${expr}})()`, awaitPromise: true, returnByValue: true }); return r.result?.result?.value ?? r.result?.exceptionDetails?.exception?.description; };
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 84 }); await fs.writeFile(path.join(OUT, `${name}.jpg`), Buffer.from(r.result.data, 'base64')); };
const errs = () => ({
  consoleErrors: events.filter((e) => e.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(e.params.type)).map((e) => e.params.args.map((a) => a.value ?? a.description).join(' ')),
  exceptions: events.filter((e) => e.method === 'Runtime.exceptionThrown').map((e) => e.params.exceptionDetails.exception?.description || e.params.exceptionDetails.text),
  httpErrors: events.filter((e) => e.method === 'Network.responseReceived' && e.params.response.status >= 400).map((e) => `${e.params.response.status} ${e.params.response.url}`),
  failed: events.filter((e) => e.method === 'Network.loadingFailed' && !/ERR_ABORTED|BLOCKED_BY_CLIENT/.test(e.params.errorText)).map((e) => e.params.errorText),
});

await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable'); await send('Page.enable');
const report = { ctas: {}, fanClub: {}, viewports: {} };

// 1. Desktop Home — check wider CTAs + 007 transition loader
events.length = 0;
await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: BASE + '/' });
await sleep(2500);
await shot('home-desktop-ctas');
report.ctas.home = await ev(`return [...document.querySelectorAll('.cta')].map(el => { const r = el.getBoundingClientRect(); return { text: el.innerText.replace(/\\s+/g,' ').trim(), w: Math.round(r.width), h: Math.round(r.height) }; })`);
report.ctas.homeOverflowX = await ev(`return document.documentElement.scrollWidth - innerWidth`);

// Click wider "Join Fan Club" CTA → verify 007 transition fires and navigates to /fan-club
await ev(`document.querySelector('.hero__ctas a[href="/fan-club"]').click()`);
await sleep(280);
report.ctas.transition007Fired = await ev(`return document.documentElement.classList.contains('is-leaving') && !!document.querySelector('#transition007 svg.logo-007')`);
await sleep(2200);

// 2. Desktop Fan Club — dangling 3D lanyard pass + live binding + drag + flip + themes + submit + PNG
await ev(`window.scrollTo(0, 340)`);
await sleep(900);
await shot('fanclub-desktop-obsidian');

// Live form typing + select sync
await ev(`
  const n = document.getElementById('f-name'); n.value = 'Evelyn Vance'; n.dispatchEvent(new Event('input'));
  const c = document.getElementById('f-country'); c.value = 'United Kingdom'; c.dispatchEvent(new Event('change'));
  const f = document.getElementById('f-film'); f.selectedIndex = 4; f.dispatchEvent(new Event('change'));
  document.getElementById('f-email').value = 'evelyn@mi6.uk';
  document.getElementById('f-phone').value = '+44 20 7946 0007';
  document.getElementById('f-consent').checked = true;
`);
await sleep(450);
report.fanClub.liveBinding = await ev(`return { name: document.getElementById('cardName').textContent, country: document.getElementById('cardCountry').textContent, fav: document.getElementById('cardFav').textContent, id: document.getElementById('cardId').textContent }`);

// Test theme: Tuxedo Ivory & Champagne Gold
await ev(`document.querySelector('.card-tools [data-theme="ivory"]').click()`);
await sleep(500);
await shot('fanclub-desktop-ivory');

await ev(`document.querySelector('.card-tools [data-theme="gold"]').click()`);
await sleep(500);
await shot('fanclub-desktop-gold');

await ev(`document.querySelector('.card-tools [data-theme="obsidian"]').click()`);
await sleep(400);

// Test physical drag/swing on lanyard pass
const box = await ev(`const r = document.getElementById('mcard').getBoundingClientRect(); return { cx: Math.round(r.left + r.width/2), cy: Math.round(r.top + r.height/2) };`);
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.cx, y: box.cy, button: 'left', clickCount: 1 });
await sleep(60);
for (let step = 1; step <= 6; step++) {
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.cx + step * 16, y: box.cy + step * 5, button: 'left', buttons: 1 });
  await sleep(30);
}
const draggedState = await ev(`return { rig: document.getElementById('lanyardRig').style.transform, strap: document.getElementById('strapFrontPath').getAttribute('d') }`);
await shot('fanclub-desktop-dragged');
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.cx + 96, y: box.cy + 30, button: 'left', clickCount: 1 });
await sleep(900);
report.fanClub.dragged = draggedState;

// Test 3D Flip via Flip Card CTA
await ev(`document.getElementById('cardFlip').click()`);
await sleep(950);
report.fanClub.flippedBack = await ev(`return { pressed: document.getElementById('cardFlip').getAttribute('aria-pressed'), flipper: document.getElementById('passFlipper').style.transform }`);
await shot('fanclub-desktop-back');
await ev(`document.getElementById('cardFlip').click()`);
await sleep(700);

// Test PNG download + form submit
report.fanClub.downloadOk = await ev(`try { document.getElementById('cardDownload').click(); return true; } catch(e) { return e.message; }`);
await sleep(400);
await ev(`document.getElementById('joinBtn').click()`);
await sleep(1400);
report.fanClub.signupConfirm = await ev(`return document.querySelector('.confirm')?.innerText.replace(/\\s+/g, ' ').trim() || document.getElementById('formStatus')?.textContent`);
report.fanClub.desktopErrors = errs();

// 3. Check iPad (820px) and Mobile (390px) on / and /fan-club
for (const [vp, w, h, mobile] of [['ipad', 820, 1180, true], ['mobile', 390, 844, true]]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile });
  report.viewports[vp] = {};
  for (const [slug, route] of [['home', '/'], ['fanclub', '/fan-club'], ['movies', '/movies']]) {
    events.length = 0;
    await send('Page.navigate', { url: BASE + route });
    await sleep(2400);
    if (slug === 'fanclub') {
      await ev(`window.scrollTo(0, ${vp === 'mobile' ? 250 : 280})`);
      await sleep(700);
    }
    await shot(`${slug}-${vp}`);
    report.viewports[vp][route] = {
      overflowX: await ev(`return document.documentElement.scrollWidth - innerWidth`),
      ctaCount: await ev(`return document.querySelectorAll('.cta').length`),
      ...errs(),
    };
  }
}

console.log(JSON.stringify(report, null, 2));
ws.close(); chrome.kill();
