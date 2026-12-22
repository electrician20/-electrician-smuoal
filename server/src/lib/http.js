class HttpError extends Error {
  constructor(status, code, message, extra) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra || {};
  }
}
const badRequest = (message, code = 'VALIDATION_ERROR') => new HttpError(400, code, message);
const notFound = (message = 'לא נמצא') => new HttpError(404, 'NOT_FOUND', message);
const forbidden = (message = 'אין הרשאה לפעולה זו') => new HttpError(403, 'FORBIDDEN', message);
const conflict = (code, message, extra) => new HttpError(409, code, message, extra);

/** בוחר רק שדות מותרים מתוך גוף הבקשה (מחרוזת ריקה הופכת ל-null) */
function pick(obj, keys) {
  const out = {};
  for (const k of keys) if (obj && Object.prototype.hasOwnProperty.call(obj, k)) out[k] = obj[k] === '' ? null : obj[k];
  return out;
}

/** בונה UPDATE דינמי. מחזיר null אם אין שדות */
const IDENT = /^[a-z_][a-z0-9_]*$/;
function buildUpdate(table, fields, whereSql, whereParams) {
  const keys = Object.keys(fields);
  // הגנה נוספת (S14): שמות טבלה ועמודות חייבים להיות מזהים פשוטים. הם תמיד מגיעים מרשימה סגורה בקוד
  if (!IDENT.test(table) || keys.some((k) => !IDENT.test(k))) throw new Error('Invalid SQL identifier');
  if (!keys.length) return null;
  const sets = keys.map((k, i) => `${k}=$${i + 1}`);
  const params = keys.map((k) => fields[k]);
  const shifted = whereSql.replace(/\$(\d+)/g, (_, n) => `$${Number(n) + keys.length}`);
  return { text: `UPDATE ${table} SET ${sets.join(', ')} WHERE ${shifted} RETURNING *`, params: [...params, ...whereParams] };
}

function requireFields(body, fields) {
  for (const f of fields) {
    if (body?.[f] === undefined || body[f] === null || String(body[f]).trim() === '') {
      throw badRequest(`שדה חובה חסר: ${f}`);
    }
  }
}

const toInt = (v) => {
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n)) throw badRequest('מזהה לא תקין');
  return n;
};

function oneOf(value, allowed, field) {
  if (value === undefined) return;
  if (!allowed.includes(value)) throw badRequest(`ערך לא חוקי בשדה ${field}`);
}

module.exports = { HttpError, badRequest, notFound, forbidden, conflict, pick, buildUpdate, requireFields, toInt, oneOf };
