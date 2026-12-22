// ייצוא לאקסל של הרשימות במערכת. מנהל ומשרד בלבד, וכל ייצוא נרשם ביומן (P11).
// הקובץ מכיל מידע אישי: מוצגת אזהרה בממשק, והייצוא לא נשמר בשרת.
const express = require('express');
const { query } = require('../db');
const { requireRole } = require('../middleware/auth');
const { audit } = require('../lib/audit');
const { sendXlsx } = require('../lib/xlsx');

const router = express.Router();
router.use(requireRole('admin', 'office'));

const LEAD_STATUS = { new: 'חדש', in_progress: 'בטיפול', quote_sent: 'הצעה נשלחה', approved: 'אושר', rejected: 'נדחה', irrelevant: 'לא רלוונטי' };
const LEAD_SOURCE = { phone: 'טלפון', referral: 'המלצה', website: 'אתר', whatsapp: 'וואטסאפ', returning: 'לקוח חוזר', other: 'אחר' };
const PROJECT_STATUS = { planning: 'בתכנון', active: 'פעיל', on_hold: 'מושהה', completed: 'הושלם', cancelled: 'בוטל' };
const PAYMENT_TYPE = { advance: 'מקדמה', milestone: 'תשלום שלב', final: 'תשלום סופי', other: 'אחר' };
const PAYMENT_METHOD = { cash: 'מזומן', check: "צ'ק", transfer: 'העברה בנקאית', credit: 'אשראי', bit: 'ביט' };
const label = (map, key) => (v) => map[v[key]] || v[key];

const stamp = () => new Date().toISOString().slice(0, 10);

async function done(req, res, entity, filename, sheets) {
  await audit(req, 'data.export', entity, null, { rows: sheets.reduce((n, s) => n + s.rows.length, 0) });
  sendXlsx(res, `${filename}-${stamp()}.xlsx`, sheets);
}

router.get('/customers', async (req, res) => {
  const { rows } = await query(
    `SELECT c.*, (SELECT COUNT(*) FROM projects p WHERE p.customer_id=c.id)::int AS projects_count
       FROM customers c WHERE c.anonymized_at IS NULL ORDER BY c.name`
  );
  await done(req, res, 'customers', 'לקוחות', [{
    name: 'לקוחות',
    rows,
    columns: [
      { header: 'שם', key: 'name', width: 26 },
      { header: 'טלפון', key: 'phone', width: 15 },
      { header: 'מייל', key: 'email', width: 28 },
      { header: 'כתובת', key: 'address', width: 32 },
      { header: 'מספר פרויקטים', key: 'projects_count', type: 'number', width: 14 },
      { header: 'הערות', key: 'notes', width: 40 },
      { header: 'לקוח מאז', key: 'created_at', type: 'date', width: 13 },
    ],
  }]);
});

router.get('/leads', async (req, res) => {
  const { rows } = await query(
    `SELECT l.*, u.full_name AS assigned_name FROM leads l LEFT JOIN users u ON u.id=l.assigned_to
      WHERE l.anonymized_at IS NULL ORDER BY l.created_at DESC`
  );
  await done(req, res, 'leads', 'לידים', [{
    name: 'לידים',
    rows,
    columns: [
      { header: 'שם', key: 'name', width: 24 },
      { header: 'טלפון', key: 'phone', width: 15 },
      { header: 'כתובת', key: 'address', width: 30 },
      { header: 'סוג עבודה', key: 'work_type', width: 20 },
      { header: 'מקור', value: label(LEAD_SOURCE, 'source'), width: 12 },
      { header: 'סטטוס', value: label(LEAD_STATUS, 'status'), width: 13 },
      { header: 'מעקב הבא', key: 'next_followup_at', type: 'datetime', width: 17 },
      { header: 'אחראי', key: 'assigned_name', width: 18 },
      { header: 'הערות', key: 'notes', width: 40 },
      { header: 'נוצר', key: 'created_at', type: 'date', width: 13 },
    ],
  }]);
});

router.get('/projects', async (req, res) => {
  const { rows } = await query(
    `SELECT p.*, c.name AS customer_name, c.phone AS customer_phone,
            COALESCE((SELECT SUM(amount) FROM payments pm WHERE pm.project_id=p.id AND pm.voided_at IS NULL),0) AS paid_amount
       FROM projects p LEFT JOIN customers c ON c.id=p.customer_id ORDER BY p.created_at DESC`
  );
  await done(req, res, 'projects', 'פרויקטים', [{
    name: 'פרויקטים',
    rows,
    columns: [
      { header: 'פרויקט', key: 'name', width: 28 },
      { header: 'לקוח', key: 'customer_name', width: 22 },
      { header: 'טלפון לקוח', key: 'customer_phone', width: 15 },
      { header: 'כתובת', key: 'address', width: 30 },
      { header: 'סוג עבודה', key: 'work_type', width: 18 },
      { header: 'סטטוס', value: label(PROJECT_STATUS, 'status'), width: 11 },
      { header: 'התקדמות %', key: 'progress', type: 'number', width: 11 },
      { header: 'סכום חוזה', key: 'contract_amount', type: 'money', width: 15 },
      { header: 'שולם', key: 'paid_amount', type: 'money', width: 15 },
      { header: 'יתרה', value: (p) => (p.contract_amount === null ? null : Number(p.contract_amount) - Number(p.paid_amount)), type: 'money', width: 15 },
      { header: 'התחלה', key: 'start_date', type: 'date', width: 12 },
      { header: 'סיום', key: 'end_date', type: 'date', width: 12 },
    ],
  }]);
});

router.get('/payments', async (req, res) => {
  const { rows } = await query(
    `SELECT pm.*, p.name AS project_name, c.name AS customer_name
       FROM payments pm JOIN projects p ON p.id=pm.project_id LEFT JOIN customers c ON c.id=p.customer_id
      ORDER BY pm.paid_at DESC, pm.id DESC`
  );
  await done(req, res, 'payments', 'תשלומים', [{
    name: 'תשלומים',
    rows,
    columns: [
      { header: 'תאריך', key: 'paid_at', type: 'date', width: 12 },
      { header: 'מספר אישור', key: 'receipt_number', width: 15 },
      { header: 'לקוח', key: 'customer_name', width: 22 },
      { header: 'פרויקט', key: 'project_name', width: 26 },
      { header: 'סוג', value: label(PAYMENT_TYPE, 'payment_type'), width: 13 },
      { header: 'אמצעי', value: label(PAYMENT_METHOD, 'method'), width: 13 },
      { header: 'סכום', key: 'amount', type: 'money', width: 15 },
      { header: 'בוטל', value: (p) => (p.voided_at ? `כן: ${p.void_reason || ''}` : ''), width: 20 },
      { header: 'הערות', key: 'notes', width: 30 },
    ],
  }]);
});

const EXPENSE_CATEGORY = { materials: 'חומרים', tools: 'כלים וציוד', vehicle: 'רכב ודלק', subcontractor: 'קבלני משנה', insurance: 'ביטוח', office: 'משרד', phone: 'טלפון ותקשורת', salary: 'שכר', tax: 'מסים ואגרות', other: 'אחר' };
const EXPENSE_METHOD = { ...PAYMENT_METHOD, standing_order: 'הוראת קבע' };

// הוצאות ותשלומים לספקים, בטווח תאריכים (ברירת מחדל: השנה הנוכחית)
router.get('/expenses', async (req, res) => {
  const re = /^d{4}-d{2}-d{2}$/;
  const year = new Date().getFullYear();
  const from = re.test(String(req.query.from || '')) ? req.query.from : `${year}-01-01`;
  const to = re.test(String(req.query.to || '')) ? req.query.to : new Date().toISOString().slice(0, 10);
  const { rows } = await query(
    `SELECT e.*, s.name AS supplier_name, s.business_id AS supplier_business_id, p.name AS project_name
       FROM expenses e LEFT JOIN suppliers s ON s.id=e.supplier_id LEFT JOIN projects p ON p.id=e.project_id
      WHERE e.voided_at IS NULL AND e.expense_date BETWEEN $1 AND $2 ORDER BY e.expense_date, e.id`,
    [from, to]
  );
  const suppliers = await query(
    `SELECT s.name, s.business_id, s.phone,
            COALESCE(SUM(e.amount) FILTER (WHERE e.status='unpaid'),0)::float AS owed,
            COALESCE(SUM(e.amount),0)::float AS total
       FROM suppliers s LEFT JOIN expenses e ON e.supplier_id=s.id AND e.voided_at IS NULL
      GROUP BY s.id ORDER BY s.name`
  );
  await done(req, res, 'expenses', 'הוצאות', [
    {
      name: 'הוצאות',
      rows: rows.map((r) => ({ ...r, net: Math.round((r.amount - r.vat_amount) * 100) / 100 })),
      columns: [
        { header: 'תאריך', key: 'expense_date', type: 'date', width: 12 },
        { header: 'ספק', key: 'supplier_name', width: 24 },
        { header: 'ח.פ. ספק', key: 'supplier_business_id', width: 12 },
        { header: 'סוג', key: 'category', value: label(EXPENSE_CATEGORY, 'category'), width: 14 },
        { header: 'תיאור', key: 'description', width: 34 },
        { header: 'פרויקט', key: 'project_name', width: 22 },
        { header: 'מספר חשבונית', key: 'invoice_number', width: 14 },
        { header: 'לפני מע"מ', key: 'net', type: 'number', width: 12 },
        { header: 'מע"מ', key: 'vat_amount', type: 'number', width: 10 },
        { header: 'סה"כ', key: 'amount', type: 'number', width: 12 },
        { header: 'סטטוס', key: 'status', value: (r) => (r.status === 'paid' ? 'שולם' : 'לא שולם'), width: 10 },
        { header: 'מועד תשלום', key: 'due_date', type: 'date', width: 12 },
        { header: 'שולם בתאריך', key: 'paid_at', type: 'date', width: 12 },
        { header: 'אמצעי תשלום', key: 'method', value: label(EXPENSE_METHOD, 'method'), width: 14 },
      ],
    },
    {
      name: 'ספקים',
      rows: suppliers.rows,
      columns: [
        { header: 'ספק', key: 'name', width: 26 },
        { header: 'ח.פ.', key: 'business_id', width: 12 },
        { header: 'טלפון', key: 'phone', width: 14 },
        { header: 'סה"כ רכישות', key: 'total', type: 'number', width: 14 },
        { header: 'יתרה לתשלום', key: 'owed', type: 'number', width: 14 },
      ],
    },
  ]);
});

module.exports = router;
