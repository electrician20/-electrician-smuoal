// מסך "הגדרות" של המנהל: תמלול, פרטי העסק ואנשי קשר לפרטיות ולנגישות.
// סודות לעולם אינם מוחזרים לממשק, רק סימון אם הוגדרו (security S27).
// שליחת מיילים הוסרה מהמערכת לבקשת בעל העסק (18.12.2026).
const express = require('express');
const { requireRole } = require('../middleware/auth');
const { badRequest } = require('../lib/http');
const { getSetting, saveSettings, businessSettings } = require('../lib/settings');
const { PROVIDERS, testTranscription, transcriptionSettings } = require('../lib/transcription');
const { audit } = require('../lib/audit');

const router = express.Router();
router.use(requireRole('admin'));

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TEXT_FIELDS = {
  business_name: 120, business_owner: 120, business_id: 20, business_phone: 30, business_email: 254, business_address: 200,
  privacy_contact: 300, accessibility_contact: 300,
};

function view() {
  const t = transcriptionSettings();
  return {
    transcription: {
      provider: t.provider,
      model: getSetting('transcription_model', ''),
      key_set: !!t.apiKey,
      providers: Object.entries(PROVIDERS).map(([value, p]) => ({ value, label: p.label })),
    },
    business: businessSettings(),
  };
}

router.get('/', (_req, res) => res.json(view()));

router.put('/', async (req, res) => {
  const b = req.body || {};
  const entries = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(b, k);
  const clean = (v, max = 300) => String(v ?? '').trim().slice(0, max);

  for (const [k, max] of Object.entries(TEXT_FIELDS)) if (has(k)) entries[k] = clean(b[k], max) || null;
  if (has('business_email') && entries.business_email && !EMAIL_RE.test(entries.business_email)) {
    throw badRequest('כתובת המייל של העסק אינה תקינה');
  }
  if (has('tax_software_registered')) entries.tax_software_registered = b.tax_software_registered ? 'true' : 'false';
  if (has('transcription_provider')) {
    if (!PROVIDERS[b.transcription_provider]) throw badRequest('ספק תמלול לא מוכר');
    entries.transcription_provider = b.transcription_provider;
  }
  if (has('transcription_model')) entries.transcription_model = clean(b.transcription_model, 60) || null;
  // שדה סוד ריק = להשאיר את הקיים. מחיקה מפורשת בלבד
  if (clean(b.transcription_api_key)) entries.transcription_api_key = clean(b.transcription_api_key, 300);
  if (b.clear_transcription_key) entries.transcription_api_key = null;

  await saveSettings(entries, req.user.id);
  await audit(req, 'settings.updated', 'settings', null, { keys: Object.keys(entries) });
  res.json(view());
});

router.post('/test-transcription', async (_req, res) => {
  await testTranscription();
  res.json({ ok: true, message: 'החיבור לשירות התמלול תקין' });
});

module.exports = router;
