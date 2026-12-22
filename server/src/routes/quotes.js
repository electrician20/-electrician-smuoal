const express = require('express');
const config = require('../config');
const { query, tx } = require('../db');
const { notFound, conflict, badRequest, requireFields, toInt, oneOf } = require('../lib/http');
const { nextQuoteNumber } = require('../lib/numbering');

const router = express.Router({ mergeParams: true });

const STATUSES = ['draft', 'sent', 'approved', 'rejected'];
// מעברי סטטוס מותרים
const TRANSITIONS = {
  draft: ['sent'],
  sent: ['approved', 'rejected'],
  approved: ['rejected'],
  rejected: ['approved'],
};

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

function validateItems(items) {
  if (!Array.isArray(items) || !items.length) throw badRequest('יש להוסיף לפחות שורה אחת להצעה');
  return items.map((it, i) => {
    if (!it || !String(it.description || '').trim()) throw badRequest(`חסר תיאור בשורה ${i + 1}`);
    const quantity = it.quantity === undefined || it.quantity === null || it.quantity === '' ? 1 : Number(it.quantity);
    const unitPrice = it.unit_price === undefined || it.unit_price === null || it.unit_price === '' ? 0 : Number(it.unit_price);
    if (!Number.isFinite(quantity) || quantity < 0) throw badRequest(`כמות לא תקינה בשורה ${i + 1}`);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) throw badRequest(`מחיר לא תקין בשורה ${i + 1}`);
    return { description: String(it.description).trim(), quantity, unit_price: unitPrice, sort_order: i };
  });
}

/** מעמ: vat = subtotal × VAT_RATE, total = subtotal + vat */
async function writeItemsAndTotals(c, quoteId, items) {
  await c.query('DELETE FROM quote_items WHERE quote_id=$1', [quoteId]);
  for (const it of items) {
    await c.query('INSERT INTO quote_items(quote_id,description,quantity,unit_price,sort_order) VALUES ($1,$2,$3,$4,$5)', [
      quoteId, it.description, it.quantity, it.unit_price, it.sort_order,
    ]);
  }
  const { rows } = await c.query('SELECT COALESCE(SUM(line_total),0) AS subtotal FROM quote_items WHERE quote_id=$1', [quoteId]);
  const subtotal = round2(rows[0].subtotal);
  const vat = round2(subtotal * config.vatRate);
  const total = round2(subtotal + vat);
  await c.query('UPDATE quotes SET subtotal=$1, vat=$2, total=$3, updated_at=now() WHERE id=$4', [subtotal, vat, total, quoteId]);
}

async function loadQuote(projectId, quoteId) {
  const { rows } = await query(
    `SELECT q.*, p.name AS project_name, p.address AS project_address,
            c.name AS customer_name, c.phone AS customer_phone, c.address AS customer_address, c.email AS customer_email
       FROM quotes q JOIN projects p ON p.id=q.project_id LEFT JOIN customers c ON c.id=p.customer_id
      WHERE q.id=$1 AND q.project_id=$2`,
    [quoteId, projectId]
  );
  if (!rows[0]) throw notFound('הצעת מחיר לא נמצאה');
  const items = await query('SELECT * FROM quote_items WHERE quote_id=$1 ORDER BY sort_order, id', [quoteId]);
  return { ...rows[0], items: items.rows, vat_rate: config.vatRate };
}

router.get('/', async (req, res) => {
  const { rows } = await query(
    `SELECT q.*, (SELECT COUNT(*) FROM quote_items qi WHERE qi.quote_id=q.id) AS items_count, u.full_name AS created_by_name
       FROM quotes q LEFT JOIN users u ON u.id=q.created_by WHERE q.project_id=$1 ORDER BY q.created_at DESC`,
    [req.projectId]
  );
  res.json(rows);
});

router.get('/:quoteId', async (req, res) => {
  res.json(await loadQuote(req.projectId, toInt(req.params.quoteId)));
});

router.post('/', async (req, res) => {
  const items = validateItems(req.body.items);
  const id = await tx(async (c) => {
    const number = await nextQuoteNumber(c);
    const { rows } = await c.query(
      `INSERT INTO quotes(project_id,quote_number,valid_until,notes,created_by) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
      [req.projectId, number, req.body.valid_until || null, req.body.notes || null, req.user.id]
    );
    await writeItemsAndTotals(c, rows[0].id, items);
    return rows[0].id;
  });
  res.status(201).json(await loadQuote(req.projectId, id));
});

// עריכה — רק בטיוטה. אחרי שליחה: 409 QUOTE_LOCKED (תיקון נעשה בהצעה חדשה)
router.put('/:quoteId', async (req, res) => {
  const quoteId = toInt(req.params.quoteId);
  await tx(async (c) => {
    const { rows } = await c.query('SELECT status FROM quotes WHERE id=$1 AND project_id=$2 FOR UPDATE', [quoteId, req.projectId]);
    if (!rows[0]) throw notFound('הצעת מחיר לא נמצאה');
    if (rows[0].status !== 'draft') {
      throw conflict('QUOTE_LOCKED', 'ההצעה כבר נשלחה ולכן נעולה לעריכה. לתיקון יש ליצור הצעה חדשה.');
    }
    if (req.body.items !== undefined) await writeItemsAndTotals(c, quoteId, validateItems(req.body.items));
    await c.query('UPDATE quotes SET valid_until=$1, notes=$2, updated_at=now() WHERE id=$3', [
      req.body.valid_until || null, req.body.notes || null, quoteId,
    ]);
  });
  res.json(await loadQuote(req.projectId, quoteId));
});

// שינוי סטטוס — מותר גם אחרי נעילה
router.patch('/:quoteId/status', async (req, res) => {
  requireFields(req.body, ['status']);
  oneOf(req.body.status, STATUSES, 'status');
  const quoteId = toInt(req.params.quoteId);
  await tx(async (c) => {
    const { rows } = await c.query('SELECT status FROM quotes WHERE id=$1 AND project_id=$2 FOR UPDATE', [quoteId, req.projectId]);
    if (!rows[0]) throw notFound('הצעת מחיר לא נמצאה');
    const from = rows[0].status;
    if (!TRANSITIONS[from]?.includes(req.body.status)) {
      throw conflict('INVALID_TRANSITION', 'מעבר סטטוס לא חוקי');
    }
    await c.query(
      `UPDATE quotes SET status=$1, sent_at = CASE WHEN $1='sent' THEN now() ELSE sent_at END, updated_at=now() WHERE id=$2`,
      [req.body.status, quoteId]
    );
    // עדכון הליד המקושר לפרויקט, אם קיים
    const leadStatus = { sent: 'quote_sent', approved: 'approved', rejected: 'rejected' }[req.body.status];
    if (leadStatus) {
      await c.query(
        `UPDATE leads SET status=$1, updated_at=now() WHERE project_id=$2 AND status NOT IN ('irrelevant')`,
        [leadStatus, req.projectId]
      );
    }
  });
  res.json(await loadQuote(req.projectId, quoteId));
});

// מחיקה — טיוטה בלבד
router.delete('/:quoteId', async (req, res) => {
  const quoteId = toInt(req.params.quoteId);
  const { rows } = await query('SELECT status FROM quotes WHERE id=$1 AND project_id=$2', [quoteId, req.projectId]);
  if (!rows[0]) throw notFound('הצעת מחיר לא נמצאה');
  if (rows[0].status !== 'draft') throw conflict('QUOTE_LOCKED', 'ניתן למחוק רק טיוטה');
  const used = await query('SELECT 1 FROM contracts WHERE quote_id=$1', [quoteId]);
  if (used.rowCount) throw conflict('QUOTE_IN_USE', 'ההצעה מקושרת לחוזה');
  await query('DELETE FROM quotes WHERE id=$1', [quoteId]);
  res.status(204).end();
});

module.exports = router;
