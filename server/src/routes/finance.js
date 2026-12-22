// כספים: סיכום הכנסות והוצאות, הוצאות ותשלומים לספקים, וניהול ספקים. מנהל ומשרד בלבד.
// הכנסות = תשלומי לקוחות (payments) שלא בוטלו. הוצאה לא נמחקת: מבוטלת בסימון ונשמרת 7 שנים.
const express = require('express');
const { query } = require('../db');
const { requireRole } = require('../middleware/auth');
const { badRequest, notFound, conflict, requireFields, toInt } = require('../lib/http');
const { audit } = require('../lib/audit');

const router = express.Router();
router.use(requireRole('admin', 'office'));

const CATEGORIES = ['materials', 'tools', 'vehicle', 'subcontractor', 'insurance', 'office', 'phone', 'salary', 'tax', 'other'];
const METHODS = ['cash', 'check', 'transfer', 'credit', 'bit', 'standing_order'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const text = (v, max) => {
  const s = String(v ?? '').trim();
  return s ? s.slice(0, max) : null;
};
const date = (v, field, required = false) => {
  if (v === undefined || v === null || v === '') {
    if (required) throw badRequest(`חסר תאריך (${field})`);
    return null;
  }
  if (!DATE_RE.test(String(v)) || Number.isNaN(Date.parse(v))) throw badRequest(`תאריך לא תקין (${field})`);
  return String(v);
};
const money = (v, field, { min = 0, allowZero = true } = {}) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || (!allowZero && n === 0) || n > 100_000_000) throw badRequest(`סכום לא תקין (${field})`);
  return Math.round(n * 100) / 100;
};
const optId = (v) => (v === undefined || v === null || v === '' ? null : toInt(v));

/** טווח תאריכים מהבקשה. ברירת מחדל: מתחילת השנה הנוכחית ועד היום */
function range(q) {
  const today = new Date().toISOString().slice(0, 10);
  const from = date(q.from, 'from') || `${today.slice(0, 4)}-01-01`;
  const to = date(q.to, 'to') || today;
  if (from > to) throw badRequest('תאריך ההתחלה מאוחר מתאריך הסיום');
  return { from, to };
}

/* ---------- סיכום ---------- */
router.get('/summary', async (req, res) => {
  const { from, to } = range(req.query);
  const [inc, exp, owed, months, byCat] = await Promise.all([
    query(`SELECT COALESCE(SUM(amount),0)::float AS total, COUNT(*)::int AS count
             FROM payments WHERE voided_at IS NULL AND paid_at BETWEEN $1 AND $2`, [from, to]),
    query(`SELECT COALESCE(SUM(amount),0)::float AS total, COALESCE(SUM(vat_amount),0)::float AS vat, COUNT(*)::int AS count
             FROM expenses WHERE voided_at IS NULL AND expense_date BETWEEN $1 AND $2`, [from, to]),
    // חוב פתוח לספקים: כל ההוצאות שלא שולמו, בלי קשר לטווח
    query(`SELECT COALESCE(SUM(amount),0)::float AS total, COUNT(*)::int AS count,
                  COUNT(*) FILTER (WHERE due_date < CURRENT_DATE)::int AS overdue
             FROM expenses WHERE voided_at IS NULL AND status='unpaid'`),
    query(`WITH m AS (SELECT generate_series(date_trunc('month', $1::date), date_trunc('month', $2::date), '1 month') AS month)
           SELECT to_char(m.month, 'YYYY-MM') AS month,
                  COALESCE((SELECT SUM(amount) FROM payments p WHERE p.voided_at IS NULL AND date_trunc('month', p.paid_at) = m.month AND p.paid_at BETWEEN $1 AND $2),0)::float AS income,
                  COALESCE((SELECT SUM(amount) FROM expenses e WHERE e.voided_at IS NULL AND date_trunc('month', e.expense_date) = m.month AND e.expense_date BETWEEN $1 AND $2),0)::float AS expenses
             FROM m ORDER BY m.month`, [from, to]),
    query(`SELECT category, SUM(amount)::float AS total, COUNT(*)::int AS count
             FROM expenses WHERE voided_at IS NULL AND expense_date BETWEEN $1 AND $2
            GROUP BY category ORDER BY total DESC`, [from, to]),
  ]);
  const income = inc.rows[0];
  const expenses = exp.rows[0];
  res.json({
    from, to,
    income: income.total, income_count: income.count,
    expenses: expenses.total, expenses_count: expenses.count, expenses_vat: expenses.vat,
    net: Math.round((income.total - expenses.total) * 100) / 100,
    owed_to_suppliers: owed.rows[0].total, owed_count: owed.rows[0].count, overdue_count: owed.rows[0].overdue,
    months: months.rows,
    by_category: byCat.rows,
  });
});

/* ---------- הכנסות (תשלומי לקוחות) ---------- */
router.get('/income', async (req, res) => {
  const { from, to } = range(req.query);
  const { rows } = await query(
    `SELECT pay.id, pay.amount, pay.paid_at, pay.method, pay.payment_type, pay.receipt_number,
            p.id AS project_id, p.name AS project_name, c.name AS customer_name
       FROM payments pay JOIN projects p ON p.id = pay.project_id LEFT JOIN customers c ON c.id = p.customer_id
      WHERE pay.voided_at IS NULL AND pay.paid_at BETWEEN $1 AND $2
      ORDER BY pay.paid_at DESC, pay.id DESC LIMIT 1000`,
    [from, to]
  );
  res.json(rows);
});

/* ---------- ספקים ---------- */
function parseSupplier(b) {
  const name = text(b.name, 120);
  if (!name) throw badRequest('יש להזין שם ספק');
  const email = text(b.email, 254);
  if (email && !EMAIL_RE.test(email)) throw badRequest('כתובת המייל של הספק אינה תקינה');
  return {
    name, email,
    business_id: text(b.business_id, 20),
    contact_name: text(b.contact_name, 120),
    phone: text(b.phone, 30),
    category: text(b.category, 60),
    notes: text(b.notes, 1000),
  };
}

router.get('/suppliers', async (req, res) => {
  const { rows } = await query(
    `SELECT s.*,
            COALESCE((SELECT SUM(amount) FROM expenses e WHERE e.supplier_id=s.id AND e.voided_at IS NULL AND e.status='unpaid'),0)::float AS balance_owed,
            COALESCE((SELECT SUM(amount) FROM expenses e WHERE e.supplier_id=s.id AND e.voided_at IS NULL),0)::float AS total_purchases,
            (SELECT MAX(expense_date) FROM expenses e WHERE e.supplier_id=s.id AND e.voided_at IS NULL) AS last_purchase
       FROM suppliers s ORDER BY s.is_active DESC, s.name`
  );
  res.json(rows);
});

router.post('/suppliers', async (req, res) => {
  const s = parseSupplier(req.body || {});
  const { rows } = await query(
    `INSERT INTO suppliers(name,business_id,contact_name,phone,email,category,notes)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [s.name, s.business_id, s.contact_name, s.phone, s.email, s.category, s.notes]
  );
  await audit(req, 'supplier.created', 'supplier', rows[0].id);
  res.status(201).json(rows[0]);
});

router.put('/suppliers/:id', async (req, res) => {
  const id = toInt(req.params.id);
  const s = parseSupplier(req.body || {});
  const active = req.body.is_active === undefined ? null : !!req.body.is_active;
  const { rows } = await query(
    `UPDATE suppliers SET name=$1, business_id=$2, contact_name=$3, phone=$4, email=$5, category=$6, notes=$7,
            is_active=COALESCE($8, is_active), updated_at=now() WHERE id=$9 RETURNING *`,
    [s.name, s.business_id, s.contact_name, s.phone, s.email, s.category, s.notes, active, id]
  );
  if (!rows[0]) throw notFound('הספק לא נמצא');
  await audit(req, 'supplier.updated', 'supplier', id);
  res.json(rows[0]);
});

/* ---------- הוצאות ותשלומים לספקים ---------- */
async function parseExpense(b) {
  if (!CATEGORIES.includes(b.category)) throw badRequest('יש לבחור סוג הוצאה');
  const description = text(b.description, 300);
  if (!description) throw badRequest('יש להזין תיאור להוצאה');
  const amount = money(b.amount, 'סכום', { allowZero: false });
  const vat = b.vat_amount === undefined || b.vat_amount === null || b.vat_amount === '' ? 0 : money(b.vat_amount, 'מע"מ');
  if (vat > amount) throw badRequest('המע"מ גדול מהסכום הכולל');
  const status = b.status === 'unpaid' ? 'unpaid' : 'paid';
  const method = b.method ? String(b.method) : null;
  if (method && !METHODS.includes(method)) throw badRequest('אמצעי תשלום לא מוכר');
  const e = {
    expense_date: date(b.expense_date, 'תאריך') || new Date().toISOString().slice(0, 10),
    supplier_id: optId(b.supplier_id),
    project_id: optId(b.project_id),
    category: b.category,
    description, amount, vat_amount: vat,
    invoice_number: text(b.invoice_number, 40),
    status,
    due_date: date(b.due_date, 'מועד תשלום'),
    paid_at: status === 'paid' ? date(b.paid_at, 'תאריך תשלום') || date(b.expense_date, 'תאריך') || new Date().toISOString().slice(0, 10) : null,
    method: status === 'paid' ? method : null,
    notes: text(b.notes, 1000),
  };
  if (e.supplier_id && !(await query('SELECT 1 FROM suppliers WHERE id=$1', [e.supplier_id])).rowCount) throw badRequest('הספק לא נמצא');
  if (e.project_id && !(await query('SELECT 1 FROM projects WHERE id=$1', [e.project_id])).rowCount) throw badRequest('הפרויקט לא נמצא');
  return e;
}

const EXPENSE_SELECT = `SELECT e.*, s.name AS supplier_name, p.name AS project_name, u.full_name AS created_by_name
  FROM expenses e LEFT JOIN suppliers s ON s.id=e.supplier_id LEFT JOIN projects p ON p.id=e.project_id
  LEFT JOIN users u ON u.id=e.created_by`;

router.get('/expenses', async (req, res) => {
  const unpaidOnly = req.query.status === 'unpaid';
  const where = [];
  const params = [];
  // כל תנאי מקבל פרמטר משלו ($n). שמות העמודות קבועים בקוד, ואין שרשור של קלט ל-SQL
  // חוב פתוח לספקים מוצג תמיד במלואו, גם אם ההוצאה מלפני הטווח
  if (!unpaidOnly) {
    const { from, to } = range(req.query);
    params.push(from, to);
    where.push(`e.expense_date BETWEEN $${params.length - 1} AND $${params.length}`);
  }
  const eq = (col, v) => { params.push(v); where.push(`${col} = $${params.length}`); };
  if (req.query.supplier_id) eq('e.supplier_id', toInt(req.query.supplier_id));
  if (req.query.project_id) eq('e.project_id', toInt(req.query.project_id));
  if (req.query.category && CATEGORIES.includes(req.query.category)) eq('e.category', req.query.category);
  if (req.query.status === 'unpaid' || req.query.status === 'paid') eq('e.status', req.query.status);
  if (req.query.voided !== '1') where.push('e.voided_at IS NULL');
  const order = unpaidOnly ? 'e.due_date NULLS LAST, e.expense_date' : 'e.expense_date DESC, e.id DESC';
  const { rows } = await query(`${EXPENSE_SELECT} WHERE ${where.join(' AND ') || 'TRUE'} ORDER BY ${order} LIMIT 1000`, params);
  res.json(rows);
});

router.post('/expenses', async (req, res) => {
  const e = await parseExpense(req.body || {});
  const { rows } = await query(
    `INSERT INTO expenses(expense_date,supplier_id,project_id,category,description,amount,vat_amount,invoice_number,status,due_date,paid_at,method,notes,created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
    [e.expense_date, e.supplier_id, e.project_id, e.category, e.description, e.amount, e.vat_amount, e.invoice_number,
      e.status, e.due_date, e.paid_at, e.method, e.notes, req.user.id]
  );
  await audit(req, 'expense.created', 'expense', rows[0].id, { amount: e.amount, status: e.status });
  res.status(201).json((await query(`${EXPENSE_SELECT} WHERE e.id=$1`, [rows[0].id])).rows[0]);
});

async function loadOpen(id) {
  const { rows } = await query('SELECT id, voided_at, status FROM expenses WHERE id=$1', [id]);
  if (!rows[0]) throw notFound('ההוצאה לא נמצאה');
  if (rows[0].voided_at) throw conflict('EXPENSE_VOIDED', 'ההוצאה בוטלה ולא ניתן לשנות אותה');
  return rows[0];
}

router.put('/expenses/:id', async (req, res) => {
  const id = toInt(req.params.id);
  await loadOpen(id);
  const e = await parseExpense(req.body || {});
  await query(
    `UPDATE expenses SET expense_date=$1, supplier_id=$2, project_id=$3, category=$4, description=$5, amount=$6, vat_amount=$7,
            invoice_number=$8, status=$9, due_date=$10, paid_at=$11, method=$12, notes=$13, updated_at=now() WHERE id=$14`,
    [e.expense_date, e.supplier_id, e.project_id, e.category, e.description, e.amount, e.vat_amount, e.invoice_number,
      e.status, e.due_date, e.paid_at, e.method, e.notes, id]
  );
  await audit(req, 'expense.updated', 'expense', id, { amount: e.amount, status: e.status });
  res.json((await query(`${EXPENSE_SELECT} WHERE e.id=$1`, [id])).rows[0]);
});

// סימון חוב לספק כשולם
router.post('/expenses/:id/pay', async (req, res) => {
  const id = toInt(req.params.id);
  const cur = await loadOpen(id);
  if (cur.status === 'paid') throw conflict('ALREADY_PAID', 'ההוצאה כבר מסומנת כשולמה');
  const paidAt = date(req.body.paid_at, 'תאריך תשלום') || new Date().toISOString().slice(0, 10);
  const method = req.body.method ? String(req.body.method) : null;
  if (method && !METHODS.includes(method)) throw badRequest('אמצעי תשלום לא מוכר');
  await query("UPDATE expenses SET status='paid', paid_at=$1, method=$2, updated_at=now() WHERE id=$3", [paidAt, method, id]);
  await audit(req, 'expense.paid', 'expense', id, { paid_at: paidAt });
  res.json((await query(`${EXPENSE_SELECT} WHERE e.id=$1`, [id])).rows[0]);
});

// ביטול (במקום מחיקה): נשאר ברשומות עם סיבה
router.post('/expenses/:id/void', async (req, res) => {
  requireFields(req.body, ['reason']);
  const id = toInt(req.params.id);
  await loadOpen(id);
  const reason = text(req.body.reason, 300);
  if (!reason) throw badRequest('יש לציין סיבת ביטול');
  await query('UPDATE expenses SET voided_at=now(), void_reason=$1, updated_at=now() WHERE id=$2', [reason, id]);
  await audit(req, 'expense.voided', 'expense', id);
  res.json((await query(`${EXPENSE_SELECT} WHERE e.id=$1`, [id])).rows[0]);
});

module.exports = { router, CATEGORIES };
