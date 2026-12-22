-- התאמה לענן (Vercel): אין דיסק קבוע ויש כמה עותקי שרת במקביל.
-- 1) קבצים נשמרים במסד (פרטי, בלי קישור ציבורי, S19). בהרצה מקומית ממשיכים להישמר בדיסק.
CREATE TABLE IF NOT EXISTS stored_files (
  path        TEXT PRIMARY KEY CHECK (length(path) <= 300),
  project_id  INT,
  data        BYTEA NOT NULL,
  size_bytes  INT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_stored_files_project ON stored_files(project_id);

-- 2) הגבלת קצב משותפת לכל העותקים (S3)
CREATE TABLE IF NOT EXISTS rate_limit_hits (
  key       TEXT PRIMARY KEY CHECK (length(key) <= 200),
  count     INT NOT NULL,
  reset_at  TIMESTAMPTZ NOT NULL
);

CREATE OR REPLACE FUNCTION purge_rate_limits() RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  DELETE FROM rate_limit_hits WHERE reset_at < now();
$$;
REVOKE ALL ON FUNCTION purge_rate_limits() FROM PUBLIC;
