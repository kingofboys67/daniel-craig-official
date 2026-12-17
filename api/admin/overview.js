// Admin overview aggregation endpoint — GET /api/admin/overview?range=30d
import { requireAdmin } from '../../lib/admin-auth.mjs';
import { getAdminOverview } from '../../lib/db.mjs';
import { resolveEmailConfig } from '../../lib/join-handler.mjs';

export async function handleAdminOverview(req, res, queryRange = '30d', env = process.env) {
  if (!requireAdmin(req, res, env)) return null;
  const range = ['24h', '7d', '30d', 'all'].includes(queryRange) ? queryRange : '30d';
  const overview = await getAdminOverview({ range }, env);
  const cfg = resolveEmailConfig(env);
  return {
    status: 200,
    body: {
      ok: true,
      ...overview,
      config: {
        domain: 'www.danielcraigofficial.com',
        resendActive: cfg.isRealResendKey,
        from: cfg.from,
        fanclubTo: cfg.fanclubTo,
        managementTo: cfg.managementTo,
        sendWelcome: cfg.sendWelcome,
      },
      catalog: { films: 46, photos: 256, videos: 50, routes: 7 },
    },
  };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }
  try {
    const url = new URL(req.url, 'https://www.danielcraigofficial.com');
    const out = await handleAdminOverview(req, res, url.searchParams.get('range') || '30d', process.env);
    if (!out) return;
    return res.status(out.status).json(out.body);
  } catch (err) {
    console.error('[admin/overview]', err.message);
    return res.status(500).json({ ok: false, error: 'Failed to load admin overview' });
  }
}
