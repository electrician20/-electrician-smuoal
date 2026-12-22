// התקנה ראשונית, פעם אחת: יוצר .env עם סודות אקראיים, מסד נתונים, משתמש מסד מוגבל, טבלאות, תפקידים ומשתמש מנהל.
// הרצה: npm run setup -- --admin-email=you@example.com --admin-name="שם מלא"
// דרישה: server/.env.admin עם פרטי בעלים של PostgreSQL (PGADMIN_USER / PGADMIN_PASSWORD). הקובץ לא עולה למאגר.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ENV_FILE = path.join(__dirname, '..', '.env');
const EXAMPLE = path.join(__dirname, '..', '.env.example');
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=').slice(1).join('=');

/** יוצר .env מהדוגמה, וממלא סודות חסרים בערכים אקראיים. לא דורס ערכים קיימים */
function ensureEnv() {
  const base = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, 'utf8') : fs.readFileSync(EXAMPLE, 'utf8');
  const set = (text, key, value) => {
    const re = new RegExp(`^${key}=(.*)$`, 'm');
    const m = text.match(re);
    if (m && m[1].trim()) return text;
    return m ? text.replace(re, `${key}=${value}`) : `${text.trimEnd()}\n${key}=${value}\n`;
  };
  let text = base;
  text = set(text, 'JWT_SECRET', crypto.randomBytes(48).toString('hex'));
  text = set(text, 'DATA_ENC_KEY', crypto.randomBytes(32).toString('hex'));
  text = set(text, 'PGPASSWORD', crypto.randomBytes(24).toString('base64url'));
  if (arg('admin-email')) text = text.replace(/^ADMIN_EMAIL=.*$/m, `ADMIN_EMAIL=${arg('admin-email')}`);
  if (arg('admin-name')) text = text.replace(/^ADMIN_NAME=.*$/m, `ADMIN_NAME=${arg('admin-name')}`);
  fs.writeFileSync(ENV_FILE, text, { mode: 0o600 });
}

/** סיסמה זמנית אקראית שעומדת במדיניות (חובה להחליף בכניסה הראשונה) */
function tempPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  return Array.from(crypto.randomBytes(14), (b) => chars[b % chars.length]).join('');
}

(async () => {
  ensureEnv();
  require('dotenv').config({ path: ENV_FILE, override: true, quiet: true });
  // --database=name: התקנה למסד אחר (למשל מסד בדיקות), עם אותו משתמש אפליקציה
  if (arg('database')) process.env.PGDATABASE = arg('database');
  const { adminConnection } = require('../src/db');
  const { runMigrations, quoteIdent } = require('../src/lib/migrations');
  const { hashPassword } = require('../src/lib/password');

  const db = process.env.PGDATABASE;
  const appRole = process.env.PGUSER;
  if (!/^[a-z_][a-z0-9_]*$/.test(db) || !/^[a-z_][a-z0-9_]*$/.test(appRole)) throw new Error('שם מסד או משתמש לא תקין ב-.env');
  if (appRole === 'postgres') throw new Error('PGUSER חייב להיות משתמש אפליקציה מוגבל, לא postgres');

  // 1. מסד ומשתמש אפליקציה
  const root = adminConnection('postgres');
  await root.connect();
  const exists = await root.query('SELECT 1 FROM pg_database WHERE datname=$1', [db]);
  if (!exists.rowCount) {
    await root.query(`CREATE DATABASE ${quoteIdent(db)} ENCODING 'UTF8'`);
    console.log(`נוצר מסד נתונים: ${db}`);
  }
  const role = await root.query('SELECT 1 FROM pg_roles WHERE rolname=$1', [appRole]);
  // סיסמה כמחרוזת SQL: escape של גרש. הסיסמה נוצרה אקראית ב-base64url ואין בה גרשים
  const pw = String(process.env.PGPASSWORD).replace(/'/g, "''");
  await root.query(
    `${role.rowCount ? 'ALTER' : 'CREATE'} ROLE ${quoteIdent(appRole)} LOGIN PASSWORD '${pw}' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT`
  );
  await root.query(`REVOKE ALL ON DATABASE ${quoteIdent(db)} FROM PUBLIC`);
  await root.query(`GRANT CONNECT ON DATABASE ${quoteIdent(db)} TO ${quoteIdent(appRole)}`);
  await root.end();

  // 2. טבלאות והרשאות
  const owner = adminConnection(db);
  await owner.connect();
  await owner.query('REVOKE CREATE ON SCHEMA public FROM PUBLIC');
  const applied = await runMigrations(owner, appRole);
  applied.forEach((f) => console.log(`הוחלה מיגרציה: ${f}`));

  // 3. תפקידים ומשתמש מנהל
  for (const [name, label] of [['admin', 'מנהל'], ['office', 'משרד'], ['worker', 'פועל'], ['contractor', 'קבלן']]) {
    await owner.query('INSERT INTO roles(name,label) VALUES ($1,$2) ON CONFLICT (name) DO UPDATE SET label=EXCLUDED.label', [name, label]);
  }
  const email = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  if (email) {
    const has = await owner.query('SELECT 1 FROM users WHERE email=$1', [email]);
    if (!has.rowCount) {
      const temp = tempPassword();
      await owner.query(
        `INSERT INTO users(full_name,email,password_hash,role_id,must_change_password)
         VALUES ($1,$2,$3,(SELECT id FROM roles WHERE name='admin'),TRUE)`,
        [process.env.ADMIN_NAME || 'מנהל המערכת', email, await hashPassword(temp)]
      );
      console.log('\n================================================');
      console.log(` נוצר משתמש מנהל: ${email}`);
      console.log(` סיסמה זמנית:    ${temp}`);
      console.log(' בכניסה הראשונה המערכת תחייב להחליף אותה.');
      console.log('================================================\n');
    }
  } else {
    console.log('לא הוגדר ADMIN_EMAIL, ולכן לא נוצר משתמש מנהל.');
  }
  await owner.end();
  console.log('ההתקנה הושלמה.');
})().catch((e) => {
  console.error('ההתקנה נכשלה:', e.message);
  process.exitCode = 1;
});
