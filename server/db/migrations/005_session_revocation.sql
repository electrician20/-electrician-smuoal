-- ביטול סשן בודד ביציאה (security S9). החלפת סיסמה או השבתה מבטלות את כל הסשנים דרך users.token_version
CREATE TABLE revoked_sessions (
  jti         TEXT PRIMARY KEY,
  user_id     INT REFERENCES users(id) ON DELETE CASCADE,
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_revoked_sessions_expires ON revoked_sessions(expires_at);

-- ניקוי רשומות שפג תוקפן (נקרא מתוך משימת השמירה היומית). רץ בהרשאות הבעלים
CREATE OR REPLACE FUNCTION purge_expired_sessions() RETURNS INT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n INT;
BEGIN
  DELETE FROM revoked_sessions WHERE expires_at < now();
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
