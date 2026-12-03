import { $, $$, esc, reduced } from './core.js';

const ISO = 'AF AX AL DZ AS AD AO AI AG AR AM AW AU AT AZ BS BH BD BB BY BE BZ BJ BM BT BO BA BW BR BN BG BF BI CV KH CM CA KY CF TD CL CN CO KM CG CD CR CI HR CU CW CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FJ FI FR GF PF GA GM GE DE GH GI GR GL GD GP GU GT GG GN GW GY HT HN HK HU IS IN ID IR IQ IE IM IL IT JM JP JE JO KZ KE KI KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MQ MR MU MX FM MD MC MN ME MA MZ MM NA NP NL NC NZ NI NE NG MK NO OM PK PW PS PA PG PY PE PH PL PT PR QA RE RO RU RW KN LC VC WS SM ST SA SN RS SC SL SG SK SI SB SO ZA KR SS ES LK SD SR SE CH SY TW TJ TZ TH TL TG TO TT TN TR TM TC TV UG UA AE GB US UY UZ VU VA VE VN VG VI YE ZM ZW'.split(' ');

export function initFanClub() {
  const form = $('#joinForm'); if (!form) return;
  const endpoint = form.dataset.endpoint || '/api/fanclub-signup';
  const card = $('#mcard');

  // Countries (localised names, UK + US pinned first)
  const dn = new Intl.DisplayNames(['en'], { type: 'region' });
  const names = ISO.map((c) => [c, dn.of(c)]).sort((a, b) => a[1].localeCompare(b[1]));
  const pinned = ['GB', 'US', 'IE', 'CA', 'AU'];
  $('#f-country').insertAdjacentHTML('beforeend',
    pinned.map((c) => `<option value="${esc(dn.of(c))}">${esc(dn.of(c))}</option>`).join('') + '<option disabled>──────────</option>' +
    names.filter(([c]) => !pinned.includes(c)).map(([, n]) => `<option value="${esc(n)}">${esc(n)}</option>`).join(''));

  // Agent ID + join date
  let agent = sessionStorage.getItem('dc-agent');
  if (!agent) { agent = `DC-007-${String(Math.floor(1000 + Math.random() * 9000))}`; sessionStorage.setItem('dc-agent', agent); }
  const now = new Date();
  const joined = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase();
  $('#cardId').textContent = agent;
  $('#cardDate').textContent = joined;
  $('#f-agent').value = agent;
  if ($('#cardSerial')) $('#cardSerial').textContent = `007-MI6-${agent}`;
  if ($('#cardBackYear')) $('#cardBackYear').textContent = String(now.getFullYear());

  // Initialize 60fps spring-damped pendulum lanyard physics + drag/flick/flip
  const lanyard = initLanyardPhysics();

  // Live form → pass data binding
  const nameIn = $('#f-name'), countryIn = $('#f-country'), filmIn = $('#f-film');
  nameIn.addEventListener('input', () => {
    $('#cardName').textContent = (nameIn.value.trim() || 'YOUR NAME').toUpperCase();
    lanyard?.nudge(14, 0, 1.8);
  });
  countryIn.addEventListener('change', () => {
    $('#cardCountry').textContent = (countryIn.value || 'UNITED KINGDOM').toUpperCase().slice(0, 18);
    lanyard?.nudge(26, 6, 3.2);
  });
  filmIn.addEventListener('change', () => {
    $('#cardFav').textContent = (filmIn.value ? filmIn.value.split(':')[0] : 'SKYFALL').toUpperCase().slice(0, 18);
    lanyard?.nudge(-24, 6, -3.2);
  });

  // Optional profile photo upload → downscaled data URL
  let photoData = '';
  $('#f-photo').addEventListener('change', async (e) => {
    const file = e.target.files[0]; if (!file) return;
    if (file.size > 8e6) { status('Photo too large (max 8MB).', true); e.target.value = ''; return; }
    photoData = await downscale(file, 480);
    $('#cardYouImg').src = photoData;
    $('#cardYou').classList.add('is-on');
    lanyard?.nudge(0, 26, 4);
  });

  // Theme switcher (Obsidian 007 · Tuxedo Ivory · Champagne Gold)
  $$('.card-tools .pill').forEach((b) => b.addEventListener('click', () => {
    card.dataset.theme = b.dataset.theme;
    $$('.card-tools .pill').forEach((p) => p.setAttribute('aria-pressed', p === b));
    lanyard?.nudge(38, 12, 6);
  }));

  // Flip button toggle
  $('#cardFlip')?.addEventListener('click', () => lanyard?.flip());

  // High-res PNG pass export
  $('#cardDownload')?.addEventListener('click', () => downloadCard(card, {
    name: $('#cardName').textContent,
    agent,
    country: $('#cardCountry').textContent,
    joined,
    fav: $('#cardFav').textContent,
    photo: photoData,
  }));

  // Validation + backend submission
  const status = (msg, err) => { const s = $('#formStatus'); s.textContent = msg; s.style.color = err ? '#ff6b70' : 'var(--gold)'; };
  const setBtnLabel = (btn, text) => {
    const sp = btn.querySelector('.cta__roll span');
    if (sp) sp.textContent = text;
    else btn.textContent = text;
  };
  const validate = () => {
    let ok = true;
    for (const el of form.querySelectorAll('[required]')) {
      const f = el.closest('.field'); let msg = '';
      if (el.type === 'checkbox') { if (!el.checked) { ok = false; status('Please accept the privacy notice to join.', true); } continue; }
      if (!el.value.trim()) msg = 'Required';
      else if (el.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(el.value)) msg = 'Enter a valid email';
      else if (el.type === 'tel' && !/^[+0-9 ()\-]{7,20}$/.test(el.value.trim())) msg = 'Enter a valid phone number';
      f?.classList.toggle('is-invalid', !!msg); if (f) f.querySelector('.err').textContent = msg;
      if (msg) ok = false;
    }
    return ok;
  };
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); status('');
    if (!validate()) { form.querySelector('.is-invalid input, .is-invalid select')?.focus(); return; }
    const btn = $('#joinBtn'); btn.disabled = true; setBtnLabel(btn, 'Transmitting…');
    const fd = new FormData(form);
    const payload = {
      fullName: fd.get('fullName').trim(),
      email: fd.get('email').trim(),
      phone: fd.get('phone').trim(),
      country: fd.get('country'),
      favoriteFilm: fd.get('favoriteFilm') || '',
      message: (fd.get('message') || '').trim(),
      agentId: agent,
      joinDate: joined,
      cardTheme: card.dataset.theme,
      photo: photoData || '',
      company: fd.get('company') || '',
      source: location.href,
      submittedAt: new Date().toISOString(),
    };
    try {
      const r = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(payload) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok || j.ok === false) throw new Error(j.error || `HTTP ${r.status}`);
      lanyard?.nudge(95, 22, 12);
      const deliveryNote = j.delivered
        ? `Confirmation queued for ${esc(payload.email)}`
        : `Registration logged (${esc(payload.email)})`;
      $('#joinWrap').innerHTML = `<div class="confirm" role="status">
        <span class="stamp">Clearance granted</span>
        <h3 class="h3">Welcome to the Inner Circle, ${esc(payload.fullName.split(' ')[0])}.</h3>
        <p class="meta" style="font-size:13px">Agent ID <b class="gold num">${esc(j.agentId || agent)}</b> · ${deliveryNote}</p>
        <button class="cta cta--gold" id="confirmDl"><span class="cta__roll"><span>Download Pass</span></span></button></div>`;
      $('#confirmDl').addEventListener('click', () => $('#cardDownload').click());
      window.gsap?.from('.confirm', { opacity: 0, y: 30, duration: .8, ease: 'power3' });
    } catch (err) {
      status(`Transmission failed: ${err.message}. Please try again.`, true);
      btn.disabled = false; setBtnLabel(btn, 'Register Agent');
    }
  });
}

/* ==========================================================================
   60FPS SPRING-DAMPED PENDULUM LANYARD PHYSICS + DRAG/FLICK + 3D FLIP
   ========================================================================== */
function initLanyardPhysics() {
  const stage = $('#lanyardStage');
  const rig = $('#lanyardRig');
  const card = $('#mcard');
  const flipper = $('#passFlipper');
  const flipBtn = $('#cardFlip');
  if (!stage || !rig || !card || !flipper) return null;

  const frontPath = $('#strapFrontPath');
  const weavePath = $('#strapWeavePath');
  const backPath = $('#strapBackPath');
  const edgeL = $('#strapEdgeL');
  const edgeR = $('#strapEdgeR');
  const textPath = $('#strapTextPath');

  // Physics state — starts with a realistic weighted entrance drop & sway
  const s = {
    x: reduced ? 0 : -34,
    y: reduced ? 0 : -44,
    vx: reduced ? 0 : 210,
    vy: reduced ? 0 : 120,
    rz: reduced ? 0 : -9.5,
    vrz: 0,
    rx: 0,
    vrx: 0,
    ry: 0,
    vry: 0,
    flip: 0,
    vflip: 0,
    targetFlip: 0,
    dragging: false,
    t: 0,
  };

  let ptrId = null, startX = 0, startY = 0, grabOffX = 0, grabOffY = 0;
  let lastClientX = 0, lastClientY = 0, lastMoveTime = 0, moveVx = 0, moveVy = 0, movedDist = 0;

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  // Soft rubber-band resistance past natural tether stretch
  const rubber = (v, limit) => {
    const abs = Math.abs(v);
    if (abs <= limit) return v;
    return Math.sign(v) * (limit + (abs - limit) * 0.28);
  };

  const toggleFlip = () => {
    s.targetFlip = s.targetFlip === 0 ? 180 : 0;
    const isBack = s.targetFlip === 180;
    flipBtn?.setAttribute('aria-pressed', String(isBack));
    card.classList.toggle('is-flipped', isBack);
    // Physical reaction on the lanyard when flipped
    s.vx += isBack ? 70 : -70;
    s.vy += 32;
    s.vrz += isBack ? -28 : 28;
    s.vrx += 18;
  };

  // Drag / flick / tap-to-flip via unified Pointer Events (desktop + mobile touch)
  card.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    ptrId = e.pointerId;
    s.dragging = true;
    card.classList.add('is-dragging');
    card.setPointerCapture?.(ptrId);
    startX = lastClientX = e.clientX;
    startY = lastClientY = e.clientY;
    grabOffX = s.x;
    grabOffY = s.y;
    moveVx = moveVy = movedDist = 0;
    lastMoveTime = performance.now();
  });

  card.addEventListener('pointermove', (e) => {
    const now = performance.now();
    const dt = Math.max(8, now - lastMoveTime) / 1000;
    if (s.dragging && e.pointerId === ptrId) {
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      movedDist = Math.max(movedDist, Math.hypot(dx, dy));
      const nx = rubber(grabOffX + dx, 105);
      const ny = rubber(grabOffY + dy, 75);
      moveVx = clamp((e.clientX - lastClientX) / dt, -1400, 1400);
      moveVy = clamp((e.clientY - lastClientY) / dt, -1400, 1400);
      s.x = nx;
      s.y = ny;
      s.rz = clamp(-nx * 0.19 + moveVx * 0.012, -28, 28);
      s.ry = clamp(moveVx * 0.022 + nx * 0.1, -28, 28);
      s.rx = clamp(-moveVy * 0.016 - ny * 0.14, -22, 22);
      lastClientX = e.clientX;
      lastClientY = e.clientY;
      lastMoveTime = now;
      return;
    }
    // Subtle hover brush-past nudge on desktop
    if (e.pointerType === 'mouse' && !reduced) {
      const mx = e.clientX - lastClientX;
      const my = e.clientY - lastClientY;
      if (lastMoveTime && Math.abs(mx) < 80) {
        s.vx += clamp(mx * 1.15, -35, 35);
        s.vry += clamp(mx * 0.55, -24, 24);
        s.vrx += clamp(-my * 0.35, -18, 18);
      }
      lastClientX = e.clientX;
      lastClientY = e.clientY;
      lastMoveTime = now;
    }
  });

  const endDrag = (e) => {
    if (!s.dragging || (ptrId !== null && e.pointerId !== ptrId)) return;
    s.dragging = false;
    card.classList.remove('is-dragging');
    try { card.releasePointerCapture?.(ptrId); } catch {}
    ptrId = null;
    if (movedDist < 8) {
      toggleFlip();
    } else {
      s.vx = clamp(moveVx * 0.52, -780, 780);
      s.vy = clamp(moveVy * 0.45, -620, 620);
      s.vrz = clamp(-moveVx * 0.06, -90, 90);
      s.vry = clamp(moveVx * 0.09, -120, 120);
    }
  };
  card.addEventListener('pointerup', endDrag);
  card.addEventListener('pointercancel', endDrag);
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleFlip(); }
  });

  function updateStrap(x, y, rz) {
    if (!frontPath) return;
    // Map pixel displacement cleanly into SVG viewBox (460×660) matching actual rig anchor
    const rect = stage.getBoundingClientRect();
    const scaleX = rect.width ? 460 / rect.width : 1;
    const scaleY = rect.height ? 660 / rect.height : 1;
    const bx = 230 + x * scaleX * 0.96;
    const by = Math.max(78, (rig.offsetTop + 4 + y * 0.92) * scaleY);
    const cx = 230 + (bx - 230) * 0.38;
    const cy = by * 0.54;
    const hw = 17;
    const rad = (rz * Math.PI) / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);
    const lx = bx - hw * cos, ly = by - hw * sin;
    const rx = bx + hw * cos, ry = by + hw * sin;

    const frontD = `M${230 - hw} 0 Q${cx - hw} ${cy} ${lx.toFixed(1)} ${ly.toFixed(1)} L${rx.toFixed(1)} ${ry.toFixed(1)} Q${cx + hw} ${cy} ${230 + hw} 0 Z`;
    frontPath.setAttribute('d', frontD);
    weavePath?.setAttribute('d', frontD);
    backPath?.setAttribute('d', `M${230 - hw + 3} 0 Q${cx - hw * 0.7} ${cy * 0.98} ${(bx - hw * 0.65).toFixed(1)} ${(by - 2).toFixed(1)} L${(bx + hw * 0.65).toFixed(1)} ${(by - 2).toFixed(1)} Q${cx + hw * 0.7} ${cy * 0.98} ${230 + hw - 3} 0 Z`);
    edgeL?.setAttribute('d', `M${230 - hw + 2} 0 Q${cx - hw + 2} ${cy} ${(lx + 2 * cos).toFixed(1)} ${(ly + 2 * sin).toFixed(1)}`);
    edgeR?.setAttribute('d', `M${230 + hw - 2} 0 Q${cx + hw - 2} ${cy} ${(rx - 2 * cos).toFixed(1)} ${(ry - 2 * sin).toFixed(1)}`);
    textPath?.setAttribute('d', `M230 0 Q${cx.toFixed(1)} ${cy.toFixed(1)} ${bx.toFixed(1)} ${by.toFixed(1)}`);
  }

  let lastFrame = performance.now();
  function step(now) {
    const dt = Math.min(0.032, Math.max(0.004, (now - lastFrame) / 1000));
    lastFrame = now;
    s.t += dt;

    // Gentle ambient suspended micro-sway so the badge feels physically hung in air
    const ambX = reduced ? 0 : Math.sin(s.t * 1.15) * 3.2 + Math.sin(s.t * 2.1) * 0.9;
    const ambRz = reduced ? 0 : Math.sin(s.t * 1.15 - 0.5) * -1.4;
    const ambRy = reduced ? 0 : Math.cos(s.t * 0.85) * 2.4;

    if (!s.dragging) {
      // Spring-damped pendulum translation
      const k = 120, c = 8.4;
      s.vx += ((ambX - s.x) * k - s.vx * c) * dt;
      s.vy += ((0 - s.y) * (k * 1.35) - s.vy * (c * 1.25)) * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;

      // Coupled swing tilt (follows tether angle + inertial lag)
      const targetRz = ambRz - s.x * 0.16 - s.vx * 0.012;
      s.vrz += ((targetRz - s.rz) * 95 - s.vrz * 9.5) * dt;
      s.rz += s.vrz * dt;

      // 3D micro-tilt (rotateX, rotateY)
      const targetRy = ambRy + s.vx * 0.02;
      const targetRx = clamp(-s.y * 0.12 - s.vy * 0.008, -18, 18);
      s.vry += ((targetRy - s.ry) * 85 - s.vry * 9.2) * dt;
      s.vrx += ((targetRx - s.rx) * 85 - s.vrx * 9.2) * dt;
      s.ry += s.vry * dt;
      s.rx += s.vrx * dt;
    }

    // 3D Flip spring (independent so card keeps swinging while flipping 180°)
    if (reduced) {
      s.flip = s.targetFlip;
    } else {
      s.vflip += ((s.targetFlip - s.flip) * 140 - s.vflip * 16.5) * dt;
      s.flip += s.vflip * dt;
    }

    // Apply GPU transforms
    rig.style.transform = `translate3d(${s.x.toFixed(2)}px, ${s.y.toFixed(2)}px, 0) rotateZ(${s.rz.toFixed(2)}deg) rotateX(${s.rx.toFixed(2)}deg) rotateY(${s.ry.toFixed(2)}deg)`;
    flipper.style.transform = `rotateY(${s.flip.toFixed(2)}deg)`;

    // Dynamic specular sheen that shifts with swing & flip angles
    const sheenPos = clamp(50 + (s.ry + Math.sin((s.flip * Math.PI) / 180) * 45 + s.rz * 1.2) * 1.7, -30, 130);
    const sheenAlpha = clamp(0.11 + (Math.abs(s.ry) + Math.abs(s.rx) + Math.abs(s.rz) * 0.7) * 0.006, 0.08, 0.36);
    card.style.setProperty('--sheen-x', `${sheenPos.toFixed(1)}%`);
    card.style.setProperty('--sheen-a', sheenAlpha.toFixed(3));

    updateStrap(s.x, s.y, s.rz);
    requestAnimationFrame(step);
  }
  requestAnimationFrame(step);

  return {
    flip: toggleFlip,
    nudge: (ix = 40, iy = 10, iry = 5) => {
      if (reduced) return;
      s.vx += ix; s.vy += iy; s.vry += iry * 8;
    },
  };
}

function downscale(file, max) {
  return new Promise((res, rej) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
      res(c.toDataURL('image/jpeg', .85));
    };
    img.onerror = rej; img.src = url;
  });
}

const loadImg = (src) => new Promise((res) => { if (!src) return res(null); const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

/* ---------- high-res flat front vertical PNG export (1120 × 1560) ---------- */
async function downloadCard(card, d) {
  await document.fonts.ready;
  const themes = {
    obsidian: { bg1: '#1d2027', bg2: '#0b0c10', ink: '#F4F3EF', acc: '#C8A96A', mute: 'rgba(244,243,239,0.58)', line: 'rgba(255,255,255,0.14)', frame: '#090a0c' },
    ivory: { bg1: '#FCFBF7', bg2: '#EAE6DC', ink: '#0E0F11', acc: '#9B7A3B', mute: 'rgba(14,15,17,0.56)', line: 'rgba(14,15,17,0.14)', frame: '#111317' },
    gold: { bg1: '#E2C98E', bg2: '#A88844', ink: '#0B0C0F', acc: '#1A1710', mute: 'rgba(11,12,15,0.65)', line: 'rgba(11,12,15,0.18)', frame: '#14120d' },
  };
  const th = themes[card.dataset.theme] || themes.obsidian;
  const W = 1120, H = 1560, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  const rr = (X, Y, w, h, r) => { x.beginPath(); x.roundRect(X, Y, w, h, r); };

  // Matte-black outer holder bezel
  rr(0, 0, W, H, 72); x.fillStyle = th.frame; x.fill();
  // Lanyard slot at top bezel
  rr(W / 2 - 90, 26, 180, 22, 11); x.fillStyle = '#040406'; x.fill();

  // Inner credential card
  const M = 40, IT = 72, CW = W - M * 2, CH = H - IT - M;
  x.save();
  rr(M, IT, CW, CH, 48); x.clip();
  const g = x.createRadialGradient(M, IT, 40, M + CW / 2, IT + CH * 0.4, H);
  g.addColorStop(0, th.bg1); g.addColorStop(0.75, th.bg2);
  x.fillStyle = g; x.fillRect(M, IT, CW, CH);

  // Subtle brushed diagonal texture
  x.globalAlpha = 0.035; x.strokeStyle = th.ink;
  for (let i = -H; i < W; i += 8) { x.beginPath(); x.moveTo(i, H); x.lineTo(i + H * 0.45, 0); x.stroke(); }
  x.globalAlpha = 1;

  const P = M + 68;
  // Bespoke 007 vector logo top-left
  x.save();
  x.translate(P, IT + 56);
  x.scale(0.56, 0.56);
  x.fillStyle = th.acc;
  x.save();
  x.transform(1, 0, -0.194, 1, 22, 0);
  x.fill(new Path2D('M36 22 H58 C77 22 87 33 87 51 V103 C87 121 77 132 58 132 H36 C17 132 7 121 7 103 V51 C7 33 17 22 36 22 Z M40 42 C32 42 28 47 28 54 V100 C28 107 32 112 40 112 H54 C62 112 66 107 66 100 V54 C66 47 62 42 54 42 Z'), 'evenodd');
  x.fill(new Path2D('M124 22 H146 C165 22 175 33 175 51 V103 C175 121 165 132 146 132 H124 C105 132 95 121 95 103 V51 C95 33 105 22 124 22 Z M128 42 C120 42 116 47 116 54 V100 C116 107 120 112 128 112 H142 C150 112 154 107 154 100 V54 C154 47 150 42 142 42 Z'), 'evenodd');
  x.restore();
  x.fill(new Path2D('M198 22 H398 L407 14 H415 V22 H426 V39 H406 V44 H305 V57 C305 74 295 82 278 82 H247 L229 132 H199 L227 56 C230 48 231 44 222 44 H191 Z M255 45 L249 74 H276 C288 74 296 68 296 57 V45 Z'), 'evenodd');
  x.fill(new Path2D('M273 44 H281 C280 54 276 62 270 67 L265 62 C269 58 272 52 273 44 Z'));
  x.restore();

  // Top-right header meta
  x.textAlign = 'right';
  x.fillStyle = th.mute; x.font = '500 22px "JetBrains Mono"'; x.fillText('OFFICIAL FAN CLUB', W - P, IT + 88);
  x.fillStyle = '#B81D24'; x.fillText('● INNER CIRCLE', W - P, IT + 124);
  x.textAlign = 'left';

  // Centered Daniel Craig portrait badge
  const pw = 460, ph = 560, px = (W - pw) / 2, py = IT + 190;
  const portrait = await loadImg('/assets/media/portrait-badge.jpg');
  x.save();
  rr(px, py, pw, ph, 32); x.clip();
  x.fillStyle = '#15171c'; x.fillRect(px, py, pw, ph);
  if (portrait) {
    const sc = Math.max(pw / portrait.width, ph / portrait.height);
    x.drawImage(portrait, px + (pw - portrait.width * sc) / 2, py, portrait.width * sc, portrait.height * sc);
  }
  x.restore();
  x.strokeStyle = th.line; x.lineWidth = 3; rr(px, py, pw, ph, 32); x.stroke();

  if (d.photo) {
    const you = await loadImg(d.photo);
    if (you) {
      const r = 68, cx = px + pw - r - 20, cy = py + ph - r - 20;
      x.save(); x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.clip();
      const sc = Math.max((2 * r) / you.width, (2 * r) / you.height);
      x.drawImage(you, cx - (you.width * sc) / 2, cy - (you.height * sc) / 2, you.width * sc, you.height * sc);
      x.restore();
      x.strokeStyle = th.acc; x.lineWidth = 5; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.stroke();
    }
  }

  // Member name + subtitle
  let fs = 76; const name = (d.name || 'YOUR NAME').toUpperCase();
  x.font = `700 ${fs}px "Inter Tight"`;
  while (x.measureText(name).width > W - P * 2 && fs > 36) { fs -= 2; x.font = `700 ${fs}px "Inter Tight"`; }
  x.fillStyle = th.ink; x.textAlign = 'center';
  x.fillText(name, W / 2, py + ph + 104);
  x.fillStyle = th.acc; x.font = '500 24px "JetBrains Mono"';
  x.fillText('DANIEL CRAIG · AGENT PASS', W / 2, py + ph + 150);

  // Hairline divider
  const divY = py + ph + 194;
  x.strokeStyle = th.line; x.lineWidth = 2;
  x.beginPath(); x.moveTo(P, divY); x.lineTo(W - P, divY); x.stroke();

  // 2×2 Telemetry grid
  x.textAlign = 'left';
  const cells = [
    ['AGENT ID', d.agent],
    ['COUNTRY', d.country || 'UNITED KINGDOM'],
    ['MEMBER SINCE', d.joined],
    ['FAVORITE FILM', d.fav || 'SKYFALL'],
  ];
  cells.forEach(([k, v], i) => {
    const col = i % 2, row = Math.floor(i / 2);
    const cx = P + col * ((W - P * 2) / 2 + 12);
    const cy = divY + 64 + row * 124;
    x.fillStyle = th.mute; x.font = '500 20px "JetBrains Mono"'; x.fillText(k, cx, cy);
    x.fillStyle = th.ink; x.font = '600 30px "JetBrains Mono"'; x.fillText(String(v).slice(0, 17), cx, cy + 44);
  });

  x.restore();
  const a = document.createElement('a');
  a.download = `${d.agent}-007-lanyard-pass.png`;
  a.href = c.toDataURL('image/png');
  a.click();
}
