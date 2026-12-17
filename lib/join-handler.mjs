// Fan Club signup handler — shared by local dev server (server.mjs) and
// Vercel serverless functions (api/fanclub-signup.js & api/join.js). Zero dependencies.
//
// Plug-and-play Resend workflow (auto-activates when RESEND_API_KEY + inbox config are set),
// with optional SMTP fallback and graceful pre-domain local fallback.
import fs from 'node:fs/promises';
import path from 'node:path';
import tls from 'node:tls';
import { recordFanclubSignup } from './db.mjs';

const DEFAULT_FROM = 'Daniel Craig Management <management@danielcraigofficial.com>';
const DEFAULT_FANCLUB_INBOX = 'fanclub@danielcraigofficial.com';
const DEFAULT_MANAGEMENT_INBOX = 'management@danielcraigofficial.com';

const unquote = (v) => String(v ?? '').trim().replace(/^["']+|["']+$/g, '').trim();

const parseEmailList = (raw, fallback) => {
  const list = unquote(raw).split(',').map((s) => unquote(s)).filter(Boolean);
  return list.length ? list : [fallback];
};

export function resolveEmailConfig(env = process.env) {
  const apiKey = unquote(env.RESEND_API_KEY);
  const isRealResendKey = Boolean(apiKey && !/^re_(your|placeholder|xxx)/i.test(apiKey));
  const from = unquote(env.CUSTOM_FROM_EMAIL || env.FANCLUB_FROM) || DEFAULT_FROM;
  const fanclubTo = parseEmailList(
    env.FANCLUB_INBOX_EMAIL || env.ADMIN_NOTIFICATION_EMAIL || env.FANCLUB_NOTIFY_TO,
    DEFAULT_FANCLUB_INBOX,
  );
  const managementTo = parseEmailList(env.MANAGEMENT_INBOX_EMAIL, DEFAULT_MANAGEMENT_INBOX);
  const sendWelcome = unquote(env.SEND_WELCOME_EMAIL || env.SEND_MEMBER_CONFIRMATION || 'false').toLowerCase() === 'true';
  return { apiKey, isRealResendKey, from, fanclubTo, managementTo, sendWelcome };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^[+0-9 ()\-]{7,20}$/;
const clean = (v, n = 200) => String(v ?? '').replace(/[\r\n<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const cleanMultiline = (v, n = 1000) => String(v ?? '').replace(/[<>]/g, '').replace(/\r\n/g, '\n').trim().slice(0, n);
const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function validate(body) {
  if (!body || typeof body !== 'object') return { error: 'Invalid submission payload' };
  if (body.company) return { spam: true }; // hidden honeypot bot protection

  const now = new Date();
  const londonTime = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', dateStyle: 'medium', timeStyle: 'medium',
  }).format(now);

  const m = {
    fullName: clean(body.fullName, 80),
    email: clean(body.email, 120).toLowerCase(),
    phone: clean(body.phone, 24),
    country: clean(body.country, 60),
    favoriteFilm: clean(body.favoriteFilm, 80),
    message: cleanMultiline(body.message, 1000),
    agentId: clean(body.agentId, 20),
    joinDate: clean(body.joinDate, 20),
    cardTheme: clean(body.cardTheme, 20) || 'obsidian',
    source: clean(body.source, 200),
    inquiryType: clean(body.inquiryType || body.type || body.route, 32).toLowerCase(),
    submittedAt: now.toISOString(),
    submittedAtLondon: `${londonTime} (Europe/London)`,
  };

  if (!m.fullName || m.fullName.length < 2) return { error: 'Full name is required' };
  if (!EMAIL_RE.test(m.email)) return { error: 'A valid email address is required' };
  if (!PHONE_RE.test(m.phone)) return { error: 'A valid phone number is required' };
  if (!m.country) return { error: 'Country is required' };
  if (!/^DC-007-\d{4}$/.test(m.agentId)) m.agentId = `DC-007-${Math.floor(1000 + Math.random() * 9000)}`;

  let photo = null;
  if (typeof body.photo === 'string' && body.photo.startsWith('data:image/')) {
    const [, mime, b64] = body.photo.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/) || [];
    if (b64 && b64.length < 1_400_000) photo = { mime, b64 };
  }
  return { member: m, photo };
}

const rows = (m) => [
  ['Full Name', m.fullName],
  ['Email', m.email],
  ['Phone', m.phone],
  ['Country', m.country],
  ['Favorite Film', m.favoriteFilm || 'Not specified'],
  ['Agent ID', m.agentId],
  ['Card Theme', m.cardTheme],
  ...(m.message ? [['Message', m.message]] : []),
  ['Submitted (London)', m.submittedAtLondon],
  ['Submitted (UTC)', m.submittedAt],
  ...(m.source ? [['Source URL', m.source]] : []),
];

const adminHtml = (m, photo) => `<!doctype html>
<html><body style="margin:0;padding:0;background:#08090B;color:#F4F3EF;font-family:Helvetica,Arial,sans-serif">
  <div style="max-width:600px;margin:0 auto;padding:36px 28px;background:#111317;border:1px solid rgba(255,255,255,0.12)">
    <p style="color:#B81D24;letter-spacing:0.2em;font-size:11px;font-weight:700;text-transform:uppercase;margin:0 0 10px">● 007 Inner Circle · New Member Sign-Up</p>
    <h1 style="font-size:28px;line-height:1.15;margin:0 0 22px;color:#FFFFFF">${escHtml(m.fullName)}</h1>
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      ${rows(m).map(([k, v]) => `<tr>
        <td style="padding:10px 16px 10px 0;border-bottom:1px solid rgba(255,255,255,0.1);color:rgba(244,243,239,0.62);font-size:11px;letter-spacing:0.12em;text-transform:uppercase;white-space:nowrap;vertical-align:top">${escHtml(k)}</td>
        <td style="padding:10px 0;border-bottom:1px solid rgba(255,255,255,0.1);color:#FFFFFF;line-height:1.5;white-space:pre-wrap">${escHtml(v)}</td>
      </tr>`).join('')}
    </table>
    ${photo ? '<p style="font-size:12px;color:rgba(244,243,239,0.65);margin:18px 0 0">Member profile photo attached to this email.</p>' : ''}
    <p style="font-size:11px;color:rgba(244,243,239,0.45);margin:26px 0 0;letter-spacing:0.08em">DANIEL CRAIG OFFICIAL FAN CLUB · SHAKEN, NEVER STATIC</p>
  </div>
</body></html>`;

const adminText = (m) => [
  'DANIEL CRAIG OFFICIAL FAN CLUB · NEW MEMBER SIGN-UP',
  '==================================================',
  ...rows(m).map(([k, v]) => `${k}: ${v}`),
].join('\n');

const welcomeHtml = (m) => `<!doctype html>
<html><body style="margin:0;padding:0;background:#08090B;color:#F4F3EF;font-family:Helvetica,Arial,sans-serif">
  <div style="max-width:580px;margin:0 auto;padding:36px 28px;background:#111317;border:1px solid rgba(255,255,255,0.12)">
    <p style="color:#B81D24;letter-spacing:0.2em;font-size:11px;font-weight:700;text-transform:uppercase;margin:0 0 12px">● Clearance Granted · 007 Inner Circle</p>
    <h1 style="font-size:28px;line-height:1.15;margin:0 0 16px;color:#FFFFFF">Welcome, ${escHtml(m.fullName.split(' ')[0])}.</h1>
    <p style="font-size:15px;line-height:1.65;color:rgba(244,243,239,0.82);margin:0 0 18px">Your membership in the Daniel Craig Official Fan Club is now active. Keep your Agent ID below for premiere announcements and archive drops.</p>
    <div style="padding:16px 20px;background:#08090B;border:1px solid rgba(255,255,255,0.2);border-radius:8px;margin:0 0 22px">
      <div style="font-size:10px;letter-spacing:0.16em;text-transform:uppercase;color:rgba(244,243,239,0.58)">Assigned Agent ID</div>
      <div style="font-size:22px;font-weight:700;letter-spacing:0.08em;color:#FFFFFF;margin-top:4px">${escHtml(m.agentId)}</div>
    </div>
    <p style="font-style:italic;font-size:16px;color:#FFFFFF;margin:0">“Shaken, never static.”</p>
  </div>
</body></html>`;

const welcomeText = (m) => [
  `Welcome to the Daniel Craig Official Fan Club, ${m.fullName.split(' ')[0]}.`,
  `Assigned Agent ID: ${m.agentId}`,
  '',
  'Shaken, never static.',
].join('\n');

export async function postResendEmail(apiKey, payload) {
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${await r.text()}`);
  return r.json().catch(() => ({}));
}

export async function sendCustomEmail(env = process.env, { from, to, bcc, replyTo, subject, html, text } = {}) {
  const cfg = resolveEmailConfig(env);
  if (!cfg.isRealResendKey) throw new Error('Resend API key is not configured');
  const toList = Array.isArray(to) ? to : [to].filter(Boolean);
  if (!toList.length) throw new Error('Recipient email is required');
  return postResendEmail(cfg.apiKey, {
    from: from || cfg.from,
    to: toList,
    ...(Array.isArray(bcc) && bcc.length ? { bcc } : {}),
    ...(replyTo ? { reply_to: replyTo } : {}),
    subject: subject || 'Daniel Craig Official',
    html: html || undefined,
    text: text || undefined,
  });
}

export async function sendManagementNotification(env = process.env, { subject, html, text, replyTo } = {}) {
  const { apiKey, isRealResendKey, from, managementTo } = resolveEmailConfig(env);
  if (!isRealResendKey || !managementTo.length) throw new Error('Resend credentials not configured');
  return postResendEmail(apiKey, {
    from,
    to: managementTo,
    ...(replyTo ? { reply_to: replyTo } : {}),
    subject: subject || 'Daniel Craig Official · Management Notification',
    html,
    text,
  });
}

async function viaResend(env, m, photo, options = {}) {
  const { apiKey, isRealResendKey, from, fanclubTo, managementTo, sendWelcome } = resolveEmailConfig(env);
  if (!isRealResendKey || (!fanclubTo.length && !managementTo.length)) {
    throw new Error('Resend credentials not configured');
  }

  const kind = String(options.inquiryType || m.inquiryType || '').toLowerCase();
  const isManagement = ['management', 'general', 'inquiry', 'alert', 'system'].includes(kind);

  if (isManagement) {
    const adminRes = await sendManagementNotification(env, {
      subject: `Management / Site Record: ${m.fullName} (${m.agentId})`,
      html: adminHtml(m, photo),
      text: adminText(m),
      replyTo: m.email || undefined,
    });
    console.info('[fanclub-signup] Resend dispatched:', JSON.stringify({
      agentId: m.agentId,
      route: 'management',
      from,
      to: managementTo,
      bcc: [],
      replyTo: m.email || null,
      sendWelcome: false,
      adminEmailId: adminRes?.id || null,
      welcomeEmailId: null,
    }));
    return { adminEmailId: adminRes?.id || null, welcomeEmailId: null };
  }

  const fanclubSet = new Set(fanclubTo.map((e) => e.toLowerCase()));
  const bcc = managementTo.filter((e) => !fanclubSet.has(e.toLowerCase()));

  const adminRes = await postResendEmail(apiKey, {
    from,
    to: fanclubTo,
    ...(bcc.length ? { bcc } : {}),
    ...(m.email ? { reply_to: m.email } : {}),
    subject: `New Fan Club Sign-Up: ${m.fullName} (${m.agentId})`,
    html: adminHtml(m, photo),
    text: adminText(m),
    attachments: photo ? [{ filename: `${m.agentId}.${photo.mime.split('/')[1]}`, content: photo.b64 }] : undefined,
  });

  let welcomeRes = null;
  if (sendWelcome) {
    welcomeRes = await postResendEmail(apiKey, {
      from,
      to: [m.email],
      reply_to: fanclubTo[0],
      subject: `Clearance Granted: Agent ${m.agentId}`,
      html: welcomeHtml(m),
      text: welcomeText(m),
    });
  }

  console.info('[fanclub-signup] Resend dispatched:', JSON.stringify({
    agentId: m.agentId,
    route: 'fanclub',
    from,
    to: fanclubTo,
    bcc,
    replyTo: m.email || null,
    sendWelcome,
    adminEmailId: adminRes?.id || null,
    welcomeEmailId: welcomeRes?.id || null,
  }));

  return { adminEmailId: adminRes?.id || null, welcomeEmailId: welcomeRes?.id || null };
}

// Optional SMTPS fallback (implicit TLS, AUTH LOGIN) if SMTP is ever preferred over Resend.
function viaSmtp(env, m, photo) {
  const { SMTP_HOST, SMTP_PORT = '465', SMTP_USER, SMTP_PASS } = env;
  const to = (env.FANCLUB_INBOX_EMAIL || env.ADMIN_NOTIFICATION_EMAIL || env.FANCLUB_NOTIFY_TO || env.MANAGEMENT_INBOX_EMAIL || SMTP_USER || '').split(',')[0].trim();
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !to) return Promise.reject(new Error('SMTP not configured'));
  const from = (env.CUSTOM_FROM_EMAIL || env.FANCLUB_FROM_EMAIL || DEFAULT_FROM || SMTP_USER).replace(/^.*<([^>]+)>$/, '$1').trim();
  const boundary = `dc007${Date.now()}`;
  const b64 = (s) => Buffer.from(s).toString('base64');
  const body = [
    `From: Daniel Craig Fan Club <${from}>`,
    `To: <${to}>`,
    `Reply-To: <${m.email}>`,
    `Subject: =?UTF-8?B?${b64(`New Fan Club Sign-Up: ${m.fullName} (${m.agentId})`)}?=`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    b64(adminHtml(m, photo)).replace(/.{76}/g, '$&\r\n'),
    ...(photo ? [`--${boundary}`, `Content-Type: ${photo.mime}; name="${m.agentId}.jpg"`, 'Content-Transfer-Encoding: base64', `Content-Disposition: attachment; filename="${m.agentId}.jpg"`, '', photo.b64.replace(/.{76}/g, '$&\r\n')] : []),
    `--${boundary}--`,
    '',
  ].join('\r\n').replace(/^\./gm, '..');
  const steps = [null, 'EHLO danielcraigofficial.com', 'AUTH LOGIN', b64(SMTP_USER), b64(SMTP_PASS), `MAIL FROM:<${from}>`, `RCPT TO:<${to}>`, 'DATA', `${body}\r\n.`, 'QUIT'];
  return new Promise((resolve, reject) => {
    const sock = tls.connect(+SMTP_PORT, SMTP_HOST, { servername: SMTP_HOST });
    let i = 0, buf = '';
    sock.setTimeout(15000, () => { sock.destroy(); reject(new Error('SMTP timeout')); });
    sock.on('data', (d) => {
      buf += d.toString();
      const lines = buf.split('\r\n').filter(Boolean);
      const last = lines[lines.length - 1] || '';
      if (!buf.endsWith('\r\n') || !/^\d{3} /.test(last)) return;
      const code = +last.slice(0, 3); buf = '';
      if (code >= 400) { sock.destroy(); return reject(new Error(`SMTP ${code}`)); }
      i++; if (i < steps.length) sock.write(steps[i] + '\r\n'); else { sock.end(); resolve(); }
    });
    sock.on('error', reject);
  });
}

async function viaLocalFallback(m, photo, root) {
  const safeLog = {
    agentId: m.agentId,
    fullName: m.fullName,
    email: m.email,
    country: m.country,
    favoriteFilm: m.favoriteFilm || null,
    hasMessage: Boolean(m.message),
    photo: photo ? `${photo.mime} (${Math.round(photo.b64.length * 0.75 / 1024)} KB)` : null,
    submittedAt: m.submittedAt,
  };
  console.info('[fanclub-signup] Pre-domain fallback mode (RESEND_API_KEY not configured):', JSON.stringify(safeLog));
  try {
    const dir = path.join(root, '.data');
    await fs.mkdir(dir, { recursive: true });
    await fs.appendFile(path.join(dir, 'submissions.ndjson'), JSON.stringify({ ...m, photo: safeLog.photo }) + '\n');
  } catch {
    // Serverless read-only FS fallback: safely logged above without throwing
  }
}

export async function handleJoin(body, env = process.env, root = process.cwd(), reqMeta = {}) {
  const v = validate(body);
  if (v.spam) return { status: 200, body: { ok: true, mode: 'accepted' } };
  if (v.error) return { status: 400, body: { ok: false, error: v.error } };

  const requested = (env.JOIN_PROVIDER || '').toLowerCase();
  const { isRealResendKey, fanclubTo, managementTo } = resolveEmailConfig(env);
  const hasResend = Boolean(isRealResendKey && (fanclubTo.length || managementTo.length));
  const hasSmtp = Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);

  const mode = requested === 'smtp' || requested === 'hostinger'
    ? (hasSmtp ? 'smtp' : 'pre-domain-fallback')
    : (hasResend ? 'resend' : 'pre-domain-fallback');

  const safeRecord = async (extra = {}) => {
    try {
      await recordFanclubSignup({
        agentId: v.member.agentId,
        fullName: v.member.fullName,
        email: v.member.email,
        phone: v.member.phone,
        country: v.member.country,
        favoriteFilm: v.member.favoriteFilm,
        message: v.member.message,
        cardTheme: v.member.cardTheme,
        sourceUrl: v.member.source,
        deliveryMode: extra.deliveryMode || mode,
        resendEmailId: extra.resendEmailId || '',
        welcomeEmailId: extra.welcomeEmailId || '',
        ipCountry: reqMeta.ipCountry || '',
        ipCity: reqMeta.ipCity || '',
        userAgent: reqMeta.userAgent || '',
      }, env);
    } catch (dbErr) {
      console.error('[fanclub-signup] db record failed:', dbErr.message);
    }
  };

  try {
    if (mode === 'resend') {
      const res = await viaResend(env, v.member, v.photo);
      await safeRecord({
        deliveryMode: 'resend',
        resendEmailId: res?.adminEmailId || '',
        welcomeEmailId: res?.welcomeEmailId || '',
      });
      return {
        status: 200,
        body: {
          ok: true,
          delivered: true,
          mode: 'resend',
          agentId: v.member.agentId,
          emailId: res?.adminEmailId || null,
          welcomeEmailId: res?.welcomeEmailId || null,
        },
      };
    }
    if (mode === 'smtp') {
      await viaSmtp(env, v.member, v.photo);
      await safeRecord({ deliveryMode: 'smtp' });
      return {
        status: 200,
        body: { ok: true, delivered: true, mode: 'smtp', agentId: v.member.agentId },
      };
    }
    await viaLocalFallback(v.member, v.photo, root);
    await safeRecord({ deliveryMode: 'pre-domain-fallback' });
    return {
      status: 200,
      body: {
        ok: true,
        delivered: false,
        mode: 'pre-domain-fallback',
        agentId: v.member.agentId,
        note: 'Recorded locally in pre-domain mode. Set RESEND_API_KEY, FANCLUB_INBOX_EMAIL, and MANAGEMENT_INBOX_EMAIL to enable email delivery.',
      },
    };
  } catch (e) {
    console.error('[fanclub-signup]', e.message);
    return { status: 502, body: { ok: false, error: 'Signup email service is temporarily unavailable. Please try again.' } };
  }
}
