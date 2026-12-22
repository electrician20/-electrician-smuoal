// הגבלת קצב (security S3).
//  memory (הרצה מקומית, שרת יחיד): מונה בזיכרון.
//  db (בענן, RATE_LIMIT_STORE=db): מונה משותף בטבלת rate_limit_hits, כי יש כמה עותקי שרת במקביל.
const config = require('../config');
const { HttpError } = require('./http');

let seq = 0;

/** windowMs: חלון זמן. max: מספר בקשות מרבי בחלון לכל מפתח */
function rateLimit({ windowMs, max, key = (req) => req.ip, message = 'יותר מדי ניסיונות. נסו שוב בעוד כמה דקות.' }) {
  const name = `rl${++seq}`; // כל מגביל עם מונה נפרד
  const hits = new Map();
  if (config.rateLimitStore !== 'db') {
    setInterval(() => {
      const now = Date.now();
      for (const [k, v] of hits) if (v.reset <= now) hits.delete(k);
    }, windowMs).unref();
  }

  async function hitDb(k) {
    const { query } = require('../db');
    const { rows } = await query(
      `INSERT INTO rate_limit_hits(key, count, reset_at) VALUES ($1, 1, now() + ($2 || ' milliseconds')::interval)
       ON CONFLICT (key) DO UPDATE SET
         count    = CASE WHEN rate_limit_hits.reset_at < now() THEN 1 ELSE rate_limit_hits.count + 1 END,
         reset_at = CASE WHEN rate_limit_hits.reset_at < now() THEN EXCLUDED.reset_at ELSE rate_limit_hits.reset_at END
       RETURNING count, EXTRACT(EPOCH FROM (reset_at - now())) AS secs`,
      [k.slice(0, 200), String(windowMs)]
    );
    return { count: rows[0].count, retry: Math.max(1, Math.ceil(Number(rows[0].secs))) };
  }

  function hitMemory(k) {
    const now = Date.now();
    let entry = hits.get(k);
    if (!entry || entry.reset <= now) {
      entry = { count: 0, reset: now + windowMs };
      hits.set(k, entry);
    }
    entry.count += 1;
    return { count: entry.count, retry: Math.ceil((entry.reset - now) / 1000) };
  }

  return async (req, res, next) => {
    try {
      const k = `${name}:${key(req)}`;
      const r = config.rateLimitStore === 'db' ? await hitDb(k) : hitMemory(k);
      if (r.count > max) {
        res.setHeader('Retry-After', r.retry);
        return next(new HttpError(429, 'RATE_LIMITED', message));
      }
      next();
    } catch (e) {
      next(e);
    }
  };
}

module.exports = { rateLimit };
