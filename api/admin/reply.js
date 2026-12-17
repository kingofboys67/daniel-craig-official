// Admin direct email reply & status update — POST / PATCH /api/admin/reply
import { requireAdmin } from '../../lib/admin-auth.mjs';
import { recordAdminReply, updateRecordStatus } from '../../lib/db.mjs';
import { resolveEmailConfig, sendCustomEmail } from '../../lib/join-handler.mjs';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function handleAdminReply(req, res, body = {}, env = process.env) {
  if (!requireAdmin(req, res, env)) return null;

  if (req.method === 'PATCH') {
    const targetType = ['fanclub', 'newsletter'].includes(body?.targetType) ? body.targetType : null;
    const allowed = ['new', 'active', 'replied', 'archived', 'unsubscribed'];
    const status = allowed.includes(body?.status) ? body.status : null;
    if (!targetType || !body?.id || !status) {
      return { status: 400, body: { ok: false, error: 'Valid targetType, id, and status are required.' } };
    }
    await updateRecordStatus(targetType, body.id, status, env);
    return { status: 200, body: { ok: true, targetType, id: Number(body.id), status } };
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, PATCH');
    return { status: 405, body: { ok: false, error: 'Method not allowed' } };
  }

  const recipientEmail = String(body?.recipientEmail || '').trim().toLowerCase();
  const recipientName = String(body?.recipientName || '').trim().slice(0, 120);
  const subject = String(body?.subject || '').trim().slice(0, 180);
  const message = String(body?.message || '').trim().slice(0, 5000);
  const targetType = ['fanclub', 'newsletter', 'custom'].includes(body?.targetType) ? body.targetType : 'custom';
  const targetId = body?.targetId ? Number(body.targetId) : null;
  const fromAlias = body?.fromAlias === 'fanclub' ? 'fanclub' : 'management';
  const bccManagement = body?.bccManagement !== false;

  if (!EMAIL_RE.test(recipientEmail)) return { status: 400, body: { ok: false, error: 'Valid recipient email is required.' } };
  if (!subject || !message) return { status: 400, body: { ok: false, error: 'Subject and message are required.' } };

  const cfg = resolveEmailConfig(env);
  if (!cfg.isRealResendKey) {
    return { status: 400, body: { ok: false, error: 'RESEND_API_KEY is not configured.' } };
  }

  const fanclubAddr = cfg.fanclubTo[0] || 'fanclub@danielcraigofficial.com';
  const managementAddr = cfg.managementTo[0] || 'management@danielcraigofficial.com';
  const from = fromAlias === 'fanclub'
    ? `Daniel Craig Fan Club <${fanclubAddr}>`
    : cfg.from;
  const replyTo = fromAlias === 'fanclub' ? fanclubAddr : managementAddr;
  const bcc = bccManagement
    ? cfg.managementTo.filter((e) => e.toLowerCase() !== recipientEmail)
    : [];

  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#08090B;color:#F4F3EF;font-family:Helvetica,Arial,sans-serif">
    <div style="max-width:600px;margin:0 auto;padding:36px 28px;background:#111317;border:1px solid rgba(255,255,255,0.12)">
      <p style="color:#B81D24;letter-spacing:0.2em;font-size:11px;font-weight:700;text-transform:uppercase;margin:0 0 12px">● Daniel Craig Official · ${fromAlias === 'fanclub' ? '007 Inner Circle' : 'Management'}</p>
      <div style="font-size:15px;line-height:1.7;color:rgba(244,243,239,0.9);white-space:pre-wrap">${esc(message)}</div>
      <hr style="border:0;border-top:1px solid rgba(255,255,255,0.12);margin:26px 0 16px">
      <p style="font-size:11px;color:rgba(244,243,239,0.5);margin:0;letter-spacing:0.08em">DANIEL CRAIG OFFICIAL · SHAKEN, NEVER STATIC</p>
    </div>
  </body></html>`;

  try {
    const sent = await sendCustomEmail(env, {
      from,
      to: [recipientEmail],
      bcc,
      replyTo,
      subject,
      html,
      text: `${message}\n\n--\nDaniel Craig Official · ${replyTo}`,
    });

    const saved = await recordAdminReply({
      targetType,
      targetId,
      recipientName,
      recipientEmail,
      fromEmail: from,
      subject,
      body: message,
      resendEmailId: sent?.id || '',
      deliveryStatus: 'sent',
    }, env);

    return {
      status: 200,
      body: { ok: true, resendEmailId: sent?.id || null, reply: saved },
    };
  } catch (err) {
    console.error('[admin/reply]', err.message);
    return { status: 502, body: { ok: false, error: `Failed to send reply via Resend: ${err.message}` } };
  }
}

export default async function handler(req, res) {
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  const out = await handleAdminReply(req, res, body, process.env);
  if (!out) return;
  return res.status(out.status).json(out.body);
}
