// נקודת הכניסה של השרת ב-Vercel (פונקציית serverless אחת לכל נתיבי /api).
// בהפעלה ראשונה של כל עותק: בדיקת סודות (S26) וטעינת הגדרות. נכשל = 500 גנרי, בלי פרטים ללקוח.
const app = require('../server/src/index.js');
const config = require('../server/src/config');
const { loadSettings } = require('../server/src/lib/settings');

let ready = null;
function init() {
  if (!ready) {
    ready = (async () => {
      config.assertSecureConfig();
      await loadSettings();
    })().catch((e) => {
      ready = null; // ניסיון חוזר בבקשה הבאה
      throw e;
    });
  }
  return ready;
}

module.exports = async (req, res) => {
  try {
    await init();
  } catch (e) {
    console.error('[init]', e.message);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ code: 'SERVER_ERROR', message: 'שגיאת שרת' }));
  }
  return app(req, res);
};
