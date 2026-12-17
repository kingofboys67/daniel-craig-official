// Persistent storage layer for danielcraigofficial.com /admin command console.
// Uses Neon Postgres (DATABASE_URL) in production, with graceful local JSON
// fallback (.data/admin-store.json) for offline dev/testing.
import fs from 'node:fs/promises';
import path from 'node:path';
import { neon } from '@neondatabase/serverless';

const LOCAL_STORE = path.join(process.cwd(), '.data', 'admin-store.json');
let _sql = null;
let _schemaPromise = null;

function getDbUrl(env = process.env) {
  return String(env.DATABASE_URL || env.POSTGRES_URL || '').trim().replace(/^["']+|["']+$/g, '');
}

export function getStorageMode(env = process.env) {
  return getDbUrl(env) ? 'neon' : 'local';
}

function getSql(env = process.env) {
  const url = getDbUrl(env);
  if (!url) return null;
  if (!_sql) _sql = neon(url);
  return _sql;
}

async function ensureSchema(sql) {
  if (!sql) return;
  if (!_schemaPromise) {
    _schemaPromise = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS fanclub_signups (
          id SERIAL PRIMARY KEY,
          agent_id TEXT NOT NULL,
          full_name TEXT NOT NULL,
          email TEXT NOT NULL,
          phone TEXT DEFAULT '',
          country TEXT DEFAULT '',
          favorite_film TEXT DEFAULT '',
          message TEXT DEFAULT '',
          card_theme TEXT DEFAULT 'obsidian',
          source_url TEXT DEFAULT '',
          status TEXT DEFAULT 'new',
          delivery_mode TEXT DEFAULT '',
          resend_email_id TEXT DEFAULT '',
          welcome_email_id TEXT DEFAULT '',
          ip_country TEXT DEFAULT '',
          ip_city TEXT DEFAULT '',
          user_agent TEXT DEFAULT '',
          created_at TIMESTAMPTZ DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS newsletter_subscribers (
          id SERIAL PRIMARY KEY,
          name TEXT DEFAULT '',
          email TEXT UNIQUE NOT NULL,
          source_url TEXT DEFAULT '',
          status TEXT DEFAULT 'active',
          delivery_mode TEXT DEFAULT '',
          resend_email_id TEXT DEFAULT '',
          ip_country TEXT DEFAULT '',
          ip_city TEXT DEFAULT '',
          created_at TIMESTAMPTZ DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS admin_replies (
          id SERIAL PRIMARY KEY,
          target_type TEXT NOT NULL,
          target_id INTEGER,
          recipient_name TEXT DEFAULT '',
          recipient_email TEXT NOT NULL,
          from_email TEXT NOT NULL,
          subject TEXT NOT NULL,
          body TEXT NOT NULL,
          resend_email_id TEXT DEFAULT '',
          delivery_status TEXT DEFAULT 'sent',
          created_at TIMESTAMPTZ DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS traffic_events (
          id SERIAL PRIMARY KEY,
          path TEXT NOT NULL,
          referrer TEXT DEFAULT '',
          referrer_host TEXT DEFAULT 'Direct',
          utm_source TEXT DEFAULT '',
          utm_medium TEXT DEFAULT '',
          utm_campaign TEXT DEFAULT '',
          country TEXT DEFAULT 'Unknown',
          region TEXT DEFAULT '',
          city TEXT DEFAULT '',
          device_type TEXT DEFAULT 'Desktop',
          browser TEXT DEFAULT 'Other',
          session_id TEXT DEFAULT '',
          created_at TIMESTAMPTZ DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS activity_log (
          id SERIAL PRIMARY KEY,
          event_type TEXT NOT NULL,
          title TEXT NOT NULL,
          summary TEXT DEFAULT '',
          actor TEXT DEFAULT 'system',
          meta_json JSONB DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ DEFAULT NOW()
        )
      `;
    })().catch((err) => {
      _schemaPromise = null;
      throw err;
    });
  }
  return _schemaPromise;
}

/* ---------- Local JSON fallback (dev without DATABASE_URL) ---------- */
const EMPTY_STORE = () => ({
  seq: 1,
  fanclub_signups: [],
  newsletter_subscribers: [],
  admin_replies: [],
  traffic_events: [],
  activity_log: [],
});

async function readLocal() {
  try {
    const raw = await fs.readFile(LOCAL_STORE, 'utf8');
    return { ...EMPTY_STORE(), ...JSON.parse(raw) };
  } catch {
    return EMPTY_STORE();
  }
}

async function writeLocal(data) {
  try {
    await fs.mkdir(path.dirname(LOCAL_STORE), { recursive: true });
    await fs.writeFile(LOCAL_STORE, JSON.stringify(data, null, 2));
  } catch {
    // ignore read-only FS
  }
}

/* ---------- Activity helper ---------- */
export async function recordActivity({ eventType, title, summary = '', actor = 'system', meta = {} }, env = process.env) {
  const sql = getSql(env);
  if (sql) {
    await ensureSchema(sql);
    await sql`
      INSERT INTO activity_log (event_type, title, summary, actor, meta_json)
      VALUES (${eventType}, ${title}, ${summary}, ${actor}, ${JSON.stringify(meta)}::jsonb)
    `;
    return;
  }
  const store = await readLocal();
  store.activity_log.unshift({
    id: store.seq++,
    event_type: eventType,
    title,
    summary,
    actor,
    meta_json: meta,
    created_at: new Date().toISOString(),
  });
  store.activity_log = store.activity_log.slice(0, 200);
  await writeLocal(store);
}

/* ---------- Record Fan Club Sign-Up ---------- */
export async function recordFanclubSignup(entry, env = process.env) {
  const sql = getSql(env);
  const meta = {
    agentId: entry.agentId,
    email: entry.email,
    country: entry.country,
    deliveryMode: entry.deliveryMode || '',
    resendEmailId: entry.resendEmailId || '',
  };

  if (sql) {
    await ensureSchema(sql);
    const rows = await sql`
      INSERT INTO fanclub_signups (
        agent_id, full_name, email, phone, country, favorite_film, message,
        card_theme, source_url, status, delivery_mode, resend_email_id,
        welcome_email_id, ip_country, ip_city, user_agent
      ) VALUES (
        ${entry.agentId}, ${entry.fullName}, ${entry.email}, ${entry.phone || ''},
        ${entry.country || ''}, ${entry.favoriteFilm || ''}, ${entry.message || ''},
        ${entry.cardTheme || 'obsidian'}, ${entry.sourceUrl || ''}, 'new',
        ${entry.deliveryMode || ''}, ${entry.resendEmailId || ''},
        ${entry.welcomeEmailId || ''}, ${entry.ipCountry || ''},
        ${entry.ipCity || ''}, ${entry.userAgent || ''}
      )
      RETURNING id, created_at
    `;
    await recordActivity({
      eventType: 'fanclub_signup',
      title: `Fan Club Sign-Up: ${entry.fullName}`,
      summary: `${entry.agentId} · ${entry.email} · ${entry.country || 'Unknown'} · ${entry.favoriteFilm || 'No film selected'}`,
      actor: entry.email,
      meta: { ...meta, id: rows[0]?.id },
    }, env);
    return rows[0];
  }

  const store = await readLocal();
  const row = {
    id: store.seq++,
    agent_id: entry.agentId,
    full_name: entry.fullName,
    email: entry.email,
    phone: entry.phone || '',
    country: entry.country || '',
    favorite_film: entry.favoriteFilm || '',
    message: entry.message || '',
    card_theme: entry.cardTheme || 'obsidian',
    source_url: entry.sourceUrl || '',
    status: 'new',
    delivery_mode: entry.deliveryMode || '',
    resend_email_id: entry.resendEmailId || '',
    welcome_email_id: entry.welcomeEmailId || '',
    ip_country: entry.ipCountry || '',
    ip_city: entry.ipCity || '',
    user_agent: entry.userAgent || '',
    created_at: new Date().toISOString(),
  };
  store.fanclub_signups.unshift(row);
  store.activity_log.unshift({
    id: store.seq++,
    event_type: 'fanclub_signup',
    title: `Fan Club Sign-Up: ${entry.fullName}`,
    summary: `${entry.agentId} · ${entry.email} · ${entry.country || 'Unknown'}`,
    actor: entry.email,
    meta_json: { ...meta, id: row.id },
    created_at: row.created_at,
  });
  await writeLocal(store);
  return row;
}

/* ---------- Record Newsletter Subscriber ---------- */
export async function recordNewsletterSignup(entry, env = process.env) {
  const sql = getSql(env);
  const meta = {
    email: entry.email,
    name: entry.name || '',
    sourceUrl: entry.sourceUrl || '',
    resendEmailId: entry.resendEmailId || '',
  };

  if (sql) {
    await ensureSchema(sql);
    const rows = await sql`
      INSERT INTO newsletter_subscribers (
        name, email, source_url, status, delivery_mode, resend_email_id, ip_country, ip_city
      ) VALUES (
        ${entry.name || ''}, ${entry.email}, ${entry.sourceUrl || ''}, 'active',
        ${entry.deliveryMode || ''}, ${entry.resendEmailId || ''},
        ${entry.ipCountry || ''}, ${entry.ipCity || ''}
      )
      ON CONFLICT (email) DO UPDATE SET
        name = CASE WHEN EXCLUDED.name <> '' THEN EXCLUDED.name ELSE newsletter_subscribers.name END,
        source_url = CASE WHEN EXCLUDED.source_url <> '' THEN EXCLUDED.source_url ELSE newsletter_subscribers.source_url END,
        delivery_mode = EXCLUDED.delivery_mode,
        resend_email_id = CASE WHEN EXCLUDED.resend_email_id <> '' THEN EXCLUDED.resend_email_id ELSE newsletter_subscribers.resend_email_id END,
        status = CASE WHEN newsletter_subscribers.status = 'unsubscribed' THEN 'active' ELSE newsletter_subscribers.status END
      RETURNING id, created_at
    `;
    await recordActivity({
      eventType: 'newsletter_signup',
      title: `Newsletter Sign-Up: ${entry.name || entry.email}`,
      summary: `${entry.email} · From ${entry.sourceUrl || '/'}`,
      actor: entry.email,
      meta: { ...meta, id: rows[0]?.id },
    }, env);
    return rows[0];
  }

  const store = await readLocal();
  const existing = store.newsletter_subscribers.find((x) => x.email === entry.email);
  const nowIso = new Date().toISOString();
  let row;
  if (existing) {
    if (entry.name) existing.name = entry.name;
    if (entry.sourceUrl) existing.source_url = entry.sourceUrl;
    existing.delivery_mode = entry.deliveryMode || existing.delivery_mode;
    if (entry.resendEmailId) existing.resend_email_id = entry.resendEmailId;
    if (existing.status === 'unsubscribed') existing.status = 'active';
    row = existing;
  } else {
    row = {
      id: store.seq++,
      name: entry.name || '',
      email: entry.email,
      source_url: entry.sourceUrl || '',
      status: 'active',
      delivery_mode: entry.deliveryMode || '',
      resend_email_id: entry.resendEmailId || '',
      ip_country: entry.ipCountry || '',
      ip_city: entry.ipCity || '',
      created_at: nowIso,
    };
    store.newsletter_subscribers.unshift(row);
  }
  store.activity_log.unshift({
    id: store.seq++,
    event_type: 'newsletter_signup',
    title: `Newsletter Sign-Up: ${entry.name || entry.email}`,
    summary: `${entry.email} · From ${entry.sourceUrl || '/'}`,
    actor: entry.email,
    meta_json: { ...meta, id: row.id },
    created_at: nowIso,
  });
  await writeLocal(store);
  return row;
}

/* ---------- Record Traffic Event ---------- */
export async function recordTrafficEvent(ev, env = process.env) {
  const sql = getSql(env);
  if (sql) {
    await ensureSchema(sql);
    await sql`
      INSERT INTO traffic_events (
        path, referrer, referrer_host, utm_source, utm_medium, utm_campaign,
        country, region, city, device_type, browser, session_id
      ) VALUES (
        ${ev.path}, ${ev.referrer || ''}, ${ev.referrerHost || 'Direct'},
        ${ev.utmSource || ''}, ${ev.utmMedium || ''}, ${ev.utmCampaign || ''},
        ${ev.country || 'Unknown'}, ${ev.region || ''}, ${ev.city || ''},
        ${ev.deviceType || 'Desktop'}, ${ev.browser || 'Other'}, ${ev.sessionId || ''}
      )
    `;
    return;
  }
  const store = await readLocal();
  store.traffic_events.unshift({
    id: store.seq++,
    path: ev.path,
    referrer: ev.referrer || '',
    referrer_host: ev.referrerHost || 'Direct',
    utm_source: ev.utmSource || '',
    utm_medium: ev.utmMedium || '',
    utm_campaign: ev.utmCampaign || '',
    country: ev.country || 'Unknown',
    region: ev.region || '',
    city: ev.city || '',
    device_type: ev.deviceType || 'Desktop',
    browser: ev.browser || 'Other',
    session_id: ev.sessionId || '',
    created_at: new Date().toISOString(),
  });
  store.traffic_events = store.traffic_events.slice(0, 2000);
  await writeLocal(store);
}

/* ---------- Record Admin Reply & Update Status ---------- */
export async function recordAdminReply(reply, env = process.env) {
  const sql = getSql(env);
  if (sql) {
    await ensureSchema(sql);
    const rows = await sql`
      INSERT INTO admin_replies (
        target_type, target_id, recipient_name, recipient_email,
        from_email, subject, body, resend_email_id, delivery_status
      ) VALUES (
        ${reply.targetType || 'custom'}, ${reply.targetId || null},
        ${reply.recipientName || ''}, ${reply.recipientEmail},
        ${reply.fromEmail}, ${reply.subject}, ${reply.body},
        ${reply.resendEmailId || ''}, ${reply.deliveryStatus || 'sent'}
      )
      RETURNING *
    `;
    if (reply.targetType === 'fanclub' && reply.targetId) {
      await sql`UPDATE fanclub_signups SET status = 'replied' WHERE id = ${Number(reply.targetId)}`;
    } else if (reply.targetType === 'newsletter' && reply.targetId) {
      await sql`UPDATE newsletter_subscribers SET status = 'replied' WHERE id = ${Number(reply.targetId)}`;
    }
    await recordActivity({
      eventType: 'admin_reply',
      title: `Reply Sent: ${reply.recipientName || reply.recipientEmail}`,
      summary: `${reply.subject} · From ${reply.fromEmail}`,
      actor: reply.fromEmail,
      meta: { targetType: reply.targetType, targetId: reply.targetId, resendEmailId: reply.resendEmailId || '' },
    }, env);
    return rows[0];
  }

  const store = await readLocal();
  const row = {
    id: store.seq++,
    target_type: reply.targetType || 'custom',
    target_id: reply.targetId || null,
    recipient_name: reply.recipientName || '',
    recipient_email: reply.recipientEmail,
    from_email: reply.fromEmail,
    subject: reply.subject,
    body: reply.body,
    resend_email_id: reply.resendEmailId || '',
    delivery_status: reply.deliveryStatus || 'sent',
    created_at: new Date().toISOString(),
  };
  store.admin_replies.unshift(row);
  if (reply.targetType === 'fanclub' && reply.targetId) {
    const f = store.fanclub_signups.find((x) => x.id === Number(reply.targetId));
    if (f) f.status = 'replied';
  } else if (reply.targetType === 'newsletter' && reply.targetId) {
    const n = store.newsletter_subscribers.find((x) => x.id === Number(reply.targetId));
    if (n) n.status = 'replied';
  }
  store.activity_log.unshift({
    id: store.seq++,
    event_type: 'admin_reply',
    title: `Reply Sent: ${reply.recipientName || reply.recipientEmail}`,
    summary: `${reply.subject} · From ${reply.fromEmail}`,
    actor: reply.fromEmail,
    meta_json: { targetType: reply.targetType, targetId: reply.targetId, resendEmailId: reply.resendEmailId || '' },
    created_at: row.created_at,
  });
  await writeLocal(store);
  return row;
}

export async function updateRecordStatus(targetType, id, status, env = process.env) {
  const numId = Number(id);
  const sql = getSql(env);
  if (sql) {
    await ensureSchema(sql);
    if (targetType === 'fanclub') {
      await sql`UPDATE fanclub_signups SET status = ${status} WHERE id = ${numId}`;
    } else if (targetType === 'newsletter') {
      await sql`UPDATE newsletter_subscribers SET status = ${status} WHERE id = ${numId}`;
    }
    await recordActivity({
      eventType: 'status_update',
      title: `Updated ${targetType} #${numId} → ${status}`,
      summary: `Record status changed to ${status}`,
      actor: 'admin',
      meta: { targetType, id: numId, status },
    }, env);
    return { ok: true };
  }
  const store = await readLocal();
  const list = targetType === 'fanclub' ? store.fanclub_signups : store.newsletter_subscribers;
  const item = list.find((x) => x.id === numId);
  if (item) item.status = status;
  await writeLocal(store);
  return { ok: true };
}

/* ---------- Admin Overview Aggregation ---------- */
function rangeCutoff(range) {
  const now = Date.now();
  if (range === '24h') return new Date(now - 24 * 3600 * 1000).toISOString();
  if (range === '7d') return new Date(now - 7 * 86400 * 1000).toISOString();
  if (range === '30d') return new Date(now - 30 * 86400 * 1000).toISOString();
  return '1970-01-01T00:00:00.000Z';
}

function groupTop(items, keyFn, limit = 10) {
  const counts = new Map();
  for (const item of items) {
    const k = keyFn(item) || 'Unknown';
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

export async function getAdminOverview({ range = '30d' } = {}, env = process.env) {
  const cutoff = rangeCutoff(range);
  const sql = getSql(env);

  if (sql) {
    await ensureSchema(sql);
    const [
      fanclub,
      newsletter,
      replies,
      activity,
      trafficTotals,
      dailySeries,
      topCountries,
      topCities,
      topReferrers,
      topPages,
      devices,
      recentVisits,
    ] = await Promise.all([
      sql`
        SELECT f.*, COALESCE(r.reply_count, 0)::int AS reply_count
        FROM fanclub_signups f
        LEFT JOIN (
          SELECT target_id, COUNT(*) AS reply_count
          FROM admin_replies
          WHERE target_type = 'fanclub'
          GROUP BY target_id
        ) r ON r.target_id = f.id
        ORDER BY f.created_at DESC
        LIMIT 250
      `,
      sql`
        SELECT n.*, COALESCE(r.reply_count, 0)::int AS reply_count
        FROM newsletter_subscribers n
        LEFT JOIN (
          SELECT target_id, COUNT(*) AS reply_count
          FROM admin_replies
          WHERE target_type = 'newsletter'
          GROUP BY target_id
        ) r ON r.target_id = n.id
        ORDER BY n.created_at DESC
        LIMIT 250
      `,
      sql`SELECT * FROM admin_replies ORDER BY created_at DESC LIMIT 250`,
      sql`SELECT * FROM activity_log ORDER BY created_at DESC LIMIT 120`,
      sql`
        SELECT COUNT(*)::int AS total_views, COUNT(DISTINCT NULLIF(session_id, ''))::int AS unique_sessions
        FROM traffic_events
        WHERE created_at >= ${cutoff}::timestamptz
      `,
      sql`
        SELECT to_char(date_trunc('day', created_at AT TIME ZONE 'UTC'), 'YYYY-MM-DD') AS day,
               COUNT(*)::int AS views,
               COUNT(DISTINCT NULLIF(session_id, ''))::int AS sessions
        FROM traffic_events
        WHERE created_at >= ${cutoff}::timestamptz
        GROUP BY 1
        ORDER BY 1 ASC
      `,
      sql`
        SELECT COALESCE(NULLIF(country, ''), 'Unknown') AS label, COUNT(*)::int AS count
        FROM traffic_events
        WHERE created_at >= ${cutoff}::timestamptz
        GROUP BY 1 ORDER BY 2 DESC LIMIT 12
      `,
      sql`
        SELECT CASE WHEN COALESCE(city, '') <> '' AND COALESCE(country, '') <> '' THEN city || ', ' || country
                    WHEN COALESCE(city, '') <> '' THEN city
                    ELSE COALESCE(NULLIF(country, ''), 'Unknown') END AS label,
               COUNT(*)::int AS count
        FROM traffic_events
        WHERE created_at >= ${cutoff}::timestamptz
        GROUP BY 1 ORDER BY 2 DESC LIMIT 12
      `,
      sql`
        SELECT CASE WHEN COALESCE(utm_source, '') <> '' THEN referrer_host || ' (utm:' || utm_source || ')'
                    ELSE COALESCE(NULLIF(referrer_host, ''), 'Direct') END AS label,
               COUNT(*)::int AS count
        FROM traffic_events
        WHERE created_at >= ${cutoff}::timestamptz
        GROUP BY 1 ORDER BY 2 DESC LIMIT 12
      `,
      sql`
        SELECT path AS label, COUNT(*)::int AS count
        FROM traffic_events
        WHERE created_at >= ${cutoff}::timestamptz
        GROUP BY 1 ORDER BY 2 DESC LIMIT 12
      `,
      sql`
        SELECT COALESCE(NULLIF(device_type, ''), 'Desktop') AS label, COUNT(*)::int AS count
        FROM traffic_events
        WHERE created_at >= ${cutoff}::timestamptz
        GROUP BY 1 ORDER BY 2 DESC
      `,
      sql`
        SELECT id, path, referrer_host, utm_source, country, city, device_type, browser, created_at
        FROM traffic_events
        WHERE created_at >= ${cutoff}::timestamptz
        ORDER BY created_at DESC
        LIMIT 40
      `,
    ]);

    return {
      storage: 'neon',
      range,
      kpis: {
        fanclubCount: fanclub.length,
        fanclubNewCount: fanclub.filter((x) => x.status === 'new').length,
        newsletterCount: newsletter.length,
        repliesCount: replies.length,
        totalViews: trafficTotals[0]?.total_views || 0,
        uniqueSessions: trafficTotals[0]?.unique_sessions || 0,
      },
      fanclub,
      newsletter,
      replies,
      activity,
      traffic: {
        totalViews: trafficTotals[0]?.total_views || 0,
        uniqueSessions: trafficTotals[0]?.unique_sessions || 0,
        dailySeries,
        topCountries,
        topCities,
        topReferrers,
        topPages,
        devices,
        recentVisits,
      },
    };
  }

  // Local fallback aggregation
  const store = await readLocal();
  const events = store.traffic_events.filter((e) => e.created_at >= cutoff);
  const sessions = new Set(events.map((e) => e.session_id).filter(Boolean));
  const dailyMap = new Map();
  for (const ev of events) {
    const day = String(ev.created_at || '').slice(0, 10);
    if (!dailyMap.has(day)) dailyMap.set(day, { day, views: 0, s: new Set() });
    const row = dailyMap.get(day);
    row.views++;
    if (ev.session_id) row.s.add(ev.session_id);
  }
  const dailySeries = [...dailyMap.values()]
    .map((d) => ({ day: d.day, views: d.views, sessions: d.s.size }))
    .sort((a, b) => a.day.localeCompare(b.day));

  const replyCountFor = (type, id) => store.admin_replies.filter((r) => r.target_type === type && r.target_id === id).length;

  return {
    storage: 'local',
    range,
    kpis: {
      fanclubCount: store.fanclub_signups.length,
      fanclubNewCount: store.fanclub_signups.filter((x) => x.status === 'new').length,
      newsletterCount: store.newsletter_subscribers.length,
      repliesCount: store.admin_replies.length,
      totalViews: events.length,
      uniqueSessions: sessions.size,
    },
    fanclub: store.fanclub_signups.map((f) => ({ ...f, reply_count: replyCountFor('fanclub', f.id) })),
    newsletter: store.newsletter_subscribers.map((n) => ({ ...n, reply_count: replyCountFor('newsletter', n.id) })),
    replies: store.admin_replies,
    activity: store.activity_log,
    traffic: {
      totalViews: events.length,
      uniqueSessions: sessions.size,
      dailySeries,
      topCountries: groupTop(events, (e) => e.country || 'Unknown'),
      topCities: groupTop(events, (e) => (e.city && e.country ? `${e.city}, ${e.country}` : e.city || e.country || 'Unknown')),
      topReferrers: groupTop(events, (e) => (e.utm_source ? `${e.referrer_host} (utm:${e.utm_source})` : e.referrer_host || 'Direct')),
      topPages: groupTop(events, (e) => e.path),
      devices: groupTop(events, (e) => e.device_type || 'Desktop'),
      recentVisits: events.slice(0, 40),
    },
  };
}
