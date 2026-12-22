// שחזור גישה: מנפיק סיסמה זמנית אקראית למשתמש, משחרר נעילה ומנתק את כל הסשנים שלו.
// הרצה: npm run reset-password -- user@example.com
const crypto = require('crypto');
const { pool, query } = require('../src/db');
const { hashPassword } = require('../src/lib/password');

(async () => {
  const email = String(process.argv[2] || '').trim().toLowerCase();
  try {
    if (!email) throw new Error('יש לציין כתובת מייל: npm run reset-password -- user@example.com');
    const temp = crypto.randomBytes(10).toString('base64url');
    const r = await query(
      `UPDATE users SET password_hash=$1, must_change_password=TRUE, failed_logins=0, locked_until=NULL,
              token_version=token_version+1 WHERE email=$2 RETURNING id`,
      [await hashPassword(temp), email]
    );
    if (!r.rowCount) throw new Error('המשתמש לא נמצא');
    await query("INSERT INTO audit_log(user_id,user_label,action,entity,entity_id,meta) VALUES ($1,'console','user.password_reset_cli','user',$2,'{}')", [r.rows[0].id, String(r.rows[0].id)]);
    console.log(`סיסמה זמנית ל-${email}: ${temp}`);
    console.log('בכניסה הבאה המערכת תחייב להחליף אותה.');
  } catch (e) {
    console.error('שגיאה:', e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
