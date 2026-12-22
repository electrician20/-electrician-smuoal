// מיגרציות (קבצי UTF-8, מתאים ל-Windows עם עברית) והחלת הרשאות מינימליות למשתמש האפליקציה.
// רץ בחיבור בעלים בלבד, מתוך scripts/migrate.js או scripts/setup-db.js.
const fs = require('fs');
const path = require('path');

const MIGRATIONS_DIR = path.join(__dirname, '..', '..', 'db', 'migrations');
const GRANTS_FILE = path.join(__dirname, '..', '..', 'db', 'grants.sql');

const quoteIdent = (name) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`שם משתמש מסד לא תקין: ${name}`);
  return `"${name}"`;
};

/** client = חיבור בעלים מחובר. מחזיר את רשימת המיגרציות שהוחלו */
async function runMigrations(client, appRole) {
  const appliedNow = [];
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    filename TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
  const { rows } = await client.query('SELECT filename FROM schema_migrations');
  const applied = new Set(rows.map((r) => r.filename));
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations(filename) VALUES ($1)', [file]);
      await client.query('COMMIT');
      appliedNow.push(file);
    } catch (e) {
      await client.query('ROLLBACK');
      e.message = `${file}: ${e.message}`;
      throw e;
    }
  }
  if (appRole) {
    const grants = fs.readFileSync(GRANTS_FILE, 'utf8').replace(/:app_role/g, quoteIdent(appRole));
    await client.query(grants);
  }
  return appliedNow;
}

module.exports = { runMigrations, quoteIdent };
