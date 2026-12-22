const express = require('express');
const { query } = require('../db');
const { projectScope } = require('../middleware/auth');

const router = express.Router();

const REPORT_GAP_DAYS = 7; // פרויקט פעיל ללא דיווח התקדמות יותר מזה => "חסר דיווח"
const DELAY_THRESHOLD = 15; // פער באחוזים בין התקדמות צפויה לבפועל => "פיגור בלוח הזמנים"

router.get('/', async (req, res) => {
  const scope = projectScope(req.user, 'p', 1);
  const { rows: projects } = await query(
    `SELECT p.id, p.name, p.status, p.progress, p.start_date, p.end_date, c.name AS customer_name,
            (SELECT MAX(report_date) FROM progress_reports pr WHERE pr.project_id=p.id) AS last_report_date,
            (SELECT COUNT(*) FROM work_orders w WHERE w.project_id=p.id AND w.status IN ('open','in_progress')
                AND w.scheduled_date < CURRENT_DATE) AS overdue_work_orders,
            p.contract_amount,
            COALESCE((SELECT SUM(amount) FROM payments pm WHERE pm.project_id=p.id AND pm.voided_at IS NULL),0) AS paid
       FROM projects p LEFT JOIN customers c ON c.id=p.customer_id
      WHERE ${scope.sql}`,
    scope.params
  );

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dayMs = 86400000;
  const attention = [];
  for (const p of projects) {
    if (!['active', 'on_hold'].includes(p.status)) continue;
    const reasons = [];
    const start = p.start_date ? new Date(p.start_date) : null;
    const end = p.end_date ? new Date(p.end_date) : null;
    if (end && end < today && p.progress < 100) {
      reasons.push({ type: 'overdue', text: `תאריך הסיום עבר (${p.end_date})` });
    } else if (start && end && end > start && today > start) {
      const expected = Math.min(100, Math.round(((today - start) / (end - start)) * 100));
      if (expected - p.progress >= DELAY_THRESHOLD) {
        reasons.push({ type: 'delay', text: `פיגור בלוח הזמנים — צפוי ${expected}%, בפועל ${p.progress}%` });
      }
    }
    if (Number(p.overdue_work_orders) > 0) {
      reasons.push({ type: 'stage_overdue', text: `${p.overdue_work_orders} פקודות עבודה שעבר תאריכן` });
    }
    if (p.status === 'active') {
      const last = p.last_report_date ? new Date(p.last_report_date) : null;
      const gap = last ? Math.floor((today - last) / dayMs) : null;
      if (gap === null || gap > REPORT_GAP_DAYS) {
        reasons.push({ type: 'missing_report', text: gap === null ? 'לא הוגש אף דיווח התקדמות' : `אין דיווח התקדמות ${gap} ימים` });
      }
    }
    if (reasons.length) attention.push({ id: p.id, name: p.name, customer_name: p.customer_name, progress: p.progress, reasons });
  }

  const outstanding = projects
    .filter((p) => p.contract_amount !== null && p.status !== 'cancelled')
    .reduce((s, p) => s + Math.max(0, p.contract_amount - p.paid), 0);

  const result = {
    attention,
    stats: {
      active_projects: projects.filter((p) => p.status === 'active').length,
      planning_projects: projects.filter((p) => p.status === 'planning').length,
      outstanding: Math.round(outstanding * 100) / 100,
    },
  };

  if (['admin', 'office'].includes(req.user.role)) {
    const leads = await query(
      `SELECT
         COUNT(*) FILTER (WHERE status IN ('new','in_progress','quote_sent','approved') AND project_id IS NULL) AS open_leads,
         COUNT(*) FILTER (WHERE status='new') AS new_leads,
         COUNT(*) FILTER (WHERE next_followup_at <= now() AND status NOT IN ('rejected','irrelevant') AND project_id IS NULL) AS followups_due
       FROM leads`
    );
    const due = await query(
      `SELECT id, name, phone, work_type, status, next_followup_at FROM leads
        WHERE next_followup_at <= now() AND status NOT IN ('rejected','irrelevant') AND project_id IS NULL
        ORDER BY next_followup_at LIMIT 10`
    );
    Object.assign(result.stats, leads.rows[0]);
    result.followups = due.rows;
  }

  // פקודות עבודה פתוחות של המשתמש עצמו
  const mine = await query(
    `SELECT w.id, w.title, w.scheduled_date, w.status, p.id AS project_id, p.name AS project_name
       FROM work_orders w JOIN projects p ON p.id=w.project_id
      WHERE w.assigned_to=$1 AND w.status IN ('open','in_progress')
      ORDER BY w.scheduled_date NULLS LAST LIMIT 20`,
    [req.user.id]
  );
  result.my_work_orders = mine.rows;
  res.json(result);
});

module.exports = router;
