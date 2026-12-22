-- יומן מיילים שנשלחו מהמערכת (מסמכים ונתונים כספיים ללקוחות)
CREATE TABLE email_log (
  id           SERIAL PRIMARY KEY,
  project_id   INT REFERENCES projects(id) ON DELETE SET NULL,
  sent_by      INT REFERENCES users(id),
  to_emails    TEXT NOT NULL,
  subject      TEXT NOT NULL,
  contents     JSONB NOT NULL DEFAULT '{}'::jsonb,   -- מה נשלח: הצעות, קבלות, מסמכים, סיכום כספי
  status       TEXT NOT NULL CHECK (status IN ('sent','failed')),
  error        TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_email_log_project ON email_log(project_id, created_at DESC);
