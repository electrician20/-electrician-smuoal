const express = require('express');
const { query, tx } = require('../db');
const { requireFields, badRequest, notFound, forbidden, toInt } = require('../lib/http');

const router = express.Router({ mergeParams: true });

router.get('/', async (req, res) => {
  const { rows } = await query(
    `SELECT pr.*, u.full_name AS reported_by_name, r.label AS reported_by_role
       FROM progress_reports pr LEFT JOIN users u ON u.id=pr.reported_by LEFT JOIN roles r ON r.id=u.role_id
      WHERE pr.project_id=$1 ORDER BY pr.report_date DESC, pr.id DESC`,
    [req.projectId]
  );
  res.json(rows);
});

// דיווח התקדמות. אם צוין אחוז — מעדכן גם את התקדמות הפרויקט
router.post('/', async (req, res) => {
  requireFields(req.body, ['description']);
  let pct = null;
  if (req.body.progress_percent !== undefined && req.body.progress_percent !== null && req.body.progress_percent !== '') {
    pct = Number(req.body.progress_percent);
    if (!Number.isInteger(pct) || pct < 0 || pct > 100) throw badRequest('אחוז התקדמות חייב להיות בין 0 ל-100');
  }
  const report = await tx(async (c) => {
    const { rows } = await c.query(
      `INSERT INTO progress_reports(project_id,reported_by,report_date,stage,progress_percent,description,issues)
       VALUES ($1,$2,COALESCE($3::date, CURRENT_DATE),$4,$5,$6,$7) RETURNING *`,
      [req.projectId, req.user.id, req.body.report_date || null, req.body.stage || null, pct, req.body.description, req.body.issues || null]
    );
    if (pct !== null) await c.query('UPDATE projects SET progress=$1, updated_at=now() WHERE id=$2', [pct, req.projectId]);
    return rows[0];
  });
  res.status(201).json(report);
});

// מחיקת דיווח: מנהל או משרד, או מי שכתב את הדיווח
router.delete('/:reportId', async (req, res) => {
  const id = toInt(req.params.reportId);
  const { rows } = await query('SELECT reported_by FROM progress_reports WHERE id=$1 AND project_id=$2', [id, req.projectId]);
  if (!rows[0]) throw notFound('דיווח לא נמצא');
  if (!['admin', 'office'].includes(req.user.role) && rows[0].reported_by !== req.user.id) throw forbidden('אפשר למחוק רק דיווח שכתבת');
  await query('DELETE FROM progress_reports WHERE id=$1', [id]);
  res.status(204).end();
});

module.exports = router;
