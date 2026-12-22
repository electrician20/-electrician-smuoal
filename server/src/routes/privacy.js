// זכויות נושא המידע (חוק הגנת הפרטיות, סעיפים 13-14): עיון/ייצוא ומחיקה/אנונימיזציה. מנהל בלבד.
const express = require('express');
const { query, tx } = require('../db');
const { requireRole } = require('../middleware/auth');
const { notFound, conflict, toInt } = require('../lib/http');
const { audit } = require('../lib/audit');
const { removeFile } = require('../lib/storage');
const { sendXlsx } = require('../lib/xlsx');
const { runRetention, LEAD_RETENTION_MONTHS } = require('../lib/retention');

const router = express.Router();
router.use(requireRole('admin'));

// ייצוא כל המידע על לקוח, בקובץ JSON קריא (זכות עיון)
router.get('/customers/:customerId/export', async (req, res) => {
  const id = toInt(req.params.customerId);
  const customer = (await query('SELECT * FROM customers WHERE id=$1', [id])).rows[0];
  if (!customer) throw notFound('לקוח לא נמצא');
  const leads = (await query('SELECT id,name,phone,address,work_type,source,status,notes,created_at FROM leads WHERE customer_id=$1', [id])).rows;
  const projects = (await query('SELECT id,name,address,work_type,status,contract_amount,start_date,end_date,notes,created_at FROM projects WHERE customer_id=$1', [id])).rows;
  const pids = projects.map((p) => p.id);
  const many = async (sql) => (pids.length ? (await query(sql, [pids])).rows : []);
  const data = {
    exported_at: new Date().toISOString(),
    note: 'ייצוא לפי זכות העיון בחוק הגנת הפרטיות. כולל את כל המידע שנשמר על הלקוח במערכת.',
    customer,
    leads,
    projects,
    quotes: await many('SELECT project_id,quote_number,subtotal,vat,total,status,created_at FROM quotes WHERE project_id = ANY($1)'),
    contracts: await many('SELECT project_id,title,amount,status,signed_at,created_at FROM contracts WHERE project_id = ANY($1)'),
    payments: await many('SELECT project_id,amount,payment_type,method,paid_at,receipt_number,voided_at FROM payments WHERE project_id = ANY($1)'),
    documents: await many('SELECT project_id,title,category,original_name,version_number,created_at,voided_at FROM documents WHERE project_id = ANY($1)'),
    emails: await many('SELECT project_id,to_emails,subject,status,created_at FROM email_log WHERE project_id = ANY($1)'),
  };
  await audit(req, 'privacy.export', 'customer', id, { format: req.query.format === 'json' ? 'json' : 'xlsx' });
  if (req.query.format === 'json') {
    res.setHeader('Content-Disposition', `attachment; filename="customer-${id}-export.json"`);
    return res.json(data);
  }
  // ברירת מחדל: קובץ אקסל עם גיליון לכל סוג מידע, קריא גם למי שאינו טכני
  const sheet = (name, rows, columns) => ({ name, rows, columns: columns.map(([header, key, type, width]) => ({ header, key, type, width })) });
  sendXlsx(res, `מידע על לקוח - ${customer.name}.xlsx`, [
    sheet('פרטי לקוח', [customer], [['שם', 'name', 'text', 24], ['טלפון', 'phone', 'text', 15], ['מייל', 'email', 'text', 28], ['כתובת', 'address', 'text', 30], ['הערות', 'notes', 'text', 40], ['נוצר', 'created_at', 'date', 12]]),
    sheet('לידים', leads, [['שם', 'name', 'text', 22], ['טלפון', 'phone', 'text', 15], ['כתובת', 'address', 'text', 28], ['סוג עבודה', 'work_type', 'text', 18], ['סטטוס', 'status', 'text', 12], ['הערות', 'notes', 'text', 36], ['נוצר', 'created_at', 'date', 12]]),
    sheet('פרויקטים', projects, [['פרויקט', 'name', 'text', 26], ['כתובת', 'address', 'text', 28], ['סוג עבודה', 'work_type', 'text', 18], ['סטטוס', 'status', 'text', 12], ['סכום חוזה', 'contract_amount', 'money', 15], ['התחלה', 'start_date', 'date', 12], ['סיום', 'end_date', 'date', 12], ['הערות', 'notes', 'text', 36]]),
    sheet('הצעות מחיר', data.quotes, [['מספר', 'quote_number', 'text', 15], ['לפני מע"מ', 'subtotal', 'money', 14], ['מע"מ', 'vat', 'money', 12], ['סה"כ', 'total', 'money', 14], ['סטטוס', 'status', 'text', 11], ['תאריך', 'created_at', 'date', 12]]),
    sheet('חוזים', data.contracts, [['כותרת', 'title', 'text', 26], ['סכום', 'amount', 'money', 14], ['סטטוס', 'status', 'text', 11], ['נחתם', 'signed_at', 'date', 12]]),
    sheet('תשלומים', data.payments, [['תאריך', 'paid_at', 'date', 12], ['סכום', 'amount', 'money', 14], ['סוג', 'payment_type', 'text', 12], ['אמצעי', 'method', 'text', 12], ['מספר אישור', 'receipt_number', 'text', 15], ['בוטל', 'voided_at', 'date', 12]]),
    sheet('מסמכים', data.documents, [['כותרת', 'title', 'text', 26], ['קטגוריה', 'category', 'text', 14], ['קובץ', 'original_name', 'text', 28], ['גרסה', 'version_number', 'number', 8], ['הועלה', 'created_at', 'date', 12]]),
    sheet('מיילים', data.emails, [['נמענים', 'to_emails', 'text', 30], ['נושא', 'subject', 'text', 34], ['סטטוס', 'status', 'text', 10], ['נשלח', 'created_at', 'datetime', 17]]),
  ]);
});

// מחיקה / אנונימיזציה (זכות מחיקה). מסמכי מס נשמרים 7 שנים, ולכן במקרה כזה נשמרים שם וכתובת בלבד
router.post('/customers/:customerId/anonymize', async (req, res) => {
  const id = toInt(req.params.customerId);
  const result = await tx(async (c) => {
    const { rows } = await c.query('SELECT id, anonymized_at FROM customers WHERE id=$1 FOR UPDATE', [id]);
    if (!rows[0]) throw notFound('לקוח לא נמצא');
    if (rows[0].anonymized_at) throw conflict('ALREADY_ANONYMIZED', 'פרטי הלקוח כבר נמחקו');
    const tax = await c.query(
      'SELECT 1 FROM payments p JOIN projects pr ON pr.id=p.project_id WHERE pr.customer_id=$1 AND p.receipt_number IS NOT NULL LIMIT 1',
      [id]
    );
    await c.query("UPDATE leads SET name='ליד שנמחק', phone=NULL, address=NULL, notes=NULL, anonymized_at=now(), updated_at=now() WHERE customer_id=$1", [id]);
    if (tax.rowCount) {
      // חלקי: נשמרים שם וכתובת שמופיעים על מסמכי תשלום (חובת שמירה על פי דין)
      await c.query('UPDATE customers SET phone=NULL, email=NULL, notes=NULL, anonymized_at=now(), updated_at=now() WHERE id=$1', [id]);
      await c.query('UPDATE projects SET notes=NULL WHERE customer_id=$1', [id]);
      return { mode: 'partial', reason: 'ללקוח יש מסמכי תשלום שחובה לשמור 7 שנים. נמחקו טלפון, דוא"ל והערות. שם וכתובת נשמרו לצורך המסמכים.' };
    }
    await c.query("UPDATE customers SET name='לקוח שנמחק #' || id, phone=NULL, email=NULL, address=NULL, notes=NULL, anonymized_at=now(), updated_at=now() WHERE id=$1", [id]);
    await c.query("UPDATE projects SET name='פרויקט #' || id || ' (לקוח נמחק)', address=NULL, notes=NULL WHERE customer_id=$1", [id]);
    await c.query("UPDATE email_log SET to_emails='[נמחק]' WHERE project_id IN (SELECT id FROM projects WHERE customer_id=$1)", [id]);
    const docs = await c.query(
      `UPDATE documents SET voided_at=COALESCE(voided_at, now())
        WHERE project_id IN (SELECT id FROM projects WHERE customer_id=$1) RETURNING file_path`,
      [id]
    );
    const contracts = await c.query(
      'SELECT file_path FROM contracts WHERE file_path IS NOT NULL AND project_id IN (SELECT id FROM projects WHERE customer_id=$1)',
      [id]
    );
    return { mode: 'full', files: [...docs.rows, ...contracts.rows].map((r) => r.file_path) };
  });
  // קבצים מוסרים מהאחסון רק אחרי שהטרנזקציה הצליחה
  for (const f of result.files || []) await removeFile(f);
  await audit(req, 'privacy.anonymize', 'customer', id, { mode: result.mode, files: (result.files || []).length });
  res.json({ mode: result.mode, message: result.mode === 'full' ? 'פרטי הלקוח נמחקו מהמערכת.' : result.reason });
});

router.post('/leads/:leadId/anonymize', async (req, res) => {
  const id = toInt(req.params.leadId);
  const r = await query(
    "UPDATE leads SET name='ליד שנמחק', phone=NULL, address=NULL, notes=NULL, anonymized_at=now(), updated_at=now() WHERE id=$1 AND anonymized_at IS NULL",
    [id]
  );
  if (!r.rowCount) throw notFound('ליד לא נמצא או שכבר נמחק');
  await audit(req, 'privacy.anonymize', 'lead', id);
  res.json({ ok: true });
});

router.get('/retention', (_req, res) => res.json({ lead_months: LEAD_RETENTION_MONTHS, audit_months: 24, financial_years: 7 }));

router.post('/retention/run', async (req, res) => {
  const r = await runRetention();
  await audit(req, 'privacy.retention_run', null, null, r);
  res.json(r);
});

module.exports = router;
