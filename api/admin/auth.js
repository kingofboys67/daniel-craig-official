// Admin authentication endpoint — GET / POST / DELETE /api/admin/auth
import {
  clearSessionCookie,
  createSessionToken,
  isAdminAuthenticated,
  setSessionCookie,
  verifyPassword,
} from '../../lib/admin-auth.mjs';
import { getStorageMode, recordActivity } from '../../lib/db.mjs';
import { resolveEmailConfig } from '../../lib/join-handler.mjs';

export async function handleAdminAuth(req, res, body = {}, env = process.env) {
  res.setHeader('Cache-Control', 'no-store');
  const cfg = resolveEmailConfig(env);
  const publicConfig = {
    storage: getStorageMode(env),
    resendActive: cfg.isRealResendKey,
    from: cfg.from,
    fanclubTo: cfg.fanclubTo,
    managementTo: cfg.managementTo,
    sendWelcome: cfg.sendWelcome,
  };

  if (req.method === 'GET') {
    return {
      status: 200,
      body: { ok: true, authenticated: isAdminAuthenticated(req, env), config: publicConfig },
    };
  }

  if (req.method === 'DELETE') {
    clearSessionCookie(res, req);
    return { status: 200, body: { ok: true, authenticated: false } };
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST, DELETE');
    return { status: 405, body: { ok: false, error: 'Method not allowed' } };
  }

  const password = String(body?.password || '');
  if (!verifyPassword(password, env)) {
    return { status: 401, body: { ok: false, error: 'Invalid admin password.' } };
  }

  const token = createSessionToken(env);
  setSessionCookie(res, token, req);
  try {
    await recordActivity({
      eventType: 'admin_login',
      title: 'Admin Console Signed In',
      summary: 'Authenticated session started on /admin',
      actor: 'admin',
    }, env);
  } catch {}

  return { status: 200, body: { ok: true, authenticated: true, config: publicConfig } };
}

export default async function handler(req, res) {
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  const out = await handleAdminAuth(req, res, body, process.env);
  return res.status(out.status).json(out.body);
}
