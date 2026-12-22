-- מערכת CRM לחשמלאי — סכמה ראשונית (13 טבלאות)
-- יש להריץ דרך: npm run migrate (קורא את הקובץ כ-UTF-8, לא דרך psql -c)

CREATE TABLE roles (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,          -- admin / office / worker / contractor
  label       TEXT NOT NULL
);

CREATE TABLE users (
  id                    SERIAL PRIMARY KEY,
  full_name             TEXT NOT NULL,
  email                 TEXT NOT NULL UNIQUE,
  phone                 TEXT,
  password_hash         TEXT NOT NULL,
  role_id               INT NOT NULL REFERENCES roles(id),
  is_active             BOOLEAN NOT NULL DEFAULT TRUE,
  must_change_password  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE customers (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  phone       TEXT,
  address     TEXT,
  email       TEXT,
  notes       TEXT,
  created_by  INT REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_customers_phone ON customers(phone);

CREATE TABLE projects (
  id               SERIAL PRIMARY KEY,
  customer_id      INT REFERENCES customers(id),
  name             TEXT NOT NULL,
  address          TEXT,
  work_type        TEXT,
  contract_amount  NUMERIC(12,2),
  start_date       DATE,
  end_date         DATE,
  status           TEXT NOT NULL DEFAULT 'planning'
                   CHECK (status IN ('planning','active','on_hold','completed','cancelled')),
  progress         INT NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
  notes            TEXT,
  created_by       INT REFERENCES users(id),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_projects_customer ON projects(customer_id);

CREATE TABLE leads (
  id                SERIAL PRIMARY KEY,
  customer_id       INT REFERENCES customers(id),
  name              TEXT NOT NULL,
  phone             TEXT,
  address           TEXT,
  work_type         TEXT,
  source            TEXT NOT NULL DEFAULT 'phone',
  status            TEXT NOT NULL DEFAULT 'new'
                    CHECK (status IN ('new','in_progress','quote_sent','approved','rejected','irrelevant')),
  notes             TEXT,
  next_followup_at  TIMESTAMPTZ,
  assigned_to       INT REFERENCES users(id),
  project_id        INT REFERENCES projects(id) ON DELETE SET NULL,
  created_by        INT REFERENCES users(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_leads_status ON leads(status);
CREATE INDEX idx_leads_followup ON leads(next_followup_at);

CREATE TABLE project_assignments (
  project_id   INT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id      INT NOT NULL REFERENCES users(id),
  assigned_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);
CREATE INDEX idx_assignments_user ON project_assignments(user_id);

CREATE TABLE quotes (
  id            SERIAL PRIMARY KEY,
  project_id    INT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  quote_number  TEXT NOT NULL UNIQUE,                  -- Q-YYYY-NNN
  subtotal      NUMERIC(12,2) NOT NULL DEFAULT 0,
  vat           NUMERIC(12,2) NOT NULL DEFAULT 0,
  total         NUMERIC(12,2) NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'draft'
                CHECK (status IN ('draft','sent','approved','rejected')),
  valid_until   DATE,
  notes         TEXT,
  sent_at       TIMESTAMPTZ,
  created_by    INT REFERENCES users(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_quotes_project ON quotes(project_id);

CREATE TABLE quote_items (
  id           SERIAL PRIMARY KEY,
  quote_id     INT NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
  description  TEXT NOT NULL,
  quantity     NUMERIC(12,2) DEFAULT 1,
  unit_price   NUMERIC(12,2) DEFAULT 0,
  line_total   NUMERIC(14,2) GENERATED ALWAYS AS (COALESCE(quantity,0) * COALESCE(unit_price,0)) STORED,
  sort_order   INT NOT NULL DEFAULT 0
);
CREATE INDEX idx_quote_items_quote ON quote_items(quote_id);

CREATE TABLE contracts (
  id          SERIAL PRIMARY KEY,
  project_id  INT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  quote_id    INT REFERENCES quotes(id),
  title       TEXT NOT NULL DEFAULT 'חוזה עבודה',
  amount      NUMERIC(12,2),
  file_url    TEXT,
  file_path   TEXT,
  status      TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent','signed','cancelled')),
  signed_at   TIMESTAMPTZ,
  notes       TEXT,
  created_by  INT REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- חוזה חתום אחד לכל היותר לפרויקט
CREATE UNIQUE INDEX uq_contracts_one_signed ON contracts(project_id) WHERE status = 'signed';

CREATE TABLE work_orders (
  id              SERIAL PRIMARY KEY,
  project_id      INT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title           TEXT NOT NULL,
  description     TEXT,
  assigned_to     INT REFERENCES users(id),
  scheduled_date  DATE,
  status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','done','cancelled')),
  completed_at    TIMESTAMPTZ,
  created_by      INT REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_work_orders_project ON work_orders(project_id);

CREATE TABLE progress_reports (
  id                SERIAL PRIMARY KEY,
  project_id        INT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  reported_by       INT REFERENCES users(id),
  report_date       DATE NOT NULL DEFAULT CURRENT_DATE,
  stage             TEXT,
  progress_percent  INT CHECK (progress_percent BETWEEN 0 AND 100),
  description       TEXT NOT NULL,
  issues            TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_progress_reports_project ON progress_reports(project_id, report_date);

CREATE TABLE payments (
  id              SERIAL PRIMARY KEY,
  project_id      INT NOT NULL REFERENCES projects(id),
  amount          NUMERIC(12,2) NOT NULL CHECK (amount > 0),
  payment_type    TEXT NOT NULL DEFAULT 'milestone' CHECK (payment_type IN ('advance','milestone','final','other')),
  method          TEXT NOT NULL DEFAULT 'transfer' CHECK (method IN ('cash','check','transfer','credit','bit')),
  paid_at         DATE NOT NULL DEFAULT CURRENT_DATE,
  receipt_number  TEXT UNIQUE,                         -- R-YYYY-NNN
  receipt_url     TEXT,
  notes           TEXT,
  voided_at       TIMESTAMPTZ,
  void_reason     TEXT,
  created_by      INT REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_payments_project ON payments(project_id);

CREATE TABLE documents (
  id              SERIAL PRIMARY KEY,
  project_id      INT NOT NULL REFERENCES projects(id),
  doc_group       UUID NOT NULL,
  version_number  INT NOT NULL,
  is_current      BOOLEAN NOT NULL DEFAULT TRUE,
  title           TEXT NOT NULL,
  category        TEXT NOT NULL DEFAULT 'other',
  file_path       TEXT NOT NULL,
  original_name   TEXT,
  mime_type       TEXT,
  size_bytes      BIGINT NOT NULL,
  sha256          CHAR(64) NOT NULL,
  uploaded_by     INT REFERENCES users(id),
  voided_at       TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (doc_group, version_number)
);
CREATE UNIQUE INDEX uq_documents_current ON documents(doc_group) WHERE is_current;
CREATE INDEX idx_documents_project ON documents(project_id);
