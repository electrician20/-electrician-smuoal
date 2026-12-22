const express = require('express');
const { query } = require('../db');
const { notFound, requireFields, toInt, pick, buildUpdate, oneOf, badRequest } = require('../lib/http');
const { requireRole } = require('../middleware/auth');

const router = express.Router({ mergeParams: true });
const STATUSES = ['open', 'in_progress', 'done', 'cancelled'];

async function assertAssignee(projectId, userId) {
  if (!userId) return;
  const { rowCount } = await query('SELECT 1 FROM project_assignments WHERE project_id=$1 AND user_id=$2', [projectId, userId]);
  if (!rowCount) throw badRequest('ניתן להקצות פקודת עבודה רק למשתתף בפרויקט');
}

router.get('/', async (req, res) => {
  const { rows } = await query(
    `SELECT w.*, u.full_name AS assigned_name, cb.full_name AS created_by_name
       FROM work_orders w LEFT JOIN users u ON u.id=w.assigned_to LEFT JOIN users cb ON cb.id=w.created_by
      WHERE w.project_id=$1
      ORDER BY CASE w.status WHEN 'open' THEN 0 WHEN 'in_progress' THEN 1 ELSE 2 END, w.scheduled_date NULLS LAST, w.id`,
    [req.projectId]
  );
  res.json(rows);
});

router.post('/', async (req, res) => {
  requireFields(req.body, ['title']);
  const f = pick(req.body, ['title', 'description', 'assigned_to', 'scheduled_date']);
  await assertAssignee(req.projectId, f.assigned_to);
  const { rows } = await query(
    `INSERT INTO work_orders(project_id,title,description,assigned_to,scheduled_date,created_by)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [req.projectId, f.title, f.description ?? null, f.assigned_to ?? null, f.scheduled_date ?? null, req.user.id]
  );
  res.status(201).json(rows[0]);
});

router.put('/:woId', async (req, res) => {
  const f = pick(req.body, ['title', 'description', 'assigned_to', 'scheduled_date', 'status']);
  oneOf(f.status, STATUSES, 'status');
  if (f.assigned_to !== undefined) await assertAssignee(req.projectId, f.assigned_to);
  if (f.status !== undefined) f.completed_at = f.status === 'done' ? new Date() : null;
  const upd = buildUpdate('work_orders', f, 'id=$1 AND project_id=$2', [toInt(req.params.woId), req.projectId]);
  if (!upd) throw badRequest('אין שדות לעדכון');
  const { rows } = await query(upd.text, upd.params);
  if (!rows[0]) throw notFound('פקודת עבודה לא נמצאה');
  res.json(rows[0]);
});

router.delete('/:woId', requireRole('admin', 'office'), async (req, res) => {
  const { rowCount } = await query('DELETE FROM work_orders WHERE id=$1 AND project_id=$2', [toInt(req.params.woId), req.projectId]);
  if (!rowCount) throw notFound('פקודת עבודה לא נמצאה');
  res.status(204).end();
});

module.exports = router;
