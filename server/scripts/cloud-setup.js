// שלב 2 (בזמן build ב-Vercel): הקמת משתמש האפליקציה, מיגרציות, הרשאות, וקליטת הנתונים המקומיים.
// רץ רק כשמעבירים --build-env ADMIN_DATABASE_URL=... (חיבור בעלים). הוא לא נשמר כמשתנה ריצה,
// כך שלפונקציות של האתר יש רק את crm_app המוגבל (S28).
// משתנים: ADMIN_DATABASE_URL, APP_DB_PASSWORD, ואופציונלית SEED_KEY (לפענוח seed/cloud-seed.enc).
// לא מדפיס סודות ולא מידע אישי, רק ספירות.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { Client } = require('pg');
const { runMigrations, quoteIdent } = require('../src/lib/migrations');

const APP_ROLE = 'crm_app';
const SEED_FILE = path.join(__dirname, '..', 'seed', 'cloud-seed.enc');
const { ADMIN_DATABASE_URL, APP_DB_PASSWORD, SEED_KEY } = process.env;

if (!ADMIN_DATABASE_URL) {
  console.log('[cloud-setup] skipped (no ADMIN_DATABASE_URL in build env)');
  process.exit(0);
}
if (!APP_DB_PASSWORD || APP_DB_PASSWORD.length < 24) throw new Error('[cloud-setup] APP_DB_PASSWORD missing or too short');

const strip = (u) => u.replace(/[?&](sslmode|channel_binding)=[^&]*/g, '');
const connect = async (url) => {
  const c = new Client({ connectionString: strip(url), ssl: { rejectUnauthorized: true }, client_encoding: 'UTF8' });
  await c.connect();
  return c;
};

function readSeed() {
  if (!SEED_KEY || !fs.existsSync(SEED_FILE)) return null;
  const buf = fs.readFileSync(SEED_FILE);
  const d = crypto.createDecipheriv('aes-256-gcm', Buffer.from(SEED_KEY, 'hex'), buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return JSON.parse(zlib.gunzipSync(Buffer.concat([d.update(buf.subarray(28)), d.final()])).toString('utf8'));
}

(async () => {
  const admin = await connect(ADMIN_DATABASE_URL);
  const dbName = (await admin.query('SELECT current_database() d')).rows[0].d;

  // 1) משתמש אפליקציה מוגבל
  const exists = (await admin.query('SELECT 1 FROM pg_roles WHERE rolname=$1', [APP_ROLE])).rowCount > 0;
  const pw = APP_DB_PASSWORD.replace(/'/g, "''");
  // ב-Neon אין לבעלים הרשאת ALTER ROLE על משתמש קיים, ולכן יוצרים רק בפעם הראשונה
  if (!exists) {
    await admin.query(`CREATE ROLE ${quoteIdent(APP_ROLE)} LOGIN PASSWORD '${pw}' NOSUPERUSER NOCREATEDB NOCREATEROLE`);
    await admin.query(`GRANT CONNECT ON DATABASE ${quoteIdent(dbName)} TO ${quoteIdent(APP_ROLE)}`);
  }
  console.log(`[cloud-setup] role ${APP_ROLE}: ${exists ? 'exists' : 'created'}`);

  // 2) מיגרציות והרשאות
  const applied = await runMigrations(admin, APP_ROLE);
  console.log(`[cloud-setup] migrations applied: ${applied.length}`);

  // 3) קליטת נתונים: רק למסד שאין בו משתמשים
  const seed = readSeed();
  const usersNow = (await admin.query('SELECT count(*)::int n FROM users')).rows[0].n;
  if (seed && usersNow === 0) {
    await admin.query('BEGIN');
    try {
      for (const t of seed.tables) {
        if (!t.rows.length) continue;
        const json = new Set(t.jsonCols);
        if (t.name === 'app_settings') await admin.query('DELETE FROM app_settings');
        const conflict = t.name === 'roles' ? ' ON CONFLICT DO NOTHING' : '';
        const sql = `INSERT INTO ${quoteIdent(t.name)} (${t.cols.map(quoteIdent).join(',')}) VALUES (${t.cols.map((_, i) => `$${i + 1}`).join(',')})${conflict}`;
        for (const row of t.rows) {
          await admin.query(sql, row.map((v, i) => (json.has(t.cols[i]) && v !== null ? JSON.stringify(v) : v)));
        }
        if (t.cols.includes('id')) {
          await admin.query(`SELECT setval(seq, GREATEST((SELECT MAX(id) FROM ${quoteIdent(t.name)}), 1))
                             FROM (SELECT pg_get_serial_sequence($1, 'id') seq) s WHERE seq IS NOT NULL`, [t.name]);
        }
        console.log(`[cloud-setup] ${t.name}: ${t.rows.length}`);
      }
      for (const f of seed.files) {
        const data = Buffer.from(f.data, 'base64');
        await admin.query('INSERT INTO stored_files(path, project_id, data, size_bytes) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',
          [f.path, f.project_id, data, data.length]);
      }
      console.log(`[cloud-setup] files: ${seed.files.length}`);
      await admin.query('COMMIT');
    } catch (e) {
      await admin.query('ROLLBACK');
      throw e;
    }
  } else {
    console.log(`[cloud-setup] data import skipped (${seed ? 'database already has users' : 'no seed'})`);
  }
  // שחזור גישה (חד-פעמי): RESET_EMAIL ו-RESET_PASSWORD_HASH (bcrypt בלבד, לא סיסמה גלויה)
  const { RESET_EMAIL, RESET_PASSWORD_HASH } = process.env;
  if (RESET_EMAIL && RESET_PASSWORD_HASH) {
    if (!/^\$2[aby]\$1[2-9]\$/.test(RESET_PASSWORD_HASH)) throw new Error('RESET_PASSWORD_HASH must be a bcrypt hash (cost>=12)');
    const r = await admin.query(
      `UPDATE users SET password_hash=$1, must_change_password=TRUE, failed_logins=0, locked_until=NULL,
              token_version=token_version+1 WHERE email=$2 RETURNING id`,
      [RESET_PASSWORD_HASH, RESET_EMAIL.trim().toLowerCase()]
    );
    if (!r.rowCount) throw new Error('reset: user not found');
    await admin.query("INSERT INTO audit_log(user_id,user_label,action,entity,entity_id,meta) VALUES ($1,'console','user.password_reset_cli','user',$2,'{}')",
      [r.rows[0].id, String(r.rows[0].id)]);
    console.log('[cloud-setup] password reset: done (must change on next login)');
  }
  // הקובץ לא נחוץ יותר, ולא ייכנס לפונקציות
  if (fs.existsSync(SEED_FILE)) fs.unlinkSync(SEED_FILE);
  await admin.end();

  // 4) בדיקה: crm_app מתחבר, ואין לו הרשאות מסוכנות
  const u = new URL(strip(ADMIN_DATABASE_URL));
  u.username = APP_ROLE;
  u.password = APP_DB_PASSWORD;
  const app = await connect(u.toString());
  const r = (await app.query(`SELECT current_user u, (SELECT count(*)::int FROM users) users,
    has_table_privilege('payments','DELETE') pay_del, has_table_privilege('audit_log','DELETE') audit_del,
    has_table_privilege('audit_log','UPDATE') audit_upd, (SELECT rolsuper FROM pg_roles WHERE rolname=current_user) super`)).rows[0];
  await app.end();
  console.log(`[cloud-setup] app login ok as ${r.u}; users=${r.users}; pay_del=${r.pay_del} audit_del=${r.audit_del} audit_upd=${r.audit_upd} super=${r.super}`);
  if (r.pay_del || r.audit_del || r.audit_upd || r.super) throw new Error('crm_app has dangerous privileges');
})().catch((e) => {
  console.error('[cloud-setup] failed:', e.message);
  process.exit(1);
});
