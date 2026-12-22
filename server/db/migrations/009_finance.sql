-- כספים: ספקים והוצאות (כולל תשלומים לספקים). ההכנסות נלקחות מטבלת payments הקיימת.
-- הוצאה היא רשומה כספית: לא נמחקת, רק מבוטלת בסימון (voided_at), ונשמרת 7 שנים (B9-B10).

CREATE TABLE IF NOT EXISTS suppliers (
  id           SERIAL PRIMARY KEY,
  name         TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  business_id  TEXT CHECK (business_id IS NULL OR length(business_id) <= 20),   -- ח.פ. / עוסק מורשה
  contact_name TEXT CHECK (contact_name IS NULL OR length(contact_name) <= 120),
  phone        TEXT CHECK (phone IS NULL OR length(phone) <= 30),
  email        TEXT CHECK (email IS NULL OR length(email) <= 254),
  category     TEXT CHECK (category IS NULL OR length(category) <= 60),       -- למשל: חנות חשמל, קבלן משנה
  notes        TEXT CHECK (notes IS NULL OR length(notes) <= 1000),
  is_active    BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS expenses (
  id              SERIAL PRIMARY KEY,
  expense_date    DATE NOT NULL DEFAULT CURRENT_DATE,                 -- תאריך החשבונית / ההוצאה
  supplier_id     INT REFERENCES suppliers(id),
  project_id      INT REFERENCES projects(id),                       -- אופציונלי: לחישוב רווחיות פרויקט
  category        TEXT NOT NULL CHECK (category IN ('materials','tools','vehicle','subcontractor','insurance','office','phone','salary','tax','other')),
  description     TEXT NOT NULL CHECK (length(description) BETWEEN 1 AND 300),
  amount          NUMERIC(12,2) NOT NULL CHECK (amount > 0),          -- סכום כולל מע"מ
  vat_amount      NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (vat_amount >= 0 AND vat_amount <= amount),
  invoice_number  TEXT CHECK (invoice_number IS NULL OR length(invoice_number) <= 40),
  -- תשלום לספק: unpaid = חוב פתוח לספק, paid = שולם
  status          TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid','unpaid')),
  due_date        DATE,
  paid_at         DATE,
  method          TEXT CHECK (method IS NULL OR method IN ('cash','check','transfer','credit','bit','standing_order')),
  notes           TEXT CHECK (notes IS NULL OR length(notes) <= 1000),
  voided_at       TIMESTAMPTZ,
  void_reason     TEXT CHECK (void_reason IS NULL OR length(void_reason) <= 300),
  created_by      INT REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (status = 'unpaid' OR paid_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses(expense_date);
CREATE INDEX IF NOT EXISTS idx_expenses_supplier ON expenses(supplier_id);
CREATE INDEX IF NOT EXISTS idx_expenses_project ON expenses(project_id);
