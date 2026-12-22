// מחירון: מוצרים ועבודות לבחירה בהצעת מחיר.
// קריאה: כל משתמש מחובר שעורך הצעות. ניהול (הוספה, עריכה, מחיקה): מנהל ומשרד בלבד.
const express = require('express');
const { query } = require('../db');
const { requireRole } = require('../middleware/auth');
const { badRequest, notFound, requireFields, toInt } = require('../lib/http');
const { audit } = require('../lib/audit');

const router = express.Router();

const clean = (v, max) => String(v ?? '').trim().slice(0, max);

function parse(body, partial = false) {
  const out = {};
  if (!partial || body.category !== undefined) {
    out.category = clean(body.category, 60);
    if (!out.category) throw badRequest('יש לבחור קטגוריה');
  }
  if (!partial || body.name !== undefined) {
    out.name = clean(body.name, 200);
    if (!out.name) throw badRequest('יש להזין שם מוצר או עבודה');
  }
  if (!partial || body.unit !== undefined) out.unit = clean(body.unit, 20) || 'יחידה';
  if (!partial || body.unit_price !== undefined) {
    if (body.unit_price === null || body.unit_price === '' || body.unit_price === undefined) out.unit_price = null;
    else {
      const p = Number(body.unit_price);
      if (!Number.isFinite(p) || p < 0 || p > 10_000_000) throw badRequest('מחיר לא תקין');
      out.unit_price = Math.round(p * 100) / 100;
    }
  }
  if (body.is_active !== undefined) out.is_active = !!body.is_active;
  return out;
}

// ?all=1: גם פריטים מושבתים (למסך הניהול)
router.get('/', async (req, res) => {
  const all = req.query.all === '1' && ['admin', 'office'].includes(req.user.role);
  const { rows } = await query(
    `SELECT id, category, name, unit, unit_price, is_active, sort_order FROM products
      ${all ? '' : 'WHERE is_active'} ORDER BY category, sort_order, name`
  );
  res.json(rows);
});

router.post('/', requireRole('admin', 'office'), async (req, res) => {
  const p = parse(req.body || {});
  const { rows } = await query(
    `INSERT INTO products(category, name, unit, unit_price, sort_order)
     VALUES ($1,$2,$3,$4, COALESCE((SELECT MAX(sort_order)+1 FROM products WHERE category=$1), 1)) RETURNING *`,
    [p.category, p.name, p.unit, p.unit_price]
  );
  await audit(req, 'product.created', 'product', rows[0].id);
  res.status(201).json(rows[0]);
});

router.put('/:id', requireRole('admin', 'office'), async (req, res) => {
  const id = toInt(req.params.id);
  const p = parse(req.body || {}, true);
  const keys = Object.keys(p);
  if (!keys.length) throw badRequest('אין שינויים לשמירה');
  const sets = keys.map((k, i) => `${k}=$${i + 1}`).join(', '); // keys מתוך parse בלבד (רשימה סגורה)
  const { rows } = await query(`UPDATE products SET ${sets}, updated_at=now() WHERE id=$${keys.length + 1} RETURNING *`, [...keys.map((k) => p[k]), id]);
  if (!rows[0]) throw notFound('הפריט לא נמצא');
  await audit(req, 'product.updated', 'product', id, { keys });
  res.json(rows[0]);
});

// עדכון מחירים בבת אחת: [{ id, unit_price }]
router.put('/', requireRole('admin', 'office'), async (req, res) => {
  requireFields(req.body, ['prices']);
  if (!Array.isArray(req.body.prices) || req.body.prices.length > 1000) throw badRequest('רשימת מחירים לא תקינה');
  let n = 0;
  for (const it of req.body.prices) {
    const { unit_price } = parse({ unit_price: it.unit_price }, true);
    const r = await query('UPDATE products SET unit_price=$1, updated_at=now() WHERE id=$2', [unit_price, toInt(it.id)]);
    n += r.rowCount;
  }
  await audit(req, 'product.prices_updated', 'product', null, { count: n });
  res.json({ updated: n });
});

router.delete('/:id', requireRole('admin', 'office'), async (req, res) => {
  const id = toInt(req.params.id);
  const r = await query('DELETE FROM products WHERE id=$1', [id]);
  if (!r.rowCount) throw notFound('הפריט לא נמצא');
  await audit(req, 'product.deleted', 'product', id);
  res.status(204).end();
});

module.exports = router;
