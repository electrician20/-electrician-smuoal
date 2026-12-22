const express = require('express');
const { query, tx } = require('../db');
const { requireRole } = require('../middleware/auth');
const { notFound, conflict, requireFields, toInt, pick, buildUpdate, oneOf } = require('../lib/http');

const router = express.Router();

const STATUSES = ['new', 'in_progress', 'quote_sent', 'approved', 'rejected', 'irrelevant'];
const SOURCES = ['phone', 'referral', 'website', 'whatsapp', 'returning', 'other'];
const CONVERTIBLE = ['quote_sent', 'approved'];
const FIELDS = ['name', 'phone', 'address', 'work_type', 'source', 'status', 'notes', 'next_followup_at', 'assigned_to', 'customer_id'];

const LEAD_SELECT = `SELECT l.*, u.full_name AS assigned_name, c.name AS customer_name
                       FROM leads l
                       LEFT JOIN users u ON u.id=l.assigned_to
                       LEFT JOIN customers c ON c.id=l.customer_id`;

// לידים שהגיע מועד המעקב שלהם — נרשם ב-index.js עם תמיכה גם במפתח API של n8n
async function followupsDue(_req, res) {
  const { rows } = await query(
    `${LEAD_SELECT}
      WHERE l.next_followup_at IS NOT NULL AND l.next_followup_at <= now()
        AND l.status NOT IN ('rejected','irrelevant') AND l.project_id IS NULL
      ORDER BY l.next_followup_at`
  );
  res.json(rows);
}

router.use(requireRole('admin', 'office'));
router.get('/followups-due', followupsDue);

// רשימה, סינון לפי סטטוס (?status=new,in_progress) וחיפוש (?q=)
router.get('/', async (req, res) => {
  const where = [];
  const params = [];
  if (req.query.status) {
    const list = String(req.query.status).split(',').filter((s) => STATUSES.includes(s));
    if (list.length) {
      params.push(list);
      where.push(`l.status = ANY($${params.length})`);
    }
  }
  if (req.query.q) {
    params.push(`%${String(req.query.q).trim()}%`);
    where.push(`(l.name ILIKE $${params.length} OR l.phone ILIKE $${params.length} OR l.address ILIKE $${params.length})`);
  }
  const { rows } = await query(
    `${LEAD_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY l.created_at DESC LIMIT 500`,
    params
  );
  res.json(rows);
});

router.get('/:leadId', async (req, res) => {
  const { rows } = await query(`${LEAD_SELECT} WHERE l.id=$1`, [toInt(req.params.leadId)]);
  if (!rows[0]) throw notFound('ליד לא נמצא');
  res.json(rows[0]);
});

// רישום פנייה מהיר — 6 שדות בלבד
router.post('/quick', async (req, res) => {
  requireFields(req.body, ['name', 'phone']);
  const f = pick(req.body, ['name', 'phone', 'address', 'work_type', 'source', 'notes']);
  oneOf(f.source ?? undefined, SOURCES, 'source');
  const { rows } = await query(
    `INSERT INTO leads(name,phone,address,work_type,source,notes,status,next_followup_at,created_by)
     VALUES ($1,$2,$3,$4,$5,$6,'new', now() + interval '1 day', $7) RETURNING *`,
    [f.name, f.phone, f.address ?? null, f.work_type ?? null, f.source || 'phone', f.notes ?? null, req.user.id]
  );
  res.status(201).json(rows[0]);
});

router.post('/', async (req, res) => {
  requireFields(req.body, ['name']);
  const f = pick(req.body, FIELDS);
  oneOf(f.status ?? undefined, STATUSES, 'status');
  oneOf(f.source ?? undefined, SOURCES, 'source');
  const { rows } = await query(
    `INSERT INTO leads(name,phone,address,work_type,source,status,notes,next_followup_at,assigned_to,customer_id,created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
    [f.name, f.phone ?? null, f.address ?? null, f.work_type ?? null, f.source || 'phone', f.status || 'new',
     f.notes ?? null, f.next_followup_at ?? null, f.assigned_to ?? null, f.customer_id ?? null, req.user.id]
  );
  res.status(201).json(rows[0]);
});

router.put('/:leadId', async (req, res) => {
  const id = toInt(req.params.leadId);
  const f = pick(req.body, FIELDS);
  oneOf(f.status ?? undefined, STATUSES, 'status');
  oneOf(f.source ?? undefined, SOURCES, 'source');
  if (f.name !== undefined) requireFields(f, ['name']);
  f.updated_at = new Date();
  const upd = buildUpdate('leads', f, 'id=$1', [id]);
  const { rows } = await query(upd.text, upd.params);
  if (!rows[0]) throw notFound('ליד לא נמצא');
  res.json(rows[0]);
});

// מחיקת ליד (מחיקה מלאה, נרשמת ביומן הגישה). ליד שכבר הומר לפרויקט נשאר, כי הוא חלק מתיעוד הפרויקט
router.delete('/:leadId', async (req, res) => {
  const id = toInt(req.params.leadId);
  const { rows } = await query('SELECT project_id FROM leads WHERE id=$1', [id]);
  if (!rows[0]) throw notFound('ליד לא נמצא');
  if (rows[0].project_id) throw conflict('LEAD_CONVERTED', 'הליד כבר הומר לפרויקט ולכן לא ניתן למחוק אותו. אפשר לסמן אותו "לא רלוונטי".');
  await query('DELETE FROM leads WHERE id=$1', [id]);
  res.status(204).end();
});

// המרת ליד לפרויקט — רק מסטטוס quote_sent / approved. המרה חוזרת => 409 עם project_id
router.post('/:leadId/convert', async (req, res) => {
  const id = toInt(req.params.leadId);
  const result = await tx(async (c) => {
    const { rows } = await c.query('SELECT * FROM leads WHERE id=$1 FOR UPDATE', [id]);
    const lead = rows[0];
    if (!lead) throw notFound('ליד לא נמצא');
    if (lead.project_id) {
      throw conflict('ALREADY_CONVERTED', 'הליד כבר הומר לפרויקט', { project_id: lead.project_id });
    }
    if (!CONVERTIBLE.includes(lead.status)) {
      throw conflict('INVALID_LEAD_STATUS', 'ניתן להמיר רק ליד בסטטוס "הצעה נשלחה" או "אושר"');
    }
    let customerId = lead.customer_id;
    if (!customerId) {
      const cust = await c.query(
        'INSERT INTO customers(name,phone,address,created_by) VALUES ($1,$2,$3,$4) RETURNING id',
        [lead.name, lead.phone, lead.address, req.user.id]
      );
      customerId = cust.rows[0].id;
    }
    const b = req.body || {};
    const proj = await c.query(
      `INSERT INTO projects(customer_id,name,address,work_type,contract_amount,start_date,end_date,status,created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'planning',$8) RETURNING *`,
      [customerId, b.name || `${lead.work_type || 'פרויקט'} — ${lead.name}`, lead.address, lead.work_type,
       b.contract_amount || null, b.start_date || null, b.end_date || null, req.user.id]
    );
    const project = proj.rows[0];
    const assignees = new Set([req.user.id]);
    if (lead.assigned_to) assignees.add(lead.assigned_to);
    for (const uid of assignees) {
      await c.query('INSERT INTO project_assignments(project_id,user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [project.id, uid]);
    }
    await c.query('UPDATE leads SET project_id=$1, customer_id=$2, updated_at=now() WHERE id=$3', [project.id, customerId, id]);
    return project;
  });
  res.status(201).json({ project_id: result.id, project: result });
});

module.exports = { router, followupsDue };
