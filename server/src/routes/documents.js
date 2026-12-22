const express = require('express');
const crypto = require('crypto');
const multer = require('multer');
const config = require('../config');
const { query, tx } = require('../db');
const { notFound, conflict, badRequest, toInt } = require('../lib/http');
const { detectFileType } = require('../lib/mime');
const { saveBuffer, sendStoredFile } = require('../lib/storage');

const router = express.Router({ mergeParams: true });
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxUploadBytes } });

const CATEGORIES = ['plan', 'permit', 'photo', 'invoice', 'inspection', 'contract', 'other'];
const COLUMNS = `d.id, d.project_id, d.doc_group, d.version_number, d.is_current, d.title, d.category, d.original_name,
                 d.mime_type, d.size_bytes, d.sha256, d.voided_at, d.created_at, u.full_name AS uploaded_by_name`;

// הגרסאות הנוכחיות של כל המסמכים בפרויקט
router.get('/', async (req, res) => {
  const { rows } = await query(
    `SELECT ${COLUMNS},
            (SELECT COUNT(*) FROM documents d2 WHERE d2.doc_group=d.doc_group) AS versions_count
       FROM documents d LEFT JOIN users u ON u.id=d.uploaded_by
      WHERE d.project_id=$1 AND d.is_current AND d.voided_at IS NULL
      ORDER BY d.created_at DESC`,
    [req.projectId]
  );
  res.json(rows);
});

router.get('/:docId/versions', async (req, res) => {
  const { rows } = await query(
    `SELECT ${COLUMNS} FROM documents d LEFT JOIN users u ON u.id=d.uploaded_by
      WHERE d.project_id=$1 AND d.doc_group=(SELECT doc_group FROM documents WHERE id=$2 AND project_id=$1)
      ORDER BY d.version_number DESC`,
    [req.projectId, toInt(req.params.docId)]
  );
  if (!rows.length) throw notFound('מסמך לא נמצא');
  res.json(rows);
});

// העלאה: מסמך חדש, או גרסה חדשה כשנשלח doc_group / replace_doc_id
router.post('/', upload.single('file'), async (req, res) => {
  if (!req.file) throw badRequest('לא נבחר קובץ');
  const type = detectFileType(req.file.buffer, req.file.originalname);
  if (!type) throw badRequest('סוג קובץ לא נתמך. ניתן להעלות PDF, תמונות (JPG/PNG/GIF/WEBP), Word, Excel.', 'INVALID_FILE_TYPE');
  const category = CATEGORIES.includes(req.body.category) ? req.body.category : 'other';
  // שם הקובץ מגיע מ-multer כ-latin1 — המרה ל-UTF-8 לשמות בעברית
  const originalName = Buffer.from(req.file.originalname, 'latin1').toString('utf8');

  const doc = await tx(async (c) => {
    let group = null;
    let title = (req.body.title || '').trim() || originalName;
    let version = 1;
    if (req.body.replace_doc_id) {
      const prev = await c.query('SELECT doc_group, title, category, voided_at FROM documents WHERE id=$1 AND project_id=$2', [
        toInt(req.body.replace_doc_id), req.projectId,
      ]);
      if (!prev.rows[0]) throw notFound('המסמך המקורי לא נמצא');
      if (prev.rows[0].voided_at) throw conflict('DOCUMENT_VOIDED', 'המסמך בוטל');
      group = prev.rows[0].doc_group;
      if (!req.body.title) title = prev.rows[0].title;
      await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [group]);
      const v = await c.query('SELECT MAX(version_number) AS max FROM documents WHERE doc_group=$1', [group]);
      version = Number(v.rows[0].max) + 1;
      await c.query('UPDATE documents SET is_current=FALSE WHERE doc_group=$1', [group]);
    } else {
      group = crypto.randomUUID();
    }
    const saved = await saveBuffer(req.projectId, req.file.buffer, type.ext, 'documents');
    const { rows } = await c.query(
      `INSERT INTO documents(project_id,doc_group,version_number,is_current,title,category,file_path,original_name,mime_type,size_bytes,sha256,uploaded_by)
       VALUES ($1,$2,$3,TRUE,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [req.projectId, group, version, title, category, saved.relativePath, originalName, type.mime, saved.size, saved.sha256, req.user.id]
    );
    return rows[0];
  });
  const { rows } = await query(`SELECT ${COLUMNS} FROM documents d LEFT JOIN users u ON u.id=d.uploaded_by WHERE d.id=$1`, [doc.id]);
  res.status(201).json(rows[0]);
});

// הורדה דרך endpoint מאומת בלבד (הקבצים אינם נגישים סטטית)
router.get('/:docId/download', async (req, res) => {
  const { rows } = await query('SELECT file_path, original_name, mime_type FROM documents WHERE id=$1 AND project_id=$2', [
    toInt(req.params.docId), req.projectId,
  ]);
  if (!rows[0]) throw notFound('מסמך לא נמצא');
  await sendStoredFile(res, rows[0].file_path, { mime: rows[0].mime_type, filename: rows[0].original_name || 'file' });
});

// שחזור גרסה קודמת — מסמנים אותה כנוכחית
router.post('/:docId/restore', async (req, res) => {
  const id = toInt(req.params.docId);
  await tx(async (c) => {
    const { rows } = await c.query('SELECT doc_group, voided_at FROM documents WHERE id=$1 AND project_id=$2', [id, req.projectId]);
    if (!rows[0]) throw notFound('מסמך לא נמצא');
    if (rows[0].voided_at) throw conflict('DOCUMENT_VOIDED', 'המסמך בוטל');
    await c.query('UPDATE documents SET is_current=FALSE WHERE doc_group=$1', [rows[0].doc_group]);
    await c.query('UPDATE documents SET is_current=TRUE WHERE id=$1', [id]);
  });
  res.json({ ok: true });
});

// ביטול מסמך (כל הגרסאות) — סימון voided_at, ללא מחיקה פיזית
router.post('/:docId/void', async (req, res) => {
  const { rowCount } = await query(
    `UPDATE documents SET voided_at=now()
      WHERE project_id=$1 AND voided_at IS NULL AND doc_group=(SELECT doc_group FROM documents WHERE id=$2 AND project_id=$1)`,
    [req.projectId, toInt(req.params.docId)]
  );
  if (!rowCount) throw notFound('מסמך לא נמצא או שכבר בוטל');
  res.json({ ok: true });
});

module.exports = router;
