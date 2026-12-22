const express = require('express');
const multer = require('multer');
const config = require('../config');
const { query, tx } = require('../db');
const { notFound, conflict, badRequest, toInt, oneOf } = require('../lib/http');
const { detectFileType } = require('../lib/mime');
const { saveBuffer, sendStoredFile } = require('../lib/storage');

const router = express.Router({ mergeParams: true });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxUploadBytes } });

const fileUrl = (projectId, id) => `/api/projects/${projectId}/contracts/${id}/file`;

async function storeContractFile(projectId, file) {
  const type = detectFileType(file.buffer, file.originalname);
  if (!type) throw badRequest('סוג קובץ לא נתמך. ניתן להעלות PDF, תמונה או מסמך Word.', 'INVALID_FILE_TYPE');
  return (await saveBuffer(projectId, file.buffer, type.ext, 'contracts')).relativePath;
}

async function assertNoSigned(c, projectId, exceptId = 0) {
  const { rows } = await c.query("SELECT id FROM contracts WHERE project_id=$1 AND status='signed' AND id<>$2", [projectId, exceptId]);
  if (rows.length) throw conflict('CONTRACT_EXISTS', 'לפרויקט זה כבר קיים חוזה חתום', { contract_id: rows[0].id });
}

router.get('/', async (req, res) => {
  const { rows } = await query(
    `SELECT ct.id, ct.project_id, ct.quote_id, ct.title, ct.amount, ct.file_url, ct.status, ct.signed_at, ct.notes, ct.created_at,
            q.quote_number, u.full_name AS created_by_name
       FROM contracts ct LEFT JOIN quotes q ON q.id=ct.quote_id LEFT JOIN users u ON u.id=ct.created_by
      WHERE ct.project_id=$1 ORDER BY ct.created_at DESC`,
    [req.projectId]
  );
  res.json(rows);
});

// יצירת חוזה (קובץ אופציונלי). לא ניתן ליצור חוזה נוסף כשקיים חוזה חתום — 409 CONTRACT_EXISTS
router.post('/', upload.single('file'), async (req, res) => {
  const b = req.body || {};
  const contract = await tx(async (c) => {
    await assertNoSigned(c, req.projectId);
    let amount = b.amount ? Number(b.amount) : null;
    let quoteId = b.quote_id ? toInt(b.quote_id) : null;
    if (quoteId) {
      const q = await c.query('SELECT total FROM quotes WHERE id=$1 AND project_id=$2', [quoteId, req.projectId]);
      if (!q.rowCount) throw badRequest('הצעת המחיר לא שייכת לפרויקט');
      if (amount === null) amount = q.rows[0].total;
    }
    const filePath = req.file ? await storeContractFile(req.projectId, req.file) : null;
    const { rows } = await c.query(
      `INSERT INTO contracts(project_id,quote_id,title,amount,file_path,notes,created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [req.projectId, quoteId, b.title || 'חוזה עבודה', amount, filePath, b.notes || null, req.user.id]
    );
    const id = rows[0].id;
    const url = filePath ? fileUrl(req.projectId, id) : null;
    const r = await c.query('UPDATE contracts SET file_url=$1 WHERE id=$2 RETURNING *', [url, id]);
    return r.rows[0];
  });
  delete contract.file_path;
  res.status(201).json(contract);
});

// העלאת/החלפת קובץ לחוזה שאינו חתום
router.post('/:contractId/file', upload.single('file'), async (req, res) => {
  const id = toInt(req.params.contractId);
  if (!req.file) throw badRequest('לא נבחר קובץ');
  const { rows } = await query('SELECT status FROM contracts WHERE id=$1 AND project_id=$2', [id, req.projectId]);
  if (!rows[0]) throw notFound('חוזה לא נמצא');
  if (rows[0].status === 'signed') throw conflict('CONTRACT_SIGNED', 'לא ניתן להחליף קובץ של חוזה חתום');
  const filePath = await storeContractFile(req.projectId, req.file);
  await query('UPDATE contracts SET file_path=$1, file_url=$2 WHERE id=$3', [filePath, fileUrl(req.projectId, id), id]);
  res.json({ ok: true, file_url: fileUrl(req.projectId, id) });
});

router.get('/:contractId/file', async (req, res) => {
  const { rows } = await query('SELECT file_path, title FROM contracts WHERE id=$1 AND project_id=$2', [
    toInt(req.params.contractId), req.projectId,
  ]);
  if (!rows[0]?.file_path) throw notFound('לחוזה אין קובץ');
  await sendStoredFile(res, rows[0].file_path, { filename: rows[0].title });
});

// חתימה — מעבירה את הפרויקט אוטומטית לסטטוס active
router.patch('/:contractId/sign', async (req, res) => {
  const id = toInt(req.params.contractId);
  const contract = await tx(async (c) => {
    const { rows } = await c.query('SELECT * FROM contracts WHERE id=$1 AND project_id=$2 FOR UPDATE', [id, req.projectId]);
    if (!rows[0]) throw notFound('חוזה לא נמצא');
    if (rows[0].status === 'signed') throw conflict('CONTRACT_SIGNED', 'החוזה כבר חתום');
    if (rows[0].status === 'cancelled') throw conflict('CONTRACT_CANCELLED', 'לא ניתן לחתום על חוזה מבוטל');
    await assertNoSigned(c, req.projectId, id);
    const signedAt = req.body?.signed_at ? new Date(req.body.signed_at) : new Date();
    const r = await c.query("UPDATE contracts SET status='signed', signed_at=$1 WHERE id=$2 RETURNING *", [signedAt, id]);
    await c.query(
      `UPDATE projects SET status='active', contract_amount=COALESCE($1, contract_amount),
              start_date=COALESCE(start_date, CURRENT_DATE), updated_at=now() WHERE id=$2`,
      [rows[0].amount, req.projectId]
    );
    return r.rows[0];
  });
  delete contract.file_path;
  res.json(contract);
});

router.patch('/:contractId/status', async (req, res) => {
  oneOf(req.body?.status, ['draft', 'sent', 'cancelled'], 'status');
  const id = toInt(req.params.contractId);
  const { rows } = await query('SELECT status FROM contracts WHERE id=$1 AND project_id=$2', [id, req.projectId]);
  if (!rows[0]) throw notFound('חוזה לא נמצא');
  if (rows[0].status === 'signed') throw conflict('CONTRACT_SIGNED', 'לא ניתן לשנות סטטוס של חוזה חתום');
  await query('UPDATE contracts SET status=$1 WHERE id=$2', [req.body.status, id]);
  res.json({ ok: true });
});

// חוזה חתום אינו ניתן למחיקה
router.delete('/:contractId', async (req, res) => {
  const id = toInt(req.params.contractId);
  const { rows } = await query('SELECT status FROM contracts WHERE id=$1 AND project_id=$2', [id, req.projectId]);
  if (!rows[0]) throw notFound('חוזה לא נמצא');
  if (rows[0].status === 'signed') throw conflict('CONTRACT_SIGNED', 'חוזה חתום אינו ניתן למחיקה');
  await query('DELETE FROM contracts WHERE id=$1', [id]);
  res.status(204).end();
});

module.exports = router;
