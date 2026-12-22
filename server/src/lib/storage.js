// אחסון קבצים בשני מצבים:
//  disk (ברירת מחדל, הרצה מקומית): server/storage/{projectId}/...
//  db   (בענן, STORAGE_DRIVER=db): טבלת stored_files. פרטי, בלי קישור ציבורי (S19), ומגובה יחד עם המסד.
// השמות תמיד אקראיים (UUID), והנתיב נבדק מפני path traversal.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('../config');
const { query } = require('../db');

const useDb = () => config.storageDriver === 'db';
const SAFE_REL = /^\d+(\/[a-z]+)?\/[0-9a-f-]{36}(\.[a-z0-9]{1,8})?$/;

function projectDir(projectId) {
  return path.join(config.storageRoot, String(Number(projectId)));
}

/** נתיב מוחלט בטוח בדיסק (מונע path traversal) */
function absolutePath(relativePath) {
  const root = path.resolve(config.storageRoot);
  const abs = path.resolve(root, relativePath);
  if (!abs.startsWith(root + path.sep)) throw new Error('נתיב קובץ לא חוקי');
  return abs;
}

/** שומר buffer ומחזיר נתיב יחסי + sha256 */
async function saveBuffer(projectId, buffer, ext, subdir = '') {
  const name = `${crypto.randomUUID()}${ext || ''}`;
  const relative = [String(Number(projectId)), subdir, name].filter(Boolean).join('/');
  if (useDb()) {
    await query('INSERT INTO stored_files(path, project_id, data, size_bytes) VALUES ($1,$2,$3,$4)', [relative, Number(projectId), buffer, buffer.length]);
  } else {
    const dir = path.join(projectDir(projectId), subdir);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, name), buffer);
  }
  return {
    relativePath: relative,
    sha256: crypto.createHash('sha256').update(buffer).digest('hex'),
    size: buffer.length,
  };
}

/** קריאת קובץ לזיכרון. null אם לא קיים */
async function readBuffer(relativePath) {
  if (!relativePath || !SAFE_REL.test(relativePath)) return null;
  if (useDb()) {
    const { rows } = await query('SELECT data FROM stored_files WHERE path=$1', [relativePath]);
    return rows[0]?.data || null;
  }
  const abs = absolutePath(relativePath);
  return fs.existsSync(abs) ? fs.readFileSync(abs) : null;
}

/** שולח קובץ בתשובה (הורדה מאובטחת דרך השרת בלבד) */
async function sendStoredFile(res, relativePath, { mime, filename } = {}) {
  const buf = await readBuffer(relativePath);
  if (!buf) return res.status(404).json({ code: 'NOT_FOUND', message: 'הקובץ לא נמצא' });
  res.setHeader('Content-Type', mime || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  if (filename) res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(filename)}`);
  res.send(buf);
}

/** מוחק את כל הקבצים של פרויקט (בעת מחיקת פרויקט) */
async function removeProjectDir(projectId) {
  if (useDb()) {
    await query('DELETE FROM stored_files WHERE project_id=$1', [Number(projectId)]);
    return;
  }
  const dir = projectDir(projectId);
  if (!dir.startsWith(path.resolve(config.storageRoot) + path.sep)) return;
  fs.rmSync(dir, { recursive: true, force: true });
}

/** מחיקת קובץ בודד (במחיקה לפי זכות הפרטיות). שקט אם הקובץ כבר לא קיים */
async function removeFile(relativePath) {
  if (!relativePath) return;
  try {
    if (useDb()) await query('DELETE FROM stored_files WHERE path=$1', [relativePath]);
    else fs.unlinkSync(absolutePath(relativePath));
  } catch {
    /* נתיב לא חוקי או קובץ חסר */
  }
}

module.exports = { saveBuffer, readBuffer, sendStoredFile, absolutePath, removeProjectDir, removeFile };
