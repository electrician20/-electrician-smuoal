// נתוני הדגמה לסביבת פיתוח בלבד (deployment D7: אסור בפרודקשן).
// הרצה: npm run seed:demo
const crypto = require('crypto');
const config = require('../src/config');
const { pool, tx } = require('../src/db');
const { hashPassword } = require('../src/lib/password');

if (config.isProduction) {
  console.error('נתוני הדגמה אסורים בסביבת פרודקשן.');
  process.exit(1);
}

(async () => {
  try {
    await tx(async (c) => {
      const already = await c.query('SELECT 1 FROM customers LIMIT 1');
      if (already.rowCount) {
        console.log('כבר קיימים נתונים, ולכן לא נוספו נתוני הדגמה.');
        return;
      }
      const admin = await c.query("SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id WHERE r.name='admin' ORDER BY u.id LIMIT 1");
      if (!admin.rowCount) throw new Error('אין משתמש מנהל. הריצו קודם npm run setup');
      const adminId = admin.rows[0].id;
      const workerPass = crypto.randomBytes(9).toString('base64url');
      const worker = await c.query(
        `INSERT INTO users(full_name,email,phone,password_hash,role_id,must_change_password)
         VALUES ('יוסף כהן','worker@example.com','050-1111111',$1,(SELECT id FROM roles WHERE name='worker'),TRUE) RETURNING id`,
        [await hashPassword(workerPass)]
      );
      const cust = await c.query(
        `INSERT INTO customers(name,phone,address,email,created_by) VALUES
         ('משפחת לוי','052-7654321','רחוב הרב קוק 12, בני ברק',NULL,$1),
         ('ישיבת אור התורה','03-5555555','רחוב רבי עקיבא 80, בני ברק','office@example.org',$1)
         RETURNING id`,
        [adminId]
      );
      const [c1, c2] = cust.rows.map((r) => r.id);
      await c.query(
        `INSERT INTO leads(name,phone,address,work_type,source,status,notes,next_followup_at,created_by) VALUES
         ('אברהם פרידמן','054-3333333','רחוב חזון איש 5, בני ברק','החלפת לוח חשמל','phone','new','מבקש הגעה השבוע', now() - interval '1 hour', $1),
         ('משה גולדברג','053-4444444','רחוב סוקולוב 20, רמת גן','תוספת שקעים במטבח','referral','in_progress',NULL, now() + interval '2 days', $1),
         ('שלמה ברגר','058-5555555','רחוב השומר 3, אלעד','בדיקת חשמל לפני אכלוס','website','quote_sent',NULL, now() + interval '5 days', $1)`,
        [adminId]
      );
      const p = await c.query(
        `INSERT INTO projects(customer_id,name,address,work_type,contract_amount,start_date,end_date,status,progress,created_by) VALUES
         ($1,'שיפוץ חשמל דירת משפחת לוי','רחוב הרב קוק 12, בני ברק','חיווט מחדש + לוח',28000, CURRENT_DATE - 30, CURRENT_DATE + 10,'active',35,$3),
         ($2,'תאורת היכל הישיבה','רחוב רבי עקיבא 80, בני ברק','תאורה',45000, CURRENT_DATE + 7, CURRENT_DATE + 60,'planning',0,$3)
         RETURNING id`,
        [c1, c2, adminId]
      );
      const [p1, p2] = p.rows.map((r) => r.id);
      await c.query('INSERT INTO project_assignments(project_id,user_id) VALUES ($1,$3),($1,$4),($2,$3)', [p1, p2, adminId, worker.rows[0].id]);
      await c.query(
        `INSERT INTO work_orders(project_id,title,description,assigned_to,scheduled_date,status,created_by) VALUES
         ($1,'פירוק לוח ישן','לתאם עם הלקוח ניתוק חברת חשמל',$2,CURRENT_DATE - 3,'open',$3),
         ($1,'משיכת כבלים לחדרים','קומה ראשונה',$2,CURRENT_DATE + 2,'in_progress',$3)`,
        [p1, worker.rows[0].id, adminId]
      );
      await c.query(
        `INSERT INTO progress_reports(project_id,reported_by,report_date,stage,progress_percent,description) VALUES
         ($1,$2,CURRENT_DATE - 2,'חיווט',35,'הושלם חיווט בסלון ובמטבח')`,
        [p1, worker.rows[0].id]
      );
      await c.query(
        `INSERT INTO payments(project_id,amount,payment_type,method,paid_at,created_by) VALUES ($1,8000,'advance','transfer',CURRENT_DATE - 25,$2)`,
        [p1, adminId]
      );
      console.log(`נוספו נתוני הדגמה. משתמש פועל: worker@example.com, סיסמה זמנית: ${workerPass}`);
    });
  } catch (e) {
    console.error('שגיאה בנתוני ההדגמה:', e.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
