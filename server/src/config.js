const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const env = process.env;
const isProduction = env.NODE_ENV === 'production';

const config = {
  isProduction,
  port: Number(env.PORT || 4000),
  jwtSecret: env.JWT_SECRET || '',
  // מפתח הצפנה (32 בתים, hex) לסודות שנשמרים במסד: סיסמת מייל, מפתח תמלול, סודות אימות דו-שלבי
  dataEncKey: env.DATA_ENC_KEY || '',
  vatRate: Number(env.VAT_RATE || 0.18),
  n8nApiKey: env.N8N_API_KEY || '',
  storageRoot: path.join(__dirname, '..', 'storage'),
  // בענן (Vercel): קבצים במסד, הגבלת קצב במסד, וגוף בקשה עד 4.5MB
  serverless: !!env.VERCEL,
  storageDriver: env.STORAGE_DRIVER || (env.VERCEL ? 'db' : 'disk'),
  rateLimitStore: env.RATE_LIMIT_STORE || (env.VERCEL ? 'db' : 'memory'),
  cronSecret: env.CRON_SECRET || '',
  maxUploadBytes: env.VERCEL ? 4 * 1024 * 1024 : 25 * 1024 * 1024,
  // עוגיית ההתחברות. Secure חובה כשעובדים ב-HTTPS (פרודקשן)
  cookie: {
    name: 'crm_session',
    secure: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : isProduction,
  },
  sessionHours: 12,
  rememberDays: 365,
  // כתובות מורשות לבקשות שמשנות מצב (הגנת CSRF לפי Origin)
  // ב-Vercel נוספת אוטומטית כתובת הפרודקשן של הפרויקט (משתנה מערכת של Vercel, לא קלט משתמש)
  allowedOrigins: [
    ...(env.ALLOWED_ORIGINS || 'http://localhost:5173,http://localhost:4000,http://127.0.0.1:4000').split(','),
    ...(env.VERCEL_PROJECT_PRODUCTION_URL ? [`https://${env.VERCEL_PROJECT_PRODUCTION_URL}`] : []),
  ].map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean),
  // אימות דו-שלבי חובה למנהלים (מומלץ true בכל חשיפה לאינטרנט)
  requireAdminMfa: env.REQUIRE_ADMIN_MFA ? env.REQUIRE_ADMIN_MFA === 'true' : isProduction,
  trustProxy: env.TRUST_PROXY === 'true',
  business: {
    name: env.BUSINESS_NAME || '',
    owner: env.BUSINESS_OWNER || '',
    id_number: env.BUSINESS_ID || '',
    phone: env.BUSINESS_PHONE || '',
    email: env.BUSINESS_EMAIL || '',
    address: env.BUSINESS_ADDRESS || '',
  },
};

/** השרת מסרב לעלות עם סודות חלשים או חסרים (security S26) */
function assertSecureConfig() {
  const problems = [];
  if (config.jwtSecret.length < 64 || /change-me|secret|example/i.test(config.jwtSecret)) {
    problems.push('JWT_SECRET חסר או חלש (נדרשים לפחות 64 תווים אקראיים)');
  }
  if (!/^[0-9a-f]{64}$/i.test(config.dataEncKey)) problems.push('DATA_ENC_KEY חסר (נדרשים 64 תווי hex)');
  if (config.isProduction && !config.cookie.secure) problems.push('בפרודקשן חובה COOKIE_SECURE=true (HTTPS)');
  if (config.serverless && config.cronSecret.length < 32) problems.push('CRON_SECRET חסר או קצר (נדרשים 32 תווים לפחות)');
  if (config.serverless && !process.env.DATABASE_URL) problems.push('DATABASE_URL חסר');
  if (problems.length && config.serverless) {
    // בענן אין טעם ב-exit: זורקים שגיאה, והבקשה מקבלת 500 בלי לחשוף פרטים
    throw new Error(`Insecure configuration: ${problems.join('; ')}`);
  }
  if (problems.length) {
    console.error('השרת לא יעלה עד שיתוקנו ההגדרות הבאות ב-server\\.env:');
    problems.forEach((p) => console.error(`  • ${p}`));
    console.error('הפקודה npm run setup יוצרת קובץ .env עם ערכים אקראיים חזקים.');
    process.exit(1);
  }
}

module.exports = config;
module.exports.assertSecureConfig = assertSecureConfig;
