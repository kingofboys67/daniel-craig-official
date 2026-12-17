// HMAC-SHA256 stateless cookie authentication for /admin routes. Zero external deps.
import crypto from 'node:crypto';

const COOKIE_NAME = 'dc_admin_session';
const TTL_MS = 7 * 24 * 3600 * 1000;
const unquote = (v) => String(v ?? '').trim().replace(/^["']+|["']+$/g, '').trim();

function getSecret(env = process.env) {
  return unquote(env.ADMIN_SESSION_SECRET) || unquote(env.ADMIN_PASSWORD) || unquote(env.RESEND_API_KEY) || '';
}

function sha256(val) {
  return crypto.createHash('sha256').update(String(val)).digest();
}

export function verifyPassword(input, env = process.env) {
  const expected = unquote(env.ADMIN_PASSWORD);
  const actual = String(input ?? '').trim();
  if (!expected || !actual) return false;
  return crypto.timingSafeEqual(sha256(actual), sha256(expected));
}

export function createSessionToken(env = process.env) {
  const secret = getSecret(env);
  if (!secret) throw new Error('ADMIN_SESSION_SECRET or ADMIN_PASSWORD must be configured');
  const payload = Buffer.from(JSON.stringify({
    role: 'admin',
    iat: Date.now(),
    exp: Date.now() + TTL_MS,
  })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token, env = process.env) {
  const secret = getSecret(env);
  if (!secret || !token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data.role === 'admin' && typeof data.exp === 'number' && data.exp > Date.now();
  } catch {
    return false;
  }
}

export function parseCookies(req) {
  const header = req.headers?.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function isAdminAuthenticated(req, env = process.env) {
  const cookies = parseCookies(req);
  return verifySessionToken(cookies[COOKIE_NAME], env);
}

export function isHttpsRequest(req) {
  const proto = req.headers?.['x-forwarded-proto'];
  if (proto) return String(proto).split(',')[0].trim() === 'https';
  return Boolean(req.socket?.encrypted);
}

export function setSessionCookie(res, token, req) {
  const secure = isHttpsRequest(req) ? '; Secure' : '';
  const maxAge = Math.floor(TTL_MS / 1000);
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${secure}`);
}

export function clearSessionCookie(res, req) {
  const secure = isHttpsRequest(req) ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secure}`);
}

export function requireAdmin(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'no-store');
  if (isAdminAuthenticated(req, env)) return true;
  res.statusCode = 401;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ ok: false, error: 'Unauthorized' }));
  return false;
}
