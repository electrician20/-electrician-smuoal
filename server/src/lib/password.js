// מדיניות סיסמאות (security S1, S2): bcrypt cost 12, לפחות 10 תווים, חסימת סיסמאות נפוצות
const bcrypt = require('bcryptjs');
const { badRequest } = require('./http');

const COST = 12;
const MIN_LENGTH = 10;
const MAX_LENGTH = 128;
// רשימה מקומית של סיסמאות נפוצות ודפוסים צפויים (אין תלות בשירות חיצוני)
const COMMON = new Set([
  '123456', '1234567890', '12345678910', '123456789', '1234567891', '0123456789', 'password', 'password1', 'password12',
  'password123', 'qwertyuiop', 'qwerty123', '1q2w3e4r5t', 'q1w2e3r4t5', 'iloveyou12', 'abcdefghij', 'abcd123456',
  'admin12345', 'administrator', 'welcome123', 'letmein123', 'aa12345678', 'a123456789', '1111111111', '0000000000',
  'shalom1234', 'shalom12345', 'israel1234', 'israel12345', 'electric123', 'hashmal123', 'chashmal123', 'crm1234567',
  '11223344556', '1122334455', 'zaq12wsxcde', 'passw0rd123', 'changeme123', 'default1234',
]);

function validatePassword(password, { email = '', name = '' } = {}) {
  const p = String(password || '');
  if (p.length < MIN_LENGTH) throw badRequest(`הסיסמה חייבת להכיל לפחות ${MIN_LENGTH} תווים`, 'WEAK_PASSWORD');
  if (p.length > MAX_LENGTH) throw badRequest('הסיסמה ארוכה מדי', 'WEAK_PASSWORD');
  const lower = p.toLowerCase();
  if (COMMON.has(lower) || /^(.)\1+$/.test(p) || /^(0123456789|1234567890|9876543210)+/.test(p)) {
    throw badRequest('הסיסמה נפוצה מדי. בחרו סיסמה אחרת', 'WEAK_PASSWORD');
  }
  const local = String(email).toLowerCase().split('@')[0];
  if ((local && local.length >= 4 && lower.includes(local)) || (name && lower.includes(String(name).toLowerCase().replace(/\s+/g, '')))) {
    throw badRequest('הסיסמה לא יכולה להכיל את האימייל או השם', 'WEAK_PASSWORD');
  }
}

const hashPassword = (p) => bcrypt.hash(String(p), COST);
const verifyPassword = (p, hash) => bcrypt.compare(String(p), hash);
// hash קבוע להשוואה כשהמשתמש לא קיים, כדי שזמן התגובה לא יחשוף אם החשבון קיים (S4)
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', COST);

module.exports = { validatePassword, hashPassword, verifyPassword, DUMMY_HASH, MIN_LENGTH };
