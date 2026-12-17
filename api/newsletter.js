// Official Dispatch Newsletter sign-up — POST /api/newsletter
import { resolveEmailConfig, sendCustomEmail } from '../lib/join-handler.mjs';
import { recordNewsletterSignup } from '../lib/db.mjs';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clean = (v, n = 160) => String(v ?? '').replace(/[\r\n<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function handleNewsletter(body, env = process.env, reqMeta = {}) {
  const b = body && typeof body === 'object' ? body : {};
  if (b.company) return { status: 200, body: { ok: true, mode: 'accepted' } };

  const name = clean(b.name, 80);
  const email = clean(b.email, 120).toLowerCase();
  const sourceUrl = clean(b.source, 200) || '/';

  if (!EMAIL_RE.test(email)) {
    return { status: 400, body: { ok: false, error: 'Please enter a valid email address.' } };
  }

  const { isRealResendKey, from, fanclubTo, managementTo, sendWelcome } = resolveEmailConfig(env);
  const fanclubSet = new Set(fanclubTo.map((x) => x.toLowerCase()));
  const bcc = managementTo.filter((x) => !fanclubSet.has(x.toLowerCase()));

  let deliveryMode = 'local';
  let resendEmailId = '';

  if (isRealResendKey) {
    try {
      const adminRes = await sendCustomEmail(env, {
        from,
        to: fanclubTo,
        bcc,
        replyTo: email,
        subject: `Newsletter Sign-Up: ${name || email}`,
        html: `<!doctype html><html><body style="margin:0;padding:0;background:#08090B;color:#F4F3EF;font-family:Helvetica,Arial,sans-serif">
          <div style="max-width:560px;margin:0 auto;padding:32px 24px;background:#111317;border:1px solid rgba(255,255,255,0.12)">
            <p style="color:#B81D24;letter-spacing:0.2em;font-size:11px;font-weight:700;text-transform:uppercase;margin:0 0 10px">● Official Dispatch · New Newsletter Subscriber</p>
            <h1 style="font-size:24px;margin:0 0 16px;color:#FFFFFF">${esc(name || email)}</h1>
            <p style="font-size:14px;color:rgba(244,243,239,0.85);margin:0 0 8px"><b>Email:</b> ${esc(email)}</p>
            ${name ? `<p style="font-size:14px;color:rgba(244,243,239,0.85);margin:0 0 8px"><b>Name:</b> ${esc(name)}</p>` : ''}
            <p style="font-size:14px;color:rgba(244,243,239,0.85);margin:0"><b>Source:</b> ${esc(sourceUrl)}</p>
          </div></body></html>`,
        text: `NEW NEWSLETTER SUBSCRIBER\nEmail: ${email}\n${name ? `Name: ${name}\n` : ''}Source: ${sourceUrl}`,
      });
      resendEmailId = adminRes?.id || '';
      deliveryMode = 'resend';

      if (sendWelcome) {
        await sendCustomEmail(env, {
          from,
          to: [email],
          replyTo: fanclubTo[0],
          subject: 'Subscribed: Daniel Craig Official Dispatch',
          html: `<!doctype html><html><body style="margin:0;padding:0;background:#08090B;color:#F4F3EF;font-family:Helvetica,Arial,sans-serif">
            <div style="max-width:560px;margin:0 auto;padding:32px 24px;background:#111317;border:1px solid rgba(255,255,255,0.12)">
              <p style="color:#B81D24;letter-spacing:0.2em;font-size:11px;font-weight:700;text-transform:uppercase;margin:0 0 10px">● Daniel Craig Official Dispatch</p>
              <h1 style="font-size:24px;margin:0 0 14px;color:#FFFFFF">You're on the list${name ? `, ${esc(name.split(' ')[0])}` : ''}.</h1>
              <p style="font-size:15px;line-height:1.65;color:rgba(244,243,239,0.82);margin:0">You will receive major Daniel Craig film announcements, archive drops, and 007 updates. Reply anytime to reach the official team.</p>
            </div></body></html>`,
          text: `You're subscribed to the Daniel Craig Official Dispatch.`,
        });
      }
    } catch (err) {
      console.error('[newsletter] Resend error:', err.message);
      return { status: 502, body: { ok: false, error: 'Newsletter email service is temporarily unavailable.' } };
    }
  }

  try {
    await recordNewsletterSignup({
      name,
      email,
      sourceUrl,
      deliveryMode,
      resendEmailId,
      ipCountry: reqMeta.ipCountry || '',
      ipCity: reqMeta.ipCity || '',
    }, env);
  } catch (dbErr) {
    console.error('[newsletter] DB error:', dbErr.message);
  }

  return {
    status: 200,
    body: {
      ok: true,
      delivered: deliveryMode === 'resend',
      mode: deliveryMode,
      emailId: resendEmailId || null,
    },
  };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  let city = '';
  try { city = decodeURIComponent(String(req.headers['x-vercel-ip-city'] || '').trim()); } catch {}
  const out = await handleNewsletter(body, process.env, {
    ipCountry: String(req.headers['x-vercel-ip-country'] || '').trim(),
    ipCity: city,
  });
  return res.status(out.status).json(out.body);
}
