// Lightweight page-view & referrer beacon — POST /api/track
import { recordTrafficEvent } from '../lib/db.mjs';

const BOT_RE = /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|whatsapp|telegrambot|discordbot|headless|lighthouse/i;

function parseDevice(ua = '') {
  if (/ipad|tablet|playbook|silk/i.test(ua)) return 'Tablet';
  if (/mobi|iphone|android/i.test(ua)) return 'Mobile';
  return 'Desktop';
}

function parseBrowser(ua = '') {
  if (/edg\//i.test(ua)) return 'Edge';
  if (/opr\/|opera/i.test(ua)) return 'Opera';
  if (/chrome|crios/i.test(ua) && !/edg\//i.test(ua)) return 'Chrome';
  if (/firefox|fxios/i.test(ua)) return 'Firefox';
  if (/safari/i.test(ua) && !/chrome|crios/i.test(ua)) return 'Safari';
  return 'Other';
}

function parseRefHost(ref = '') {
  if (!ref) return 'Direct';
  try {
    const u = new URL(ref);
    const h = u.hostname.replace(/^www\./, '');
    if (h === 'danielcraigofficial.com') return 'Internal';
    return h || 'Direct';
  } catch {
    return 'Direct';
  }
}

export async function handleTrack(body, headers = {}, env = process.env) {
  const ua = String(headers['user-agent'] || '');
  if (BOT_RE.test(ua)) return { status: 204 };

  const b = body && typeof body === 'object' ? body : {};
  const pagePath = String(b.path || '/').slice(0, 180);
  if (pagePath.startsWith('/admin') || pagePath.startsWith('/api')) return { status: 204 };

  const referrer = String(b.referrer || '').slice(0, 300);
  const country = String(headers['x-vercel-ip-country'] || '').trim() || 'Direct / Local';
  const region = String(headers['x-vercel-ip-country-region'] || '').trim();
  let city = '';
  try { city = decodeURIComponent(String(headers['x-vercel-ip-city'] || '').trim()); } catch {}

  try {
    await recordTrafficEvent({
      path: pagePath,
      referrer,
      referrerHost: parseRefHost(referrer),
      utmSource: String(b.utmSource || '').slice(0, 80),
      utmMedium: String(b.utmMedium || '').slice(0, 80),
      utmCampaign: String(b.utmCampaign || '').slice(0, 80),
      country,
      region,
      city,
      deviceType: parseDevice(ua),
      browser: parseBrowser(ua),
      sessionId: String(b.sid || '').slice(0, 64),
    }, env);
  } catch (err) {
    console.error('[track]', err.message);
  }
  return { status: 204 };
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).end();
  }
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  const out = await handleTrack(body, req.headers, process.env);
  return res.status(out.status).end();
}
