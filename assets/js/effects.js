// MI6 Effects Mode — gunbarrel vignette, 35mm grain, crosshair tracking, distortion ripples.
import { $, reduced } from './core.js';

export function initEffects() {
  const root = document.documentElement, btn = $('#fxToggle'), banner = $('#fxBanner');
  const grain = $('#grain'), ripple = $('#ripple'), cross = $('#crosshair'), readout = $('#readout'), disp = $('#fx-disp');
  const gx = grain.getContext('2d'), rx = ripple.getContext('2d');
  let on = false, raf = 0, mx = innerWidth / 2, my = innerHeight / 2, vx = 0, rings = [], lastSpawn = 0, frame = 0;

  // pre-render a few noise tiles once; cycling them is cheap
  const tiles = Array.from({ length: 6 }, () => {
    const c = document.createElement('canvas'); c.width = c.height = 180; const x = c.getContext('2d');
    const d = x.createImageData(180, 180);
    for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 38; }
    x.putImageData(d, 0, 0); return c;
  });

  const size = () => {
    const dpr = Math.min(devicePixelRatio, 1.5);
    grain.width = innerWidth / 2; grain.height = innerHeight / 2;
    ripple.width = innerWidth * dpr; ripple.height = innerHeight * dpr; rx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  size(); addEventListener('resize', size);

  addEventListener('pointermove', (e) => {
    vx = Math.hypot(e.clientX - mx, e.clientY - my); mx = e.clientX; my = e.clientY;
    if (!on) return;
    root.style.setProperty('--mx', `${mx}px`); root.style.setProperty('--my', `${my}px`);
    cross.style.transform = `translate3d(${mx}px, ${my}px, 0)`;
    readout.textContent = `TGT ${String(mx.toFixed(1)).padStart(6, '0')} / ${String(my.toFixed(1)).padStart(6, '0')} · ${new Date().toISOString().slice(11, 19)}Z`;
    const now = performance.now();
    if (vx > 12 && now - lastSpawn > 70) { rings.push({ x: mx, y: my, r: 4, a: .45, w: 1 }); lastSpawn = now; }
  }, { passive: true });
  addEventListener('pointerdown', (e) => { if (on) rings.push({ x: e.clientX, y: e.clientY, r: 6, a: .9, w: 2, big: 1 }); }, { passive: true });

  const loop = () => {
    frame++;
    if (frame % 2 === 0) { gx.clearRect(0, 0, grain.width, grain.height); gx.fillStyle = gx.createPattern(tiles[(Math.random() * tiles.length) | 0], 'repeat'); gx.translate(Math.random() * 40, Math.random() * 40); gx.fillRect(-40, -40, grain.width + 40, grain.height + 40); gx.setTransform(1, 0, 0, 1, 0, 0); }
    rx.clearRect(0, 0, innerWidth, innerHeight);
    rings = rings.filter((r) => r.a > .01);
    for (const r of rings) {
      r.r += r.big ? 9 : 3.2; r.a *= r.big ? .955 : .93;
      rx.beginPath(); rx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      rx.strokeStyle = `rgba(200,169,106,${r.a})`; rx.lineWidth = r.w; rx.stroke();
      if (r.big) { rx.beginPath(); rx.arc(r.x, r.y, r.r * .7, 0, Math.PI * 2); rx.strokeStyle = `rgba(184,29,36,${r.a * .7})`; rx.stroke(); }
    }
    vx *= .9; disp?.setAttribute('scale', (8 + Math.min(vx, 60) * .8).toFixed(1));
    raf = requestAnimationFrame(loop);
  };

  const set = (v) => {
    on = v; root.classList.toggle('fx-on', on); btn.setAttribute('aria-pressed', on);
    banner.textContent = on ? 'MI6 effects mode · engaged' : 'MI6 effects mode · stand down';
    banner.classList.add('is-on'); clearTimeout(set.t); set.t = setTimeout(() => banner.classList.remove('is-on'), 1600);
    cancelAnimationFrame(raf);
    if (on) {
      root.style.setProperty('--mx', `${mx}px`); root.style.setProperty('--my', `${my}px`);
      cross.style.transform = `translate3d(${mx}px, ${my}px, 0)`;
      rings.push({ x: mx, y: my, r: 10, a: 1, w: 2, big: 1 });
      if (!reduced) loop();
    } else { rx.clearRect(0, 0, innerWidth, innerHeight); }
  };
  btn.addEventListener('click', () => set(!on));
  return { toggle: () => set(!on), get on() { return on; } };
}
