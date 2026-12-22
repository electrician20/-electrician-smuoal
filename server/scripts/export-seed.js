// שלב 1 (במחשב המקומי): אריזת הנתונים המקומיים לקובץ מוצפן, שייקלט במסד הענן בזמן הבנייה ב-Vercel.
// הסיבה: NetFree חוסם חיבור ישיר מהמחשב ל-Neon, אבל שרתי Vercel מגיעים אליו.
// הרצה: node scripts/export-seed.js <owner-env-file> <secrets-file>
//   owner-env-file: NEON_OWNER_* (מ-vercel env pull, מחוץ לפרויקט). משמש רק לכתובת השרת ושם המסד.
//   secrets-file: סודות הענן. נוצרים בהרצה הראשונה ונשמרים בהרצות הבאות (מחוץ לפרויקט).
// הקובץ seed/cloud-seed.enc מוצפן ב-AES-256-GCM במפתח SEED_KEY, שעובר רק כמשתנה build. לא נשמר ב-git.
require('../src/config');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const dotenv = require('dotenv');
const { Pool } = require('pg');

const [ownerFile, secretsFile] = process.argv.slice(2);
if (!ownerFile || !secretsFile) {
  console.error('usage: node scripts/export-seed.js <owner-env-file> <secrets-file>');
  process.exit(1);
}

const TABLES = [
  'roles', 'users', 'customers', 'leads', 'projects', 'project_assignments', 'quotes', 'quote_items',
  'contracts', 'work_orders', 'progress_reports', 'payments', 'documents', 'email_log', 'app_settings', 'audit_log',
];
const SEED_FILE = path.join(__dirname, '..', 'seed', 'cloud-seed.enc');

const owner = dotenv.parse(fs.readFileSync(ownerFile));
const pooledHost = owner.NEON_OWNER_PGHOST;
const dbName = owner.NEON_OWNER_PGDATABASE || 'neondb';
if (!pooledHost) throw new Error('owner env file is missing NEON_OWNER_PGHOST');

// D3: סודות נפרדים לענן. הרצה חוזרת משתמשת באותם סודות
const prev = fs.existsSync(secretsFile) ? dotenv.parse(fs.readFileSync(secretsFile)) : {};
const rnd = (n, enc = 'hex') => crypto.randomBytes(n).toString(enc);
const s = {
  APP_DB_PASSWORD: prev.APP_DB_PASSWORD || rnd(24, 'base64url'),
  JWT_SECRET: prev.JWT_SECRET || rnd(64),
  DATA_ENC_KEY: prev.DATA_ENC_KEY || rnd(32),
  CRON_SECRET: prev.CRON_SECRET || rnd(32),
  SEED_KEY: prev.SEED_KEY || rnd(32),
};
s.DATABASE_URL = `postgresql://crm_app:${encodeURIComponent(s.APP_DB_PASSWORD)}@${pooledHost}/${dbName}?sslmode=require`;

// ערכים מוצפנים במפתח המקומי מוצפנים מחדש במפתח הענן (אותו פורמט כמו lib/crypto.js)
const { decrypt } = require('../src/lib/crypto');
function reencrypt(value) {
  if (!value || !String(value).startsWith('enc:v1:')) return value;
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', Buffer.from(s.DATA_ENC_KEY, 'hex'), iv);
  const enc = Buffer.concat([c.update(decrypt(value), 'utf8'), c.final()]);
  return 'enc:v1:' + [iv, c.getAuthTag(), enc].map((b) => b.toString('base64')).join('.');
}

(async () => {
  const local = new Pool({ client_encoding: 'UTF8' });
  const bundle = { createdAt: new Date().toISOString(), tables: [], files: [] };
  let reenc = 0;
  for (const t of TABLES) {
    const { rows, fields } = await local.query(`SELECT * FROM ${t}`);
    const cols = fields.map((f) => f.name);
    const jsonCols = fields.filter((f) => [114, 3802].includes(f.dataTypeID)).map((f) => f.name);
    const data = rows.map((r) => cols.map((c) => {
      let v = r[c];
      if ((t === 'users' && c === 'totp_secret') || (t === 'app_settings' && c === 'value')) {
        const n = reencrypt(v);
        if (n !== v) reenc++;
        v = n;
      }
      return v;
    }));
    bundle.tables.push({ name: t, cols, jsonCols, rows: data });
    console.log(`${t}: ${rows.length}`);
  }
  const storage = path.join(__dirname, '..', 'storage');
  const files = await local.query(
    'SELECT project_id, file_path FROM documents WHERE file_path IS NOT NULL UNION SELECT project_id, file_path FROM contracts WHERE file_path IS NOT NULL'
  );
  for (const f of files.rows) {
    const abs = path.join(storage, f.file_path);
    if (fs.existsSync(abs)) bundle.files.push({ path: f.file_path, project_id: f.project_id, data: fs.readFileSync(abs).toString('base64') });
  }
  await local.end();
  console.log(`files: ${bundle.files.length}, re-encrypted values: ${reenc}`);

  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', Buffer.from(s.SEED_KEY, 'hex'), iv);
  const enc = Buffer.concat([c.update(zlib.gzipSync(JSON.stringify(bundle))), c.final()]);
  fs.mkdirSync(path.dirname(SEED_FILE), { recursive: true });
  fs.writeFileSync(SEED_FILE, Buffer.concat([iv, c.getAuthTag(), enc]));
  fs.writeFileSync(secretsFile, Object.entries(s).map(([k, v]) => `${k}=${v}`).join('\n') + '\n', { mode: 0o600 });
  console.log(`seed written (${enc.length} bytes, encrypted). secrets file updated (values not shown)`);
})().catch((e) => {
  console.error('export failed:', e.message);
  process.exit(1);
});
