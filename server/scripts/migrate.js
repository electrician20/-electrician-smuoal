// מחיל מיגרציות חדשות והרשאות. רץ אוטומטית לפני כל הפעלה (start.bat / npm run dev).
const { adminConnection } = require('../src/db');
const { runMigrations } = require('../src/lib/migrations');

(async () => {
  let client;
  try {
    client = adminConnection();
    await client.connect();
    const applied = await runMigrations(client, process.env.PGUSER);
    applied.forEach((f) => console.log(`הוחלה מיגרציה: ${f}`));
    console.log('מסד הנתונים מעודכן.');
  } catch (e) {
    console.error('שגיאה במיגרציה:', e.message);
    process.exitCode = 1;
  } finally {
    await client?.end().catch(() => {});
  }
})();
