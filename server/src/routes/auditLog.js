// צפייה ביומן הביקורת: מנהל בלבד, קריאה בלבד
const express = require('express');
const { query } = require('../db');
const { requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireRole('admin'));

router.get('/', async (req, res) => {
  const where = [];
  const params = [];
  // ברירת מחדל: בלי רשומות קריאה שגרתיות, כדי שהיומן יהיה קריא
  if (req.query.include_reads !== '1') where.push("action <> 'api.read'");
  if (req.query.action) {
    params.push(`${String(req.query.action).slice(0, 50)}%`);
    where.push(`action LIKE $${params.length}`);
  }
  if (req.query.user_id) {
    params.push(Number(req.query.user_id) || 0);
    where.push(`user_id = $${params.length}`);
  }
  params.push(Math.min(Number(req.query.limit) || 200, 1000));
  const { rows } = await query(
    `SELECT id, user_id, user_label, action, entity, entity_id, ip, meta, created_at
       FROM audit_log ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY created_at DESC LIMIT $${params.length}`,
    params
  );
  res.json(rows);
});

module.exports = router;
