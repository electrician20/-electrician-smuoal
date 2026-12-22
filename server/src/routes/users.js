const express = require('express');
const { query } = require('../db');
const { requireRole } = require('../middleware/auth');
const { badRequest, conflict, notFound, requireFields, toInt, pick, buildUpdate } = require('../lib/http');
const { validatePassword, hashPassword } = require('../lib/password');
const { audit } = require('../lib/audit');

const router = express.Router();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const USER_SELECT = `SELECT u.id, u.full_name, u.email, u.phone, u.is_active, u.must_change_password, u.totp_enabled,
                            u.last_login_at, u.created_at, r.name AS role, r.label AS role_label
                       FROM users u JOIN roles r ON r.id=u.role_id`;

// רשימת משתמשים (לשיוך לפרויקט / פקודות עבודה): מנהל ומשרד
router.get('/', requireRole('admin', 'office'), async (req, res) => {
  const onlyActive = req.query.active === '1';
  const { rows } = await query(`${USER_SELECT} ${onlyActive ? 'WHERE u.is_active' : ''} ORDER BY u.is_active DESC, u.full_name`);
  res.json(rows);
});

router.get('/roles', requireRole('admin', 'office'), async (_req, res) => {
  const { rows } = await query('SELECT id, name, label FROM roles ORDER BY id');
  res.json(rows);
});

router.post('/', requireRole('admin'), async (req, res) => {
  requireFields(req.body, ['full_name', 'email', 'password', 'role']);
  const email = String(req.body.email).trim().toLowerCase();
  if (!EMAIL_RE.test(email)) throw badRequest('כתובת אימייל לא תקינה');
  validatePassword(req.body.password, { email, name: req.body.full_name });
  const dup = await query('SELECT 1 FROM users WHERE email=$1', [email]);
  if (dup.rowCount) throw conflict('EMAIL_EXISTS', 'כתובת האימייל כבר קיימת במערכת');
  const role = await query('SELECT id FROM roles WHERE name=$1', [req.body.role]);
  if (!role.rowCount) throw badRequest('תפקיד לא חוקי');
  const hash = await hashPassword(req.body.password);
  const { rows } = await query(
    `INSERT INTO users(full_name,email,phone,password_hash,role_id,must_change_password)
     VALUES ($1,$2,$3,$4,$5,TRUE) RETURNING id`,
    [String(req.body.full_name).trim().slice(0, 120), email, req.body.phone ? String(req.body.phone).slice(0, 30) : null, hash, role.rows[0].id]
  );
  await audit(req, 'user.created', 'user', rows[0].id, { email, role: req.body.role });
  const created = await query(`${USER_SELECT} WHERE u.id=$1`, [rows[0].id]);
  res.status(201).json(created.rows[0]);
});

router.put('/:userId', requireRole('admin'), async (req, res) => {
  const id = toInt(req.params.userId);
  const fields = pick(req.body, ['full_name', 'phone', 'is_active']);
  if (req.body.email !== undefined) {
    const email = String(req.body.email).trim().toLowerCase();
    if (!EMAIL_RE.test(email)) throw badRequest('כתובת אימייל לא תקינה');
    const dup = await query('SELECT 1 FROM users WHERE email=$1 AND id<>$2', [email, id]);
    if (dup.rowCount) throw conflict('EMAIL_EXISTS', 'כתובת האימייל כבר קיימת במערכת');
    fields.email = email;
  }
  if (req.body.role) {
    const role = await query('SELECT id FROM roles WHERE name=$1', [req.body.role]);
    if (!role.rowCount) throw badRequest('תפקיד לא חוקי');
    fields.role_id = role.rows[0].id;
  }
  if (id === req.user.id && (fields.is_active === false || (fields.role_id && req.body.role !== 'admin'))) {
    throw badRequest('לא ניתן להשבית או להוריד הרשאות למשתמש המחובר');
  }
  if (req.body.password) {
    validatePassword(req.body.password, { email: fields.email || '', name: fields.full_name || '' });
    fields.password_hash = await hashPassword(req.body.password);
    fields.must_change_password = true;
  }
  // השבתה, איפוס סיסמה או שינוי תפקיד מנתקים מיד את כל הסשנים של המשתמש (S9)
  const revoke = fields.is_active === false || !!fields.password_hash || !!fields.role_id;
  if (fields.is_active === true) {
    fields.failed_logins = 0;
    fields.locked_until = null;
  }
  const upd = buildUpdate('users', fields, 'id=$1', [id]);
  if (upd) {
    const r = await query(upd.text, upd.params);
    if (!r.rowCount) throw notFound('משתמש לא נמצא');
    if (revoke) await query('UPDATE users SET token_version = token_version + 1 WHERE id=$1', [id]);
    const changed = Object.keys(fields).map((k) => (k === 'password_hash' ? 'password' : k));
    await audit(req, 'user.updated', 'user', id, { changed });
  }
  const { rows } = await query(`${USER_SELECT} WHERE u.id=$1`, [id]);
  if (!rows[0]) throw notFound('משתמש לא נמצא');
  res.json(rows[0]);
});

// שחרור נעילה (אחרי ניסיונות כושלים)
router.post('/:userId/unlock', requireRole('admin'), async (req, res) => {
  const id = toInt(req.params.userId);
  const r = await query('UPDATE users SET failed_logins=0, locked_until=NULL WHERE id=$1', [id]);
  if (!r.rowCount) throw notFound('משתמש לא נמצא');
  await audit(req, 'user.unlocked', 'user', id);
  res.json({ ok: true });
});

module.exports = router;
