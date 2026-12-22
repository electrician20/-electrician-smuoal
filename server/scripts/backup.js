// גיבוי: pg_dump של מסד הנתונים + העתקת server/storage לתיקייה עם חותמת זמן.
// הרצה: npm run backup  (מומלץ לתזמן ב-Task Scheduler של Windows פעם ביום)
// דרישה: pg_dump זמין ב-PATH (בהתקנת PostgreSQL ב-Windows: C:\Program Files\PostgreSQL\14\bin)
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
require('../src/config');

const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
const backupRoot = process.env.BACKUP_DIR || path.join(__dirname, '..', 'backups');
const target = path.join(backupRoot, stamp);
fs.mkdirSync(target, { recursive: true });

const dumpFile = path.join(target, 'database.dump');
// הגיבוי רץ עם משתמש הבעלים (.env.admin) כדי לכלול גם פונקציות והרשאות. משתמש האפליקציה מוגבל בכוונה
const env = { ...process.env };
const adminFile = path.join(__dirname, '..', '.env.admin');
if (fs.existsSync(adminFile)) {
  const admin = require('dotenv').parse(fs.readFileSync(adminFile));
  if (admin.PGADMIN_USER) env.PGUSER = admin.PGADMIN_USER;
  if (admin.PGADMIN_PASSWORD !== undefined) env.PGPASSWORD = admin.PGADMIN_PASSWORD;
}
const r = spawnSync(process.env.PG_DUMP_PATH || 'pg_dump', ['-Fc', '-f', dumpFile], { stdio: 'inherit', env });
if (r.status !== 0) {
  console.error('pg_dump נכשל. ודאו ש-pg_dump נמצא ב-PATH או הגדירו PG_DUMP_PATH ב-.env');
  process.exit(1);
}

const storage = path.join(__dirname, '..', 'storage');
if (fs.existsSync(storage)) fs.cpSync(storage, path.join(target, 'storage'), { recursive: true });
else console.warn('תיקיית storage לא נמצאה. גובה רק מסד הנתונים.');

// שמירת 14 הגיבויים האחרונים בלבד
const keep = Number(process.env.BACKUP_KEEP || 14);
const all = fs.readdirSync(backupRoot).filter((d) => /^\d{4}-/.test(d)).sort();
for (const old of all.slice(0, Math.max(0, all.length - keep))) {
  fs.rmSync(path.join(backupRoot, old), { recursive: true, force: true });
}
console.log(`הגיבוי נשמר ב: ${target}`);
console.log(`שחזור מסד: pg_restore -c -d ${process.env.PGDATABASE} database.dump`);
console.log('הגיבוי מכיל מידע אישי. שמרו אותו בכונן מוצפן ובמקום נוסף מחוץ למחשב (P17).');
