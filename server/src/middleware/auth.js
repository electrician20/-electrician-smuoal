const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const config = require('../config');
const { query } = require('../db');
const { HttpError, forbidden, notFound } = require('../lib/http');

async function loadUser(id) {
  const { rows } = await query(
    `SELECT u.id, u.full_name, u.email, u.phone, u.is_active, u.must_change_password, u.totp_enabled, u.mfa_method,
            u.token_version, u.last_login_at, r.name AS role, r.label AS role_label
       FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = $1`,
    [id]
  );
  return rows[0];
}

/** מה שמותר להחזיר לממשק (בלי token_version) */
function publicUser(u) {
  if (!u) return u;
  const { token_version: _tv, ...rest } = u;
  return { ...rest, mfa_required: config.requireAdminMfa && u.role === 'admin' && !u.totp_enabled };
}

/* ---------- עוגיית סשן (security S7, S10) ---------- */
function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function cookieOptions(maxAgeMs) {
  return {
    httpOnly: true,
    secure: config.cookie.secure,
    sameSite: 'strict',
    path: '/',
    ...(maxAgeMs ? { maxAge: maxAgeMs } : {}),
  };
}

/** מנפיק סשן חדש לעוגייה. tv = token_version, כך שהעלאתו במסד מבטלת את כל הסשנים */
function issueSession(res, user, remember) {
  const maxAge = remember ? config.rememberDays * 86400_000 : config.sessionHours * 3600_000;
  const token = jwt.sign({ sub: user.id, tv: user.token_version, typ: 'session' }, config.jwtSecret, {
    expiresIn: Math.floor(maxAge / 1000),
    jwtid: crypto.randomUUID(),
  });
  res.cookie(config.cookie.name, token, cookieOptions(maxAge));
}

function clearSession(res) {
  res.clearCookie(config.cookie.name, cookieOptions());
}

/* ---------- אימות ---------- */
// נתיבים שזמינים גם כשהמשתמש חייב להחליף סיסמה או להגדיר אימות דו-שלבי
const SETUP_PATHS = /^\/api\/auth\/(me|logout|change-password|mfa\/(setup|enable))$/;

async function requireAuth(req, _res, next) {
  const token = parseCookies(req.headers.cookie)[config.cookie.name];
  if (!token) return next(new HttpError(401, 'UNAUTHENTICATED', 'נדרשת התחברות'));
  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    return next(new HttpError(401, 'INVALID_TOKEN', 'החיבור פג תוקף, יש להתחבר מחדש'));
  }
  if (payload.typ !== 'session' || !payload.jti) return next(new HttpError(401, 'INVALID_TOKEN', 'נדרשת התחברות'));
  const revoked = await query('SELECT 1 FROM revoked_sessions WHERE jti=$1', [payload.jti]);
  if (revoked.rowCount) return next(new HttpError(401, 'INVALID_TOKEN', 'החיבור הסתיים, יש להתחבר מחדש'));
  const user = await loadUser(payload.sub);
  if (!user || !user.is_active || user.token_version !== payload.tv) {
    return next(new HttpError(401, 'INVALID_TOKEN', 'החיבור הסתיים, יש להתחבר מחדש'));
  }
  req.user = user;
  req.session = { jti: payload.jti, exp: payload.exp };
  const path = req.originalUrl.split('?')[0];
  if (!SETUP_PATHS.test(path)) {
    if (user.must_change_password) return next(new HttpError(403, 'PASSWORD_CHANGE_REQUIRED', 'יש להחליף את הסיסמה הראשונית לפני המשך העבודה'));
    if (publicUser(user).mfa_required) return next(new HttpError(403, 'MFA_SETUP_REQUIRED', 'יש להפעיל אימות דו-שלבי לפני המשך העבודה'));
  }
  next();
}

/** מפתח API של n8n (כותרת X-API-Key), לנקודות קצה לקריאה בלבד. השוואה בזמן קבוע */
function requireAuthOrApiKey(req, res, next) {
  const key = String(req.headers['x-api-key'] || '');
  const expected = config.n8nApiKey;
  if (expected && key.length === expected.length && crypto.timingSafeEqual(Buffer.from(key), Buffer.from(expected))) {
    req.user = { id: null, role: 'admin', full_name: 'n8n', isApiKey: true };
    return next();
  }
  return requireAuth(req, res, next);
}

/* ---------- CSRF (security S8) ---------- */
// בקשה שמשנה מצב חייבת כותרת מותאמת (דפדפן לא שולח אותה מאתר אחר בלי preflight) ו-Origin מורשה
function csrfProtect(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.headers['x-requested-with'] !== 'XMLHttpRequest') {
    return next(new HttpError(403, 'CSRF', 'הבקשה נחסמה (הגנת CSRF)'));
  }
  const origin = req.headers.origin;
  if (origin && !config.allowedOrigins.includes(origin)) {
    return next(new HttpError(403, 'CSRF', 'הבקשה נחסמה (מקור לא מורשה)'));
  }
  const site = req.headers['sec-fetch-site'];
  if (site && !['same-origin', 'none'].includes(site)) {
    return next(new HttpError(403, 'CSRF', 'הבקשה נחסמה (מקור לא מורשה)'));
  }
  next();
}

/* ---------- הרשאות (security S11-S13) ---------- */
function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) return next(forbidden());
    next();
  };
}

/** בודק שהמשתמש משויך לפרויקט (מנהל רואה הכול). פרמטר: :projectId או :id */
async function canAccessProject(req, _res, next) {
  const projectId = Number(req.params.projectId ?? req.params.id);
  if (!Number.isInteger(projectId)) return next(notFound('פרויקט לא נמצא'));
  const exists = await query('SELECT id FROM projects WHERE id=$1', [projectId]);
  if (!exists.rowCount) return next(notFound('פרויקט לא נמצא'));
  if (req.user.role !== 'admin') {
    const a = await query('SELECT 1 FROM project_assignments WHERE project_id=$1 AND user_id=$2', [projectId, req.user.id]);
    if (!a.rowCount) return next(forbidden('אינך משויך לפרויקט זה'));
  }
  req.projectId = projectId;
  next();
}

/** תנאי SQL לסינון פרויקטים לפי הרשאה. alias = כינוי טבלת projects */
function projectScope(user, alias, paramIndex) {
  if (user.role === 'admin') return { sql: 'TRUE', params: [] };
  return {
    sql: `EXISTS (SELECT 1 FROM project_assignments pa WHERE pa.project_id=${alias}.id AND pa.user_id=$${paramIndex})`,
    params: [user.id],
  };
}

module.exports = {
  requireAuth, requireAuthOrApiKey, requireRole, canAccessProject, projectScope, loadUser, publicUser,
  issueSession, clearSession, csrfProtect, parseCookies,
};
