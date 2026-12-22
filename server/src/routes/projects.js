const express = require('express');
const { query, tx } = require('../db');
const { requireRole, canAccessProject, projectScope } = require('../middleware/auth');
const { notFound, conflict, badRequest, requireFields, toInt, pick, buildUpdate, oneOf } = require('../lib/http');
const { removeProjectDir } = require('../lib/storage');

const router = express.Router();

const STATUSES = ['planning', 'active', 'on_hold', 'completed', 'cancelled'];
const FIELDS = ['customer_id', 'name', 'address', 'work_type', 'contract_amount', 'start_date', 'end_date', 'status', 'progress', 'notes'];

// רשימת פרויקטים — מנהל רואה הכול, אחרים רק פרויקטים שהוקצו להם
router.get('/', async (req, res) => {
  const scope = projectScope(req.user, 'p', 1);
  const params = [...scope.params];
  const where = [scope.sql];
  if (req.query.status) {
    params.push(String(req.query.status).split(','));
    where.push(`p.status = ANY($${params.length})`);
  }
  if (req.query.q) {
    params.push(`%${String(req.query.q).trim()}%`);
    where.push(`(p.name ILIKE $${params.length} OR p.address ILIKE $${params.length} OR c.name ILIKE $${params.length})`);
  }
  const { rows } = await query(
    `SELECT p.*, c.name AS customer_name, c.phone AS customer_phone,
            COALESCE((SELECT SUM(amount) FROM payments pm WHERE pm.project_id=p.id AND pm.voided_at IS NULL),0) AS paid_amount
       FROM projects p LEFT JOIN customers c ON c.id=p.customer_id
      WHERE ${where.join(' AND ')}
      ORDER BY CASE p.status WHEN 'active' THEN 0 WHEN 'planning' THEN 1 WHEN 'on_hold' THEN 2 ELSE 3 END, p.created_at DESC`,
    params
  );
  res.json(rows);
});

router.post('/', requireRole('admin', 'office'), async (req, res) => {
  requireFields(req.body, ['name']);
  const f = pick(req.body, FIELDS);
  oneOf(f.status ?? undefined, STATUSES, 'status');
  const project = await tx(async (c) => {
    const { rows } = await c.query(
      `INSERT INTO projects(customer_id,name,address,work_type,contract_amount,start_date,end_date,status,progress,notes,created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [f.customer_id ?? null, f.name, f.address ?? null, f.work_type ?? null, f.contract_amount ?? null, f.start_date ?? null,
       f.end_date ?? null, f.status || 'planning', f.progress ?? 0, f.notes ?? null, req.user.id]
    );
    await c.query('INSERT INTO project_assignments(project_id,user_id) VALUES ($1,$2)', [rows[0].id, req.user.id]);
    return rows[0];
  });
  res.status(201).json(project);
});

// כל מה שמתחת ל-/:projectId דורש שיוך לפרויקט
router.use('/:projectId', canAccessProject);

router.get('/:projectId', async (req, res) => {
  const id = req.projectId;
  const { rows } = await query(
    `SELECT p.*, c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email, c.address AS customer_address,
            COALESCE((SELECT SUM(amount) FROM payments pm WHERE pm.project_id=p.id AND pm.voided_at IS NULL),0) AS paid_amount,
            EXISTS (SELECT 1 FROM quotes q WHERE q.project_id=p.id AND q.status IN ('sent','approved')) AS has_sent_quote,
            EXISTS (SELECT 1 FROM quotes q WHERE q.project_id=p.id AND q.status='approved') AS has_approved_quote,
            EXISTS (SELECT 1 FROM contracts ct WHERE ct.project_id=p.id AND ct.status='signed') AS has_signed_contract,
            (SELECT MAX(report_date) FROM progress_reports pr WHERE pr.project_id=p.id) AS last_report_date,
            (SELECT COUNT(*) FROM work_orders w WHERE w.project_id=p.id AND w.status IN ('open','in_progress')) AS open_work_orders,
            (SELECT l.id FROM leads l WHERE l.project_id=p.id LIMIT 1) AS lead_id
       FROM projects p LEFT JOIN customers c ON c.id=p.customer_id WHERE p.id=$1`,
    [id]
  );
  const team = await query(
    `SELECT u.id, u.full_name, u.phone, r.name AS role, r.label AS role_label, pa.assigned_at
       FROM project_assignments pa JOIN users u ON u.id=pa.user_id JOIN roles r ON r.id=u.role_id
      WHERE pa.project_id=$1 ORDER BY pa.assigned_at`,
    [id]
  );
  res.json({ ...rows[0], team: team.rows });
});

// כל מי שמשויך לפרויקט רשאי לערוך אותו
router.put('/:projectId', async (req, res) => {
  const f = pick(req.body, FIELDS);
  oneOf(f.status ?? undefined, STATUSES, 'status');
  if (f.name !== undefined) requireFields(f, ['name']);
  if (f.progress !== undefined && f.progress !== null) {
    const p = Number(f.progress);
    if (!Number.isInteger(p) || p < 0 || p > 100) throw badRequest('התקדמות חייבת להיות בין 0 ל-100');
  }
  f.updated_at = new Date();
  const upd = buildUpdate('projects', f, 'id=$1', [req.projectId]);
  const { rows } = await query(upd.text, upd.params);
  res.json(rows[0]);
});

// שיוך משתתף לפרויקט
router.post('/:projectId/assign', requireRole('admin', 'office'), async (req, res) => {
  requireFields(req.body, ['user_id']);
  const userId = toInt(req.body.user_id);
  const u = await query('SELECT id FROM users WHERE id=$1 AND is_active', [userId]);
  if (!u.rowCount) throw notFound('משתמש לא נמצא או אינו פעיל');
  await query('INSERT INTO project_assignments(project_id,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.projectId, userId]);
  res.status(201).json({ ok: true });
});

router.delete('/:projectId/assign/:userId', requireRole('admin', 'office'), async (req, res) => {
  await query('DELETE FROM project_assignments WHERE project_id=$1 AND user_id=$2', [req.projectId, toInt(req.params.userId)]);
  res.status(204).end();
});

// מחיקת פרויקט — מנהל בלבד, ורק אם אין בו תשלומים או חוזה חתום. מוחק גם את הקבצים מהדיסק.
router.delete('/:projectId', requireRole('admin'), async (req, res) => {
  const id = req.projectId;
  await tx(async (c) => {
    const blockers = await c.query(
      `SELECT (SELECT COUNT(*) FROM payments WHERE project_id=$1) AS payments,
              (SELECT COUNT(*) FROM contracts WHERE project_id=$1 AND status='signed') AS signed`,
      [id]
    );
    const b = blockers.rows[0];
    if (b.payments > 0 || b.signed > 0) {
      throw conflict('PROJECT_HAS_RECORDS', 'לא ניתן למחוק פרויקט שיש בו תשלומים או חוזה חתום. ניתן לשנות את הסטטוס ל"בוטל".');
    }
    await c.query('UPDATE leads SET project_id=NULL WHERE project_id=$1', [id]);
    await c.query('DELETE FROM projects WHERE id=$1', [id]);
  });
  await removeProjectDir(id);
  res.status(204).end();
});

router.use('/:projectId/quotes', require('./quotes'));
router.use('/:projectId/contracts', require('./contracts'));
router.use('/:projectId/payments', require('./payments').router);
router.use('/:projectId/documents', require('./documents'));
router.use('/:projectId/work-orders', require('./workOrders'));
router.use('/:projectId/progress-reports', require('./progressReports'));

module.exports = router;
