// הגדרות שנערכות מהממשק (טבלת app_settings). ערך במסד גובר על .env. סודות נשמרים מוצפנים (S27).
const config = require('../config');
const { query } = require('../db');
const { encrypt, decrypt } = require('./crypto');

const SECRET_KEYS = new Set(['smtp_pass', 'transcription_api_key']);
const cache = new Map();
const listeners = [];

let loadedAt = 0;
let loading = null;

async function loadSettings() {
  const { rows } = await query('SELECT key, value FROM app_settings');
  cache.clear();
  for (const r of rows) cache.set(r.key, r.value);
  loadedAt = Date.now();
}

/**
 * בענן יש כמה עותקי שרת: כל עותק טוען מחדש את ההגדרות אם עברו maxAgeMs,
 * כך ששינוי במסך ההגדרות מגיע לכולם תוך זמן קצר. אם משהו השתנה, מודיעים למאזינים (למשל המיילר)
 */
async function ensureFreshSettings(maxAgeMs = 30_000) {
  if (Date.now() - loadedAt < maxAgeMs) return;
  if (!loading) {
    const before = JSON.stringify([...cache]);
    loading = loadSettings()
      .then(() => {
        if (before !== JSON.stringify([...cache])) listeners.forEach((fn) => fn());
      })
      .finally(() => {
        loading = null;
      });
  }
  await loading;
}

/** ערך ההגדרה (מפוענח אם הוא סוד), או fallback אם לא הוגדר */
function getSetting(key, fallback = '') {
  const v = cache.get(key);
  if (v === undefined || v === null || v === '') return fallback;
  return SECRET_KEYS.has(key) ? decrypt(v) : v;
}

/** entries: { key: value }. value=null מוחק את ההגדרה (חזרה לברירת המחדל) */
async function saveSettings(entries, userId) {
  for (const [key, value] of Object.entries(entries)) {
    if (value === null) {
      await query('DELETE FROM app_settings WHERE key=$1', [key]);
    } else {
      const stored = SECRET_KEYS.has(key) ? encrypt(String(value)) : String(value);
      await query(
        `INSERT INTO app_settings(key, value, updated_by) VALUES ($1,$2,$3)
         ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_by=EXCLUDED.updated_by, updated_at=now()`,
        [key, stored, userId]
      );
    }
  }
  await loadSettings();
  listeners.forEach((fn) => fn());
}

const onSettingsChange = (fn) => listeners.push(fn);

/** פרטי העסק שמופיעים על מסמכים ומיילים (B14) */
function businessSettings() {
  const b = config.business;
  return {
    name: getSetting('business_name', b.name),
    owner: getSetting('business_owner', b.owner),
    id_number: getSetting('business_id', b.id_number),
    phone: getSetting('business_phone', b.phone),
    email: getSetting('business_email', b.email),
    address: getSetting('business_address', b.address),
    // B6/B7: האם התוכנה רשומה ברשות המסים להפקת קבלות. עד אז מסמך התשלום מסומן "אישור פנימי"
    tax_registered: getSetting('tax_software_registered', 'false') === 'true',
    privacy_contact: getSetting('privacy_contact', ''),
    accessibility_contact: getSetting('accessibility_contact', ''),
  };
}

module.exports = { loadSettings, ensureFreshSettings, getSetting, saveSettings, onSettingsChange, businessSettings, SECRET_KEYS };
