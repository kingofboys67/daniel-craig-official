// Vercel Serverless Function — POST /api/join (backwards-compatible alias for /api/fanclub-signup)
import { handleJoin } from '../lib/join-handler.mjs';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  const out = await handleJoin(body, process.env, '/tmp', {
    ipCountry: String(req.headers['x-vercel-ip-country'] || '').trim(),
    ipCity: decodeURIComponent(String(req.headers['x-vercel-ip-city'] || '').trim()),
    userAgent: String(req.headers['user-agent'] || '').slice(0, 240),
  });
  return res.status(out.status).json(out.body);
}
