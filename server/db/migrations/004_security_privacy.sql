-- אבטחה ופרטיות (לפי skill legal-security-compliance)

-- ניהול סשן, נעילה ואימות דו-שלבי
ALTER TABLE users
  ADD COLUMN token_version   INT NOT NULL DEFAULT 0,        -- העלאה מבטלת את כל הסשנים (יציאה, החלפת סיסמה, השבתה)
  ADD COLUMN failed_logins   INT NOT NULL DEFAULT 0,
  ADD COLUMN locked_until    TIMESTAMPTZ,
  ADD COLUMN last_login_at   TIMESTAMPTZ,
  ADD COLUMN totp_secret     TEXT,                          -- מוצפן (AES-256-GCM)
  ADD COLUMN totp_enabled    BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN password_changed_at TIMESTAMPTZ;

-- יומן ביקורת וגישה. האפליקציה רשאית רק להוסיף ולקרוא (ראו db/grants.sql), כך שאי אפשר לזייף או למחוק רשומות
CREATE TABLE audit_log (
  id          BIGSERIAL PRIMARY KEY,
  user_id     INT REFERENCES users(id) ON DELETE SET NULL,
  user_label  TEXT,
  action      TEXT NOT NULL,          -- למשל auth.login, auth.login_failed, payment.receipt, api.access
  entity      TEXT,
  entity_id   TEXT,
  ip          TEXT,
  meta        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_created ON audit_log(created_at DESC);
CREATE INDEX idx_audit_entity ON audit_log(entity, entity_id);
CREATE INDEX idx_audit_user ON audit_log(user_id, created_at DESC);

-- מחיקת יומנים ישנים מ-24 חודשים (תקופת השמירה). רצה בהרשאות הבעלים, כי לאפליקציה אין הרשאת DELETE על היומן
CREATE OR REPLACE FUNCTION purge_old_audit_log() RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n INT;
BEGIN
  DELETE FROM audit_log WHERE created_at < now() - INTERVAL '24 months';
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;

-- פרטיות: אנונימיזציה של לקוח או ליד (זכות מחיקה), ושמירה של מסמכים כספיים שחובה לשמור על פי דין
ALTER TABLE customers ADD COLUMN anonymized_at TIMESTAMPTZ;
ALTER TABLE leads ADD COLUMN anonymized_at TIMESTAMPTZ;

-- הגבלות אורך בצד המסד (הגנה נוספת מעבר לולידציה בשרת)
ALTER TABLE customers ADD CONSTRAINT chk_customers_len CHECK (length(name) <= 200 AND length(coalesce(notes,'')) <= 5000);
ALTER TABLE leads ADD CONSTRAINT chk_leads_len CHECK (length(name) <= 200 AND length(coalesce(notes,'')) <= 5000);

-- מסמכים נמחקים פיזית רק בשרשור, כשמנהל מוחק פרויקט שגוי בלי תשלומים וחוזה חתום.
-- לאפליקציה אין הרשאת DELETE ישירה על documents
ALTER TABLE documents DROP CONSTRAINT documents_project_id_fkey;
ALTER TABLE documents ADD CONSTRAINT documents_project_id_fkey FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE;
