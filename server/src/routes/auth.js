const express = require('express');
const jwt = require('jsonwebtoken');
const QRCode = require('qrcode');
const config = require('../config');
const { query } = require('../db');
const { requireAuth, loadUser, publicUser, issueSession, clearSession } = require('../middleware/auth');
const { HttpError, badRequest, requireFields } = require('../lib/http');
const { validatePassword, hashPassword, verifyPassword, DUMMY_HASH } = require('../lib/password');
const { generateSecret, verifyTotp, otpauthUri } = require('../lib/totp');
const { encrypt, decrypt } = require('../lib/crypto');
const { audit } = require('../lib/audit');
const { rateLimit } = require('../lib/rateLimit');

const router = express.Router();

const MAX_FAILED = 5;
const LOCK_MINUTES = 15;
const INVALID = () => new HttpError(401, 'INVALID_CREDENTIALS', 'אימייל או סיסמה שגויים');

// הגבלת קצב לפי IP (S3). הנעילה לפי חשבון נמצאת בתוך הלוגיקה
const loginLimiter = rateLimit({ windowMs: 15 * 60_000, max: 20 });
const mfaLimiter = rateLimit({ windowMs: 15 * 60_000, max: 10 });

async function registerFailure(req, userRow, email) {
  if (userRow) {
    await query(
      `UPDATE users SET failed_logins = failed_logins + 1,
              locked_until = CASE WHEN failed_logins + 1 >= $2 THEN now() + ($3 || ' minutes')::interval ELSE locked_until END
        WHERE id=$1`,
      [userRow.id, MAX_FAILED, String(LOCK_MINUTES)]
    );
  }
  await audit(req, 'auth.login_failed', 'user', userRow?.id ?? null, { email }, userRow ? { id: userRow.id, full_name: email } : null);
}

async function completeLogin(req, res, userId, remember) {
  await query('UPDATE users SET failed_logins=0, locked_until=NULL, last_login_at=now() WHERE id=$1', [userId]);
  const user = await loadUser(userId);
  issueSession(res, user, remember);
  await audit(req, 'auth.login', 'user', userId, { remember: !!remember }, user);
  res.json({ user: publicUser(user) });
}

// POST /api/auth/login: מגדיר עוגיית סשן HttpOnly. עם אימות דו-שלבי מחזיר mfa_ticket
router.post('/login', loginLimiter, async (req, res) => {
  requireFields(req.body, ['email', 'password']);
  const email = String(req.body.email).trim().toLowerCase().slice(0, 254);
  const { rows } = await query(
    'SELECT id, password_hash, is_active, locked_until, totp_enabled FROM users WHERE email=$1',
    [email]
  );
  const row = rows[0];
  // השוואה גם כשהמשתמש לא קיים, כדי שזמן התגובה לא יחשוף זאת (S4)
  const ok = await verifyPassword(req.body.password, row?.password_hash || DUMMY_HASH);
  if (row?.locked_until && new Date(row.locked_until) > new Date()) {
    await audit(req, 'auth.login_locked', 'user', row.id, { email }, { id: row.id, full_name: email });
    throw new HttpError(429, 'ACCOUNT_LOCKED', `החשבון ננעל זמנית בגלל ניסיונות כושלים. נסו שוב בעוד ${LOCK_MINUTES} דקות.`);
  }
  if (!row || !ok || !row.is_active) {
    await registerFailure(req, row, email);
    throw INVALID();
  }
  if (row.totp_enabled) {
    const ticket = jwt.sign({ sub: row.id, typ: 'mfa', remember: !!req.body.remember }, config.jwtSecret, { expiresIn: '5m' });
    return res.json({ mfa_required: true, mfa_ticket: ticket });
  }
  await completeLogin(req, res, row.id, req.body.remember);
});

function readTicket(ticket) {
  let payload;
  try {
    payload = jwt.verify(String(ticket), config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw new HttpError(401, 'MFA_EXPIRED', 'פג תוקף שלב האימות. התחברו מחדש.');
  }
  if (payload.typ !== 'mfa') throw INVALID();
  return payload;
}

async function checkMfaCode(u, code) {
  return !!u.totp_secret && verifyTotp(decrypt(u.totp_secret), code);
}

// שלב שני: קוד מאפליקציית האימות
router.post('/mfa/verify', mfaLimiter, async (req, res) => {
  requireFields(req.body, ['mfa_ticket', 'code']);
  const payload = readTicket(req.body.mfa_ticket);
  const { rows } = await query('SELECT id, totp_secret, totp_enabled, is_active, locked_until, email FROM users WHERE id=$1', [payload.sub]);
  const u = rows[0];
  if (!u || !u.is_active || !u.totp_enabled) throw INVALID();
  if (u.locked_until && new Date(u.locked_until) > new Date()) throw new HttpError(429, 'ACCOUNT_LOCKED', 'החשבון ננעל זמנית. נסו שוב מאוחר יותר.');
  if (!(await checkMfaCode(u, req.body.code))) {
    await registerFailure(req, u, u.email);
    throw new HttpError(401, 'MFA_INVALID', 'הקוד שגוי');
  }
  await completeLogin(req, res, u.id, payload.remember);
});

router.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

// יציאה: ביטול הסשן הנוכחי בצד השרת (S9) ומחיקת העוגייה. סשנים במכשירים אחרים נשארים פעילים
router.post('/logout', requireAuth, async (req, res) => {
  await query('INSERT INTO revoked_sessions(jti,user_id,expires_at) VALUES ($1,$2,to_timestamp($3)) ON CONFLICT DO NOTHING', [
    req.session.jti, req.user.id, req.session.exp,
  ]);
  await audit(req, 'auth.logout', 'user', req.user.id);
  clearSession(res);
  res.status(204).end();
});

router.post('/change-password', requireAuth, rateLimit({ windowMs: 15 * 60_000, max: 10 }), async (req, res) => {
  requireFields(req.body, ['current_password', 'new_password']);
  const { rows } = await query('SELECT password_hash FROM users WHERE id=$1', [req.user.id]);
  if (!(await verifyPassword(req.body.current_password, rows[0].password_hash))) {
    await audit(req, 'auth.password_change_failed', 'user', req.user.id);
    throw badRequest('הסיסמה הנוכחית שגויה', 'WRONG_PASSWORD');
  }
  validatePassword(req.body.new_password, { email: req.user.email, name: req.user.full_name });
  if (await verifyPassword(req.body.new_password, rows[0].password_hash)) throw badRequest('הסיסמה החדשה זהה לנוכחית', 'WEAK_PASSWORD');
  const hash = await hashPassword(req.body.new_password);
  // העלאת token_version מנתקת סשנים אחרים. לסשן הנוכחי מונפקת עוגייה חדשה
  await query(
    `UPDATE users SET password_hash=$1, must_change_password=FALSE, password_changed_at=now(), token_version=token_version+1
      WHERE id=$2`,
    [hash, req.user.id]
  );
  await audit(req, 'auth.password_changed', 'user', req.user.id);
  const user = await loadUser(req.user.id);
  issueSession(res, user, false);
  res.json({ user: publicUser(user) });
});

router.put('/profile', requireAuth, async (req, res) => {
  requireFields(req.body, ['full_name']);
  const name = String(req.body.full_name).trim().slice(0, 120);
  const phone = req.body.phone ? String(req.body.phone).trim().slice(0, 30) : null;
  await query('UPDATE users SET full_name=$1, phone=$2 WHERE id=$3', [name, phone, req.user.id]);
  await audit(req, 'user.profile_updated', 'user', req.user.id);
  res.json({ user: publicUser(await loadUser(req.user.id)) });
});

/* ---------- הגדרת אימות דו-שלבי ---------- */
// שלב 1: יצירת סוד (נשמר מוצפן, עדיין לא פעיל) והחזרת QR
router.post('/mfa/setup', requireAuth, async (req, res) => {
  if (req.user.totp_enabled) throw badRequest('אימות דו-שלבי כבר פעיל');
  const secret = generateSecret();
  await query('UPDATE users SET totp_secret=$1 WHERE id=$2', [encrypt(secret), req.user.id]);
  const uri = otpauthUri(secret, req.user.email);
  const qr = await QRCode.toDataURL(uri, { margin: 1, width: 220 });
  res.json({ secret, qr });
});

// שלב 2: אימות קוד ראשון והפעלה
router.post('/mfa/enable', requireAuth, mfaLimiter, async (req, res) => {
  requireFields(req.body, ['code']);
  if (req.user.totp_enabled) throw badRequest('אימות דו-שלבי כבר פעיל');
  const { rows } = await query('SELECT totp_secret FROM users WHERE id=$1', [req.user.id]);
  if (!rows[0]?.totp_secret) throw badRequest('יש להתחיל את ההגדרה מחדש');
  if (!verifyTotp(decrypt(rows[0].totp_secret), req.body.code)) throw badRequest('הקוד שגוי. ודאו שהשעה במחשב או בטלפון מדויקת', 'MFA_INVALID');
  await query('UPDATE users SET totp_enabled=TRUE, mfa_method=$2, token_version=token_version+1 WHERE id=$1', [req.user.id, 'totp']);
  await audit(req, 'auth.mfa_enabled', 'user', req.user.id);
  const user = await loadUser(req.user.id);
  issueSession(res, user, false);
  res.json({ user: publicUser(user) });
});

router.post('/mfa/disable', requireAuth, mfaLimiter, async (req, res) => {
  requireFields(req.body, ['password', 'code']);
  if (config.requireAdminMfa && req.user.role === 'admin') throw badRequest('אימות דו-שלבי הוא חובה למנהלים');
  const { rows } = await query('SELECT id, password_hash, totp_secret FROM users WHERE id=$1', [req.user.id]);
  const passOk = await verifyPassword(req.body.password, rows[0].password_hash);
  if (!passOk || !(await checkMfaCode(rows[0], req.body.code))) {
    throw badRequest('הסיסמה או הקוד שגויים');
  }
  await query('UPDATE users SET totp_enabled=FALSE, totp_secret=NULL, mfa_method=$2, email_otp_hash=NULL WHERE id=$1', [req.user.id, 'totp']);
  await audit(req, 'auth.mfa_disabled', 'user', req.user.id);
  res.json({ user: publicUser(await loadUser(req.user.id)) });
});

// יציאה מכל המכשירים: מבטל את כל הסשנים של המשתמש
router.post('/logout-all', requireAuth, async (req, res) => {
  await query('UPDATE users SET token_version = token_version + 1 WHERE id=$1', [req.user.id]);
  await audit(req, 'auth.logout_all', 'user', req.user.id);
  clearSession(res);
  res.status(204).end();
});

module.exports = router;
