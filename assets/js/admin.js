const $ = (s, c = document) => c.querySelector(s);
const $$ = (s, c = document) => [...c.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const state = {
  overview: null,
  range: '30d',
  tab: 'overview',
  replyTarget: { type: 'custom', id: null, name: '' },
};

const fmtDate = (iso) => {
  if (!iso) return '—';
  try {
    return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
  } catch { return String(iso); }
};

function statusBadge(s) {
  const val = String(s || 'new').toLowerCase();
  const cls = val === 'replied' || val === 'active' || val === 'sent' ? 'badge--ok'
    : val === 'new' ? 'badge--red'
    : 'badge--warn';
  return `<span class="badge ${cls}">${esc(val)}</span>`;
}

async function api(url, opts = {}) {
  const r = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(opts.headers || {}) },
    ...opts,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.ok === false) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}

/* ---------- Boot & Auth ---------- */
async function boot() {
  try {
    const auth = await api('/api/admin/auth');
    if (auth.authenticated) {
      showDash();
      await loadOverview();
    } else {
      showLogin();
    }
  } catch {
    showLogin();
  }
}

function showLogin() {
  $('#loginView').hidden = false;
  $('#dashView').hidden = true;
}

function showDash() {
  $('#loginView').hidden = true;
  $('#dashView').hidden = false;
}

$('#loginForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#loginErr').textContent = '';
  const btn = $('#loginBtn');
  btn.disabled = true;
  try {
    await api('/api/admin/auth', {
      method: 'POST',
      body: JSON.stringify({ password: $('#adminPass').value }),
    });
    $('#adminPass').value = '';
    showDash();
    await loadOverview();
  } catch (err) {
    $('#loginErr').textContent = err.message || 'Sign in failed';
  } finally {
    btn.disabled = false;
  }
});

$('#logoutBtn').addEventListener('click', async () => {
  await api('/api/admin/auth', { method: 'DELETE' }).catch(() => {});
  state.overview = null;
  showLogin();
});

$('#refreshBtn').addEventListener('click', () => loadOverview());
$('#rangeSelect').addEventListener('change', (e) => {
  state.range = e.target.value;
  loadOverview();
});

/* ---------- Tabs ---------- */
$('#tabBar').addEventListener('click', (e) => {
  const btn = e.target.closest('.tab[data-tab]');
  if (!btn) return;
  state.tab = btn.dataset.tab;
  $$('.tab', $('#tabBar')).forEach((b) => b.classList.toggle('is-on', b === btn));
  $$('.panel').forEach((p) => { p.hidden = p.id !== `tab-${state.tab}`; p.classList.toggle('is-on', p.id === `tab-${state.tab}`); });
});

/* ---------- Overview Data ---------- */
async function loadOverview() {
  $('#refreshBtn').disabled = true;
  try {
    const data = await api(`/api/admin/overview?range=${encodeURIComponent(state.range)}`);
    state.overview = data;
    renderAll();
  } catch (err) {
    if (/unauthorized/i.test(err.message)) showLogin();
  } finally {
    $('#refreshBtn').disabled = false;
  }
}

function renderAll() {
  const d = state.overview;
  if (!d) return;

  $('#tabCountFanclub').textContent = d.kpis.fanclubCount;
  $('#tabCountNews').textContent = d.kpis.newsletterCount;
  $('#tabCountTraffic').textContent = d.kpis.totalViews;
  $('#tabCountReplies').textContent = d.kpis.repliesCount;

  $('#healthBadges').innerHTML = [
    `<span class="badge ${d.storage === 'neon' ? 'badge--ok' : 'badge--warn'}">DB: ${esc(d.storage === 'neon' ? 'Neon Postgres' : 'Local Store')}</span>`,
    `<span class="badge ${d.config?.resendActive ? 'badge--ok' : 'badge--warn'}">Resend: ${d.config?.resendActive ? 'Active' : 'Fallback'}</span>`,
  ].join('');

  renderOverview(d);
  renderFanclub();
  renderNewsletter();
  renderTraffic(d.traffic);
  renderReplies(d.replies);
}

function renderOverview(d) {
  const k = d.kpis;
  $('#kpiGrid').innerHTML = [
    ['Fan Club Sign-Ups', k.fanclubCount, `${k.fanclubNewCount} awaiting reply`],
    ['Newsletter Subscribers', k.newsletterCount, 'Official Dispatch list'],
    ['Total Page Views', k.totalViews, `${d.range.toUpperCase()} window`],
    ['Unique Visitor Sessions', k.uniqueSessions, 'Tracked visits'],
    ['Replies Sent from Admin', k.repliesCount, 'Via Resend API'],
    ['Published Pages & Assets', `${d.catalog.routes} Pages`, `${d.catalog.films} Films · ${d.catalog.photos} Photos · ${d.catalog.videos} Videos`],
  ].map(([lbl, val, sub]) => `
    <div class="kpi">
      <div class="kpi__lbl">${esc(lbl)}</div>
      <div class="kpi__val">${esc(val)}</div>
      <div class="kpi__sub">${esc(sub)}</div>
    </div>
  `).join('');

  $('#activityFeed').innerHTML = d.activity.length
    ? d.activity.map((ev) => `
      <div class="ev">
        <span class="ev__dot ev__dot--${esc(ev.event_type)}"></span>
        <div>
          <div class="ev__title">${esc(ev.title)}</div>
          <div class="ev__sum">${esc(ev.summary)}</div>
        </div>
        <span class="ev__time">${esc(fmtDate(ev.created_at))}</span>
      </div>
    `).join('')
    : '<p class="muted">No recorded events yet. New Fan Club sign-ups, newsletter sign-ups, and replies appear here automatically.</p>';

  const c = d.config || {};
  $('#cfgDomain').textContent = c.domain || 'www.danielcraigofficial.com';
  $('#siteStatusBox').innerHTML = [
    ['Outgoing Sender (From)', c.from || '—'],
    ['Fan Club Inbox (To)', (c.fanclubTo || []).join(', ') || '—'],
    ['Management Copy (BCC)', (c.managementTo || []).join(', ') || '—'],
    ['Auto Welcome Email', c.sendWelcome ? 'Enabled (true)' : 'Disabled (false)'],
    ['Database Engine', d.storage === 'neon' ? 'Neon Serverless Postgres (Live)' : 'Local JSON Store'],
    ['Live Pages', '<a href="/" target="_blank">Home</a> · <a href="/007" target="_blank">007</a> · <a href="/movies" target="_blank">Movies</a> · <a href="/fan-club" target="_blank">Fan Club</a>'],
  ].map(([kLbl, v]) => `<div class="kv"><span class="kv__k">${esc(kLbl)}</span><span class="kv__v">${kLbl === 'Live Pages' ? v : esc(v)}</span></div>`).join('');
}

/* ---------- Fan Club Table ---------- */
function getFilteredFanclub() {
  const rows = state.overview?.fanclub || [];
  const q = ($('#fcSearch').value || '').trim().toLowerCase();
  const st = $('#fcFilter').value;
  return rows.filter((r) => {
    if (st !== 'all' && r.status !== st) return false;
    if (!q) return true;
    return [r.full_name, r.email, r.country, r.favorite_film, r.agent_id, r.message, r.phone]
      .some((x) => String(x || '').toLowerCase().includes(q));
  });
}

function renderFanclub() {
  const rows = getFilteredFanclub();
  $('#fcBody').innerHTML = rows.length ? rows.map((r) => `
    <tr>
      <td>
        <div class="tbl__main">${esc(r.full_name)}</div>
        <div class="tbl__sub mono">${esc(r.agent_id)} · Theme: ${esc(r.card_theme)}</div>
        <div class="tbl__sub">${esc(fmtDate(r.created_at))}</div>
      </td>
      <td>
        <div><a href="mailto:${esc(r.email)}">${esc(r.email)}</a></div>
        <div class="tbl__sub mono">${esc(r.phone || '—')}</div>
      </td>
      <td>
        <div><b>Country:</b> ${esc(r.country || '—')}</div>
        <div class="tbl__sub"><b>Fav Film:</b> ${esc(r.favorite_film || '—')}</div>
        <div class="tbl__sub"><b>Visitor Geo:</b> ${esc([r.ip_city, r.ip_country].filter(Boolean).join(', ') || '—')}</div>
      </td>
      <td>
        <div class="tbl__sub">${esc(r.message || '(No message written)')}</div>
        <div class="tbl__sub mono">From: ${esc(r.source_url || '/fan-club')}</div>
      </td>
      <td>
        ${statusBadge(r.status)}
        <div class="tbl__sub mono">${esc(r.delivery_mode || '—')} · Replies: ${r.reply_count || 0}</div>
        ${r.resend_email_id ? `<div class="tbl__sub mono">ID: ${esc(r.resend_email_id.slice(0, 14))}…</div>` : ''}
      </td>
      <td>
        <div class="actions">
          <button class="btn btn--red btn--sm" data-reply-type="fanclub" data-id="${r.id}" data-email="${esc(r.email)}" data-name="${esc(r.full_name)}" data-agent="${esc(r.agent_id)}">Reply</button>
          <select class="sel" style="min-width:100px;padding:6px 8px;font-size:11px" data-status-type="fanclub" data-id="${r.id}" aria-label="Status">
            ${['new', 'replied', 'archived'].map((s) => `<option value="${s}" ${r.status === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>
      </td>
    </tr>
  `).join('') : '<tr><td colspan="6" class="muted">No Fan Club sign-ups match your filter yet.</td></tr>';
}

$('#fcSearch').addEventListener('input', renderFanclub);
$('#fcFilter').addEventListener('change', renderFanclub);

/* ---------- Newsletter Table ---------- */
function getFilteredNewsletter() {
  const rows = state.overview?.newsletter || [];
  const q = ($('#nlSearch').value || '').trim().toLowerCase();
  const st = $('#nlFilter').value;
  return rows.filter((r) => {
    if (st !== 'all' && r.status !== st) return false;
    if (!q) return true;
    return [r.name, r.email, r.source_url, r.ip_country].some((x) => String(x || '').toLowerCase().includes(q));
  });
}

function renderNewsletter() {
  const rows = getFilteredNewsletter();
  $('#nlBody').innerHTML = rows.length ? rows.map((r) => `
    <tr>
      <td>
        <div class="tbl__main">${esc(r.name || 'Subscriber')}</div>
        <div class="tbl__sub"><a href="mailto:${esc(r.email)}">${esc(r.email)}</a></div>
      </td>
      <td class="mono">${esc(r.source_url || '/')}</td>
      <td>${esc([r.ip_city, r.ip_country].filter(Boolean).join(', ') || '—')}</td>
      <td>
        ${statusBadge(r.status)}
        <div class="tbl__sub mono">Replies: ${r.reply_count || 0}</div>
      </td>
      <td class="mono">${esc(fmtDate(r.created_at))}</td>
      <td>
        <div class="actions">
          <button class="btn btn--red btn--sm" data-reply-type="newsletter" data-id="${r.id}" data-email="${esc(r.email)}" data-name="${esc(r.name || r.email)}">Reply</button>
          <select class="sel" style="min-width:110px;padding:6px 8px;font-size:11px" data-status-type="newsletter" data-id="${r.id}" aria-label="Status">
            ${['active', 'replied', 'unsubscribed'].map((s) => `<option value="${s}" ${r.status === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>
      </td>
    </tr>
  `).join('') : '<tr><td colspan="6" class="muted">No newsletter subscribers yet.</td></tr>';
}

$('#nlSearch').addEventListener('input', renderNewsletter);
$('#nlFilter').addEventListener('change', renderNewsletter);

/* ---------- Traffic & Sources ---------- */
function renderBars(elId, rows) {
  const host = $(elId);
  if (!rows?.length) { host.innerHTML = '<p class="muted">No visits recorded in this period yet.</p>'; return; }
  const max = Math.max(...rows.map((r) => r.count), 1);
  host.innerHTML = rows.map((r) => `
    <div class="bar-row">
      <div class="bar-row__top">
        <span>${esc(r.label)}</span>
        <span class="mono">${r.count}</span>
      </div>
      <div class="bar-row__track"><div class="bar-row__fill" style="width:${Math.max(4, Math.round((r.count / max) * 100))}%"></div></div>
    </div>
  `).join('');
}

function renderTraffic(t) {
  if (!t) return;
  $('#trafficSummaryMeta').textContent = `${t.totalViews} page views · ${t.uniqueSessions} unique sessions`;
  const series = t.dailySeries || [];
  if (!series.length) {
    $('#dailyChart').innerHTML = '<p class="muted">Visit pages across danielcraigofficial.com to populate the daily traffic chart.</p>';
  } else {
    const W = 720, H = 170, padL = 28, padB = 26, padT = 14;
    const maxV = Math.max(...series.map((d) => d.views), 1);
    const barW = Math.max(12, Math.min(44, Math.floor((W - padL - 20) / series.length) - 6));
    const gap = Math.max(4, Math.floor(((W - padL - 20) - barW * series.length) / Math.max(series.length, 1)));
    const bars = series.map((d, idx) => {
      const h = Math.max(3, Math.round((d.views / maxV) * (H - padT - padB)));
      const x = padL + idx * (barW + gap);
      const y = H - padB - h;
      return `<g>
        <rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="3" fill="#B81D24"></rect>
        <text x="${x + barW / 2}" y="${y - 4}" text-anchor="middle" fill="#C8A86B" font-size="10" font-family="JetBrains Mono">${d.views}</text>
        <text x="${x + barW / 2}" y="${H - 8}" text-anchor="middle" fill="rgba(244,243,239,0.55)" font-size="9" font-family="JetBrains Mono">${esc(d.day.slice(5))}</text>
      </g>`;
    }).join('');
    $('#dailyChart').innerHTML = `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${bars}</svg>`;
  }

  renderBars('#barsCountries', t.topCountries);
  renderBars('#barsCities', t.topCities);
  renderBars('#barsReferrers', t.topReferrers);
  renderBars('#barsPages', t.topPages);
  renderBars('#barsDevices', t.devices);

  const visits = t.recentVisits || [];
  $('#visitsBody').innerHTML = visits.length ? visits.map((v) => `
    <tr>
      <td class="mono">${esc(v.path)}</td>
      <td>${esc(v.utm_source ? `${v.referrer_host} (utm:${v.utm_source})` : (v.referrer_host || 'Direct'))}</td>
      <td>${esc([v.city, v.country].filter(Boolean).join(', ') || '—')}</td>
      <td class="mono">${esc(v.device_type)} · ${esc(v.browser)}</td>
      <td class="mono">${esc(fmtDate(v.created_at))}</td>
    </tr>
  `).join('') : '<tr><td colspan="5" class="muted">No visitor hits recorded yet.</td></tr>';
}

/* ---------- Sent Replies ---------- */
function renderReplies(replies = []) {
  $('#repliesBody').innerHTML = replies.length ? replies.map((r) => `
    <tr>
      <td>
        <div class="tbl__main">${esc(r.recipient_name || r.recipient_email)}</div>
        <div class="tbl__sub">${esc(r.recipient_email)} (${esc(r.target_type)})</div>
      </td>
      <td class="tbl__sub mono">${esc(r.from_email)}</td>
      <td>
        <div class="tbl__main">${esc(r.subject)}</div>
        <div class="tbl__sub">${esc(r.body)}</div>
      </td>
      <td class="mono">${esc(r.resend_email_id || '—')}</td>
      <td class="mono">${esc(fmtDate(r.created_at))}</td>
    </tr>
  `).join('') : '<tr><td colspan="5" class="muted">No replies sent from the Admin Console yet.</td></tr>';
}

/* ---------- Status & Reply Delegated Actions ---------- */
document.addEventListener('change', async (e) => {
  const sel = e.target.closest('select[data-status-type]');
  if (!sel) return;
  try {
    await api('/api/admin/reply', {
      method: 'PATCH',
      body: JSON.stringify({ targetType: sel.dataset.statusType, id: Number(sel.dataset.id), status: sel.value }),
    });
    await loadOverview();
  } catch (err) {
    alert(err.message);
  }
});

document.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-reply-type]');
  if (!btn) return;
  const type = btn.dataset.replyType;
  const id = Number(btn.dataset.id);
  const email = btn.dataset.email;
  const name = btn.dataset.name;
  const agent = btn.dataset.agent;
  openReplyModal({
    type,
    id,
    name,
    email,
    subject: type === 'fanclub'
      ? `Re: Daniel Craig Official Fan Club (${agent || 'Membership'})`
      : 'Daniel Craig Official Dispatch',
    body: `Hello ${name.split(' ')[0] || 'there'},\n\nThank you for reaching out to the Daniel Craig Official website.\n\nBest regards,\nDaniel Craig Management`,
  });
});

$('#composeBtn').addEventListener('click', () => {
  openReplyModal({
    type: 'custom',
    id: null,
    name: '',
    email: '',
    subject: '',
    body: '',
  });
});

function openReplyModal({ type, id, name, email, subject, body }) {
  state.replyTarget = { type, id, name };
  $('#replyModalTitle').textContent = name ? `Reply to ${name}` : 'Compose Email via Resend';
  $('#rFromAlias').value = type === 'fanclub' ? 'fanclub' : 'management';
  $('#rToEmail').value = email || '';
  $('#rSubject').value = subject || '';
  $('#rBody').value = body || '';
  $('#replyStatus').textContent = '';

  const past = (state.overview?.replies || []).filter(
    (r) => email && r.recipient_email.toLowerCase() === email.toLowerCase(),
  );
  if (past.length) {
    $('#replyThread').hidden = false;
    $('#replyThread').innerHTML = `<div class="muted mono" style="font-size:11px">PAST REPLIES TO ${esc(email)}</div>` +
      past.map((p) => `<div class="thread__item"><b>${esc(p.subject)}</b> · <span class="mono muted">${esc(fmtDate(p.created_at))}</span><br><span class="muted">${esc(p.body)}</span></div>`).join('');
  } else {
    $('#replyThread').hidden = true;
    $('#replyThread').innerHTML = '';
  }

  $('#replyModal').hidden = false;
}

const closeReplyModal = () => { $('#replyModal').hidden = true; };
$('#replyClose').addEventListener('click', closeReplyModal);
$('#replyCancel').addEventListener('click', closeReplyModal);
$('#replyModal').addEventListener('click', (e) => { if (e.target === $('#replyModal')) closeReplyModal(); });

$('#replyForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = $('#replySendBtn');
  const st = $('#replyStatus');
  btn.disabled = true;
  st.style.color = '#C8A86B';
  st.textContent = 'Sending via Resend…';
  try {
    const out = await api('/api/admin/reply', {
      method: 'POST',
      body: JSON.stringify({
        targetType: state.replyTarget.type,
        targetId: state.replyTarget.id,
        recipientName: state.replyTarget.name,
        recipientEmail: $('#rToEmail').value.trim(),
        fromAlias: $('#rFromAlias').value,
        subject: $('#rSubject').value.trim(),
        message: $('#rBody').value.trim(),
        bccManagement: $('#rBccMgmt').checked,
      }),
    });
    st.style.color = '#7EE2A8';
    st.textContent = `Sent via Resend (ID: ${out.resendEmailId || 'ok'})`;
    await loadOverview();
    setTimeout(closeReplyModal, 900);
  } catch (err) {
    st.style.color = '#FF7B80';
    st.textContent = err.message || 'Send failed';
  } finally {
    btn.disabled = false;
  }
});

/* ---------- CSV Export ---------- */
function exportCsv(filename, headers, rows) {
  const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = [headers.map(cell).join(','), ...rows.map((r) => r.map(cell).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = filename;
  a.click();
}

$('#fcExportBtn').addEventListener('click', () => {
  const rows = getFilteredFanclub();
  exportCsv('fanclub-signups.csv',
    ['ID', 'Agent ID', 'Name', 'Email', 'Phone', 'Country', 'Favorite Film', 'Card Theme', 'Message', 'Status', 'Created'],
    rows.map((r) => [r.id, r.agent_id, r.full_name, r.email, r.phone, r.country, r.favorite_film, r.card_theme, r.message, r.status, r.created_at]));
});

$('#nlExportBtn').addEventListener('click', () => {
  const rows = getFilteredNewsletter();
  exportCsv('newsletter-subscribers.csv',
    ['ID', 'Name', 'Email', 'Source', 'Status', 'Created'],
    rows.map((r) => [r.id, r.name, r.email, r.source_url, r.status, r.created_at]));
});

boot();
