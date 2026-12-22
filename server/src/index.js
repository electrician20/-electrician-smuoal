const path = require('path');
const fs = require('fs');
const express = require('express');
const helmet = require('helmet');
const multer = require('multer');
const config = require('./config');
const { pool, query } = require('./db');
const { requireAuth, requireAuthOrApiKey, requireRole, csrfProtect } = require('./middleware/auth');
const { HttpError } = require('./lib/http');
const { accessLog } = require('./lib/audit');
const crypto = require('crypto');
const { loadSettings, ensureFreshSettings, businessSettings } = require('./lib/settings');
const { scheduleRetention, runRetention } = require('./lib/retention');
const leads = require('./routes/leads');
const payments = require('./routes/payments');

const app = express();
app.disable('x-powered-by');
if (config.trustProxy) app.set('trust proxy', 1);

/* ---------- כותרות אבטחה (security S21) ---------- */
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        mediaSrc: ["'self'", 'blob:'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        ...(config.cookie.secure ? { upgradeInsecureRequests: [] } : {}),
      },
    },
    strictTransportSecurity: config.cookie.secure ? { maxAge: 31536000, includeSubDomains: true } : false,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    crossOriginEmbedderPolicy: false,
  })
);
app.use((_req, res, next) => {
  // מיקרופון רק לאתר עצמו (הכתבה קולית). כל השאר חסום
  res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=(), payment=(), usb=(), interest-cohort=()');
  next();
});

app.use(express.json({ limit: '1mb' }));

/** הגבלת אורך לכל מחרוזת בגוף הבקשה (security S15). שדות ארוכים יותר נדחים */
const MAX_STRING = 10000;
function tooLong(v) {
  if (typeof v === 'string') return v.length > MAX_STRING;
  if (Array.isArray(v)) return v.some(tooLong);
  if (v && typeof v === 'object') return Object.values(v).some(tooLong);
  return false;
}
app.use((req, _res, next) => (tooLong(req.body) ? next(new HttpError(400, 'VALIDATION_ERROR', 'אחד השדות ארוך מדי')) : next()));

// תשובות API לא נשמרות במטמון הדפדפן (מידע אישי)
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
app.use('/api', csrfProtect);

app.get('/api/health', async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ ok: true });
});

// בענן: טעינת הגדרות מעודכנות (שינוי בעותק אחד מגיע לכל העותקים)
if (config.serverless) app.use('/api', (_req, _res, next) => ensureFreshSettings().then(() => next(), next));

// משימת שמירת מידע יומית (P18-P19). בענן מופעלת ע"י Vercel Cron עם Authorization: Bearer CRON_SECRET
app.get('/api/cron/retention', async (req, res) => {
  const expected = Buffer.from(`Bearer ${config.cronSecret}`);
  const got = Buffer.from(String(req.headers.authorization || ''));
  if (!config.cronSecret || got.length !== expected.length || !crypto.timingSafeEqual(got, expected)) {
    throw new HttpError(401, 'UNAUTHENTICATED', 'נדרשת הזדהות');
  }
  const r = await runRetention();
  console.log('[retention]', r);
  res.json(r);
});

// מידע ציבורי לעמודי "מדיניות פרטיות" ו"הצהרת נגישות" (זמינים גם בלי התחברות)
app.get('/api/public/info', (_req, res) => {
  const b = businessSettings();
  res.json({
    business: { name: b.name, id_number: b.id_number, phone: b.phone, email: b.email, address: b.address },
    privacy_contact: b.privacy_contact,
    accessibility_contact: b.accessibility_contact,
  });
});

app.use('/api/auth', require('./routes/auth'));

// נקודות קצה לקריאה שזמינות גם ל-n8n עם X-API-Key
app.get('/api/payments/outstanding', requireAuthOrApiKey, requireRole('admin', 'office'), payments.outstanding);
app.get('/api/leads/followups-due', requireAuthOrApiKey, requireRole('admin', 'office'), leads.followupsDue);

// כל השאר: התחברות חובה, וכל בקשה נרשמת ביומן הגישה
app.use('/api', requireAuth, accessLog);
app.get('/api/settings', (_req, res) => res.json({ vat_rate: config.vatRate, business: businessSettings() }));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/users', require('./routes/users'));
app.use('/api/customers', require('./routes/customers'));
app.use('/api/leads', leads.router);
app.use('/api/projects', require('./routes/projects'));
app.use('/api/admin/settings', require('./routes/appSettings'));
app.use('/api/admin/audit', require('./routes/auditLog'));
app.use('/api/privacy', require('./routes/privacy'));
app.use('/api/export', require('./routes/exports'));
app.use('/api/products', require('./routes/products'));
app.use('/api/finance', require('./routes/finance').router);
app.use('/api/transcribe', require('./routes/transcribe'));

app.use('/api', (_req, _res, next) => next(new HttpError(404, 'NOT_FOUND', 'נתיב לא קיים')));

// הגשת ה-build של הלקוח בפרודקשן (אם קיים)
const clientDist = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(clientDist)) {
  app.use('/assets', express.static(path.join(clientDist, 'assets'), { immutable: true, maxAge: '1y' }));
  app.use(express.static(clientDist, { index: false }));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

// טיפול בשגיאות: פורמט אחיד { code, message }. בלי stack trace ובלי הודעות מסד ללקוח (S22)
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ code: err.code, message: err.message, ...err.extra });
  }
  if (err instanceof multer.MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'הקובץ גדול מדי' : 'שגיאה בהעלאת הקובץ';
    return res.status(400).json({ code: err.code, message });
  }
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ code: 'BAD_JSON', message: 'גוף הבקשה אינו JSON תקין' });
  if (err?.type === 'entity.too.large') return res.status(413).json({ code: 'TOO_LARGE', message: 'הבקשה גדולה מדי' });
  if (err?.code === '23505') return res.status(409).json({ code: 'DUPLICATE', message: 'רשומה כפולה' });
  if (err?.code === '23503') return res.status(400).json({ code: 'INVALID_REFERENCE', message: 'הפניה לרשומה שאינה קיימת' });
  if (['22P02', '22007', '22008', '23514', '22003', '22001'].includes(err?.code)) {
    return res.status(400).json({ code: 'VALIDATION_ERROR', message: 'ערך לא תקין באחד השדות' });
  }
  if (err?.code === '42501') {
    console.error('[db] permission denied:', err.message);
    return res.status(403).json({ code: 'FORBIDDEN', message: 'הפעולה אינה מותרת' });
  }
  console.error(err);
  res.status(500).json({ code: 'SERVER_ERROR', message: 'שגיאת שרת' });
});

/** לפני עלייה: סודות תקינים, ואין מיגרציות שלא הוחלו */
async function start() {
  config.assertSecureConfig();
  try {
    const dir = path.join(__dirname, '..', 'db', 'migrations');
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql'));
    const { rows } = await query('SELECT filename FROM schema_migrations');
    const applied = new Set(rows.map((r) => r.filename));
    const pending = files.filter((f) => !applied.has(f));
    if (pending.length) {
      console.error(`יש מיגרציות שלא הוחלו: ${pending.join(', ')}. הריצו: npm run migrate`);
      process.exit(1);
    }
    await loadSettings();
  } catch (e) {
    console.error('אין חיבור תקין למסד הנתונים:', e.message);
    process.exit(1);
  }
  scheduleRetention();
  app.listen(config.port, () => console.log(`השרת רץ על http://localhost:${config.port}`));
}

if (require.main === module) start();

module.exports = app;
