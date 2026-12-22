const express = require('express');
const { query, tx } = require('../db');
const { requireRole, projectScope } = require('../middleware/auth');
const { notFound, conflict, requireFields, toInt, pick, buildUpdate } = require('../lib/http');

const router = express.Router();
router.use(requireRole('admin', 'office'));

const FIELDS = ['name', 'phone', 'address', 'email', 'notes'];

// רשימה + חיפוש (?q=)
router.get('/', async (req, res) => {
  const q = (req.query.q || '').toString().trim();
  const params = [];
  let where = 'TRUE';
  if (q) {
    params.push(`%${q}%`);
    where = '(c.name ILIKE $1 OR c.phone ILIKE $1 OR c.address ILIKE $1 OR c.email ILIKE $1)';
  }
  const { rows } = await query(
    `SELECT c.*, (SELECT COUNT(*) FROM projects p WHERE p.customer_id=c.id) AS projects_count
       FROM customers c WHERE ${where} ORDER BY c.created_at DESC LIMIT 500`,
    params
  );
  res.json(rows);
});

router.get('/:customerId', async (req, res) => {
  const id = toInt(req.params.customerId);
  const { rows } = await query('SELECT * FROM customers WHERE id=$1', [id]);
  if (!rows[0]) throw notFound('לקוח לא נמצא');
  const scope = projectScope(req.user, 'p', 2);
  const projects = await query(
    `SELECT p.id, p.name, p.status, p.progress, p.contract_amount, p.start_date, p.end_date
       FROM projects p WHERE p.customer_id=$1 AND ${scope.sql} ORDER BY p.created_at DESC`,
    [id, ...scope.params]
  );
  const leads = await query('SELECT id, name, status, work_type, created_at FROM leads WHERE customer_id=$1 ORDER BY created_at DESC', [id]);
  res.json({ ...rows[0], projects: projects.rows, leads: leads.rows });
});

router.post('/', async (req, res) => {
  requireFields(req.body, ['name']);
  const f = pick(req.body, FIELDS);
  const { rows } = await query(
    'INSERT INTO customers(name,phone,address,email,notes,created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING *',
    [f.name, f.phone ?? null, f.address ?? null, f.email ?? null, f.notes ?? null, req.user.id]
  );
  res.status(201).json(rows[0]);
});

router.put('/:customerId', async (req, res) => {
  const id = toInt(req.params.customerId);
  const f = pick(req.body, FIELDS);
  if (f.name !== undefined) requireFields(f, ['name']);
  f.updated_at = new Date();
  const upd = buildUpdate('customers', f, 'id=$1', [id]);
  const { rows } = await query(upd.text, upd.params);
  if (!rows[0]) throw notFound('לקוח לא נמצא');
  res.json(rows[0]);
});

// מחיקת לקוח: רק אם אין לו פרויקטים. לקוח עם פרויקטים (ואולי מסמכים כספיים) נמחק דרך "מחיקת פרטים" (התממה)
router.delete('/:customerId', async (req, res) => {
  const id = toInt(req.params.customerId);
  await tx(async (c) => {
    const { rows } = await c.query(
      'SELECT id, (SELECT COUNT(*) FROM projects p WHERE p.customer_id=c.id)::int AS projects FROM customers c WHERE id=$1 FOR UPDATE',
      [id]
    );
    if (!rows[0]) throw notFound('לקוח לא נמצא');
    if (rows[0].projects > 0) {
      throw conflict('CUSTOMER_HAS_PROJECTS', 'ללקוח יש פרויקטים. מחקו קודם את הפרויקטים, או השתמשו ב"מחיקת פרטים" בכרטיס הלקוח (שומרת רק מה שחובה לפי דין).');
    }
    // הלידים של הלקוח הם אותו אדם, ולכן נמחקים יחד איתו
    await c.query('DELETE FROM leads WHERE customer_id=$1 AND project_id IS NULL', [id]);
    await c.query('UPDATE leads SET customer_id=NULL WHERE customer_id=$1', [id]);
    await c.query('DELETE FROM customers WHERE id=$1', [id]);
  });
  res.status(204).end();
});

module.exports = router;
