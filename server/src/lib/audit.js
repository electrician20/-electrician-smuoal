// יומן ביקורת וגישה (security S31-S33, privacy P11). לא נרשמים סיסמאות, טוקנים או תוכן מסמכים.
const { query } = require('../db');

const SECRET_KEYS = /pass|token|secret|key|code|otp/i;

function clean(meta) {
  if (!meta || typeof meta !== 'object') return {};
  const out = {};
  for (const [k, v] of Object.entries(meta)) out[k] = SECRET_KEYS.test(k) ? '[הוסר]' : v;
  return out;
}

const clientIp = (req) => req?.ip || req?.socket?.remoteAddress || null;

/** רישום פעולה. לא זורק שגיאה, כדי שכשל ברישום לא יפיל פעולה עסקית, אבל מדווח ללוג */
async function audit(req, action, entity = null, entityId = null, meta = {}, userOverride) {
  const user = userOverride || req?.user;
  try {
    await query(
      'INSERT INTO audit_log(user_id,user_label,action,entity,entity_id,ip,meta) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [user?.id || null, user ? user.full_name || user.email || null : null, action, entity,
        entityId === null || entityId === undefined ? null : String(entityId), clientIp(req), clean(meta)]
    );
  } catch (e) {
    console.error('[audit] failed to write:', action, e.message);
  }
}

/** middleware: רישום גישה לכל בקשת API מאומתת (מי, מה, מתי, תוצאה) */
function accessLog(req, res, next) {
  res.on('finish', () => {
    if (!req.user || req.user.isApiKey) return;
    const route = `${req.method} ${req.baseUrl || ''}${req.route?.path || req.path}`;
    const action = ['GET', 'HEAD'].includes(req.method) ? 'api.read' : 'api.write';
    const entityId = req.projectId ?? (req.params && Object.values(req.params).find((v) => /^\d+$/.test(String(v)))) ?? null;
    void audit(req, action, req.projectId ? 'project' : null, entityId, { route, status: res.statusCode, params: req.params || {} });
  });
  next();
}

module.exports = { audit, accessLog, clientIp };
