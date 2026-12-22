-- אימות דו-שלבי בקוד שנשלח למייל, למשתמשים בלי טלפון חכם (S5).
-- totp_enabled נשאר הדגל "אימות דו-שלבי פעיל". mfa_method קובע איך מגיע הקוד.
ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_method TEXT NOT NULL DEFAULT 'totp'
  CHECK (mfa_method IN ('totp', 'email'));
-- הקוד לא נשמר גלוי: רק HMAC שלו, עם תוקף קצר ומונה ניסיונות
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_otp_hash TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_otp_expires TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_otp_attempts INT NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_otp_sent_at TIMESTAMPTZ;
