-- הגדרות מערכת שנערכות מתוך הממשק (מסך "הגדרות" של המנהל): מייל, תמלול.
-- ערך כאן גובר על הערך המקביל בקובץ .env. סודות (סיסמאות, מפתחות API) לעולם אינם מוחזרים לממשק.
CREATE TABLE app_settings (
  key         TEXT PRIMARY KEY,
  value       TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by  INT REFERENCES users(id) ON DELETE SET NULL
);
