const express = require('express');
const { query, tx } = require('../db');
const { projectScope } = require('../middleware/auth');
const { notFound, conflict, badRequest, requireFields, toInt, pick, buildUpdate, oneOf } = require('../lib/http');
const { nextReceiptNumber } = require('../lib/numbering');

const router = express.Router({ mergeParams: true });

const TYPES = ['advance', 'milestone', 'final', 'other'];
const METHODS = ['cash', 'check', 'transfer', 'credit', 'bit'];
const receiptUrl = (projectId, id) => `/print/receipt/${projectId}/${id}`;

function validateAmount(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) throw badRequest('סכום התשלום חייב להיות גדול מאפס');
  return Math.round(n * 100) / 100;
}

async function issueReceipt(c, projectId, paymentId) {
  const number = await nextReceiptNumber(c);
  const { rows } = await c.query('UPDATE payments SET receipt_number=$1, receipt_url=$2 WHERE id=$3 RETURNING *', [
    number, receiptUrl(projectId, paymentId), paymentId,
  ]);
  return rows[0];
}

router.get('/', async (req, res) => {
  const list = await query(
    `SELECT pm.*, u.full_name AS created_by_name FROM payments pm LEFT JOIN users u ON u.id=pm.created_by
      WHERE pm.project_id=$1 ORDER BY pm.paid_at DESC, pm.id DESC`,
    [req.projectId]
  );
  const sum = await query(
    `SELECT p.contract_amount,
            COALESCE((SELECT SUM(amount) FROM payments WHERE project_id=p.id AND voided_at IS NULL),0) AS paid
       FROM projects p WHERE p.id=$1`,
    [req.projectId]
  );
  const s = sum.rows[0];
  res.json({
    payments: list.rows,
    summary: { contract_amount: s.contract_amount, paid: s.paid, balance: s.contract_amount === null ? null : s.contract_amount - s.paid },
  });
});

router.get('/:paymentId', async (req, res) => {
  const { rows } = await query(
    `SELECT pm.*, p.name AS project_name, p.address AS project_address,
            c.name AS customer_name, c.phone AS customer_phone, c.address AS customer_address, u.full_name AS created_by_name
       FROM payments pm JOIN projects p ON p.id=pm.project_id LEFT JOIN customers c ON c.id=p.customer_id
       LEFT JOIN users u ON u.id=pm.created_by
      WHERE pm.id=$1 AND pm.project_id=$2`,
    [toInt(req.params.paymentId), req.projectId]
  );
  if (!rows[0]) throw notFound('תשלום לא נמצא');
  res.json(rows[0]);
});

router.post('/', async (req, res) => {
  requireFields(req.body, ['amount']);
  const amount = validateAmount(req.body.amount);
  oneOf(req.body.payment_type, TYPES, 'payment_type');
  oneOf(req.body.method, METHODS, 'method');
  const payment = await tx(async (c) => {
    const { rows } = await c.query(
      `INSERT INTO payments(project_id,amount,payment_type,method,paid_at,notes,created_by)
       VALUES ($1,$2,$3,$4,COALESCE($5::date, CURRENT_DATE),$6,$7) RETURNING *`,
      [req.projectId, amount, req.body.payment_type || 'milestone', req.body.method || 'transfer',
       req.body.paid_at || null, req.body.notes || null, req.user.id]
    );
    if (req.body.issue_receipt) return issueReceipt(c, req.projectId, rows[0].id);
    return rows[0];
  });
  res.status(201).json(payment);
});

// עריכה — רק לתשלום ללא קבלה ושלא בוטל
router.put('/:paymentId', async (req, res) => {
  const id = toInt(req.params.paymentId);
  const { rows } = await query('SELECT receipt_number, voided_at FROM payments WHERE id=$1 AND project_id=$2', [id, req.projectId]);
  if (!rows[0]) throw notFound('תשלום לא נמצא');
  if (rows[0].voided_at) throw conflict('PAYMENT_VOIDED', 'התשלום בוטל ואינו ניתן לעריכה');
  if (rows[0].receipt_number) throw conflict('RECEIPT_ISSUED', 'הונפקה קבלה לתשלום זה ולכן אינו ניתן לעריכה');
  const f = pick(req.body, ['amount', 'payment_type', 'method', 'paid_at', 'notes']);
  if (f.amount !== undefined) f.amount = validateAmount(f.amount);
  oneOf(f.payment_type, TYPES, 'payment_type');
  oneOf(f.method, METHODS, 'method');
  const upd = buildUpdate('payments', f, 'id=$1', [id]);
  if (!upd) throw badRequest('אין שדות לעדכון');
  const r = await query(upd.text, upd.params);
  res.json(r.rows[0]);
});

// הנפקת קבלה — פעולה בלתי הפיכה
router.post('/:paymentId/receipt', async (req, res) => {
  const id = toInt(req.params.paymentId);
  const payment = await tx(async (c) => {
    const { rows } = await c.query('SELECT receipt_number, voided_at FROM payments WHERE id=$1 AND project_id=$2 FOR UPDATE', [id, req.projectId]);
    if (!rows[0]) throw notFound('תשלום לא נמצא');
    if (rows[0].voided_at) throw conflict('PAYMENT_VOIDED', 'לא ניתן להנפיק קבלה לתשלום מבוטל');
    if (rows[0].receipt_number) throw conflict('RECEIPT_ISSUED', 'כבר הונפקה קבלה לתשלום זה');
    return issueReceipt(c, req.projectId, id);
  });
  res.json(payment);
});

// ביטול תשלום — סימון voided_at, ללא מחיקה פיזית
router.post('/:paymentId/void', async (req, res) => {
  const id = toInt(req.params.paymentId);
  const { rows } = await query(
    'UPDATE payments SET voided_at=now(), void_reason=$1 WHERE id=$2 AND project_id=$3 AND voided_at IS NULL RETURNING *',
    [req.body?.reason || null, id, req.projectId]
  );
  if (!rows[0]) throw conflict('PAYMENT_VOIDED', 'התשלום לא נמצא או שכבר בוטל');
  res.json(rows[0]);
});

// יתרות פתוחות בכל הפרויקטים (לשימוש n8n). נרשם ב-index.js
async function outstanding(req, res) {
  const scope = req.user.isApiKey ? { sql: 'TRUE', params: [] } : projectScope(req.user, 'p', 1);
  const { rows } = await query(
    `SELECT * FROM (
       SELECT p.id AS project_id, p.name AS project_name, p.status, c.name AS customer_name, c.phone AS customer_phone,
              p.contract_amount,
              COALESCE((SELECT SUM(amount) FROM payments pm WHERE pm.project_id=p.id AND pm.voided_at IS NULL),0) AS paid,
              (SELECT MAX(paid_at) FROM payments pm WHERE pm.project_id=p.id AND pm.voided_at IS NULL) AS last_payment_at
         FROM projects p LEFT JOIN customers c ON c.id=p.customer_id
        WHERE p.contract_amount IS NOT NULL AND p.status <> 'cancelled' AND ${scope.sql}
     ) t
     WHERE t.contract_amount - t.paid > 0
     ORDER BY (t.contract_amount - t.paid) DESC`,
    scope.params
  );
  const items = rows.map((r) => ({ ...r, balance: Math.round((r.contract_amount - r.paid) * 100) / 100 }));
  res.json({ total_outstanding: items.reduce((s, r) => s + r.balance, 0), items });
}

module.exports = { router, outstanding };
