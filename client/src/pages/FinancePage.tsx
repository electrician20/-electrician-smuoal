import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { date, money, today } from '../lib/format';
import { PAYMENT_METHOD, PAYMENT_TYPE } from '../lib/labels';
import type { Project } from '../lib/types';
import { errMsg, useApi } from '../lib/useApi';
import { Badge, Empty, ErrorBox, Field, Modal, PageHeader, Spinner, StatCard, Tabs, useToast } from '../components/ui';
import { ExportButton } from '../components/ExportButton';
import { MonthlyChart } from '../components/MonthlyChart';
import { Icon } from '../components/icons';

/* ---------- סוגים ותוויות ---------- */
export const EXPENSE_CATEGORY: Record<string, string> = {
  materials: 'חומרים', tools: 'כלים וציוד', vehicle: 'רכב ודלק', subcontractor: 'קבלני משנה', insurance: 'ביטוח',
  office: 'משרד', phone: 'טלפון ותקשורת', salary: 'שכר', tax: 'מסים ואגרות', other: 'אחר',
};
const EXPENSE_METHOD: Record<string, string> = { ...PAYMENT_METHOD, standing_order: 'הוראת קבע' };

interface Summary {
  from: string; to: string;
  income: number; income_count: number;
  expenses: number; expenses_count: number; expenses_vat: number;
  net: number;
  owed_to_suppliers: number; owed_count: number; overdue_count: number;
  months: { month: string; income: number; expenses: number }[];
  by_category: { category: string; total: number; count: number }[];
}
interface Supplier {
  id: number; name: string; business_id: string | null; contact_name: string | null; phone: string | null; email: string | null;
  category: string | null; notes: string | null; is_active: boolean;
  balance_owed: number; total_purchases: number; last_purchase: string | null;
}
interface Expense {
  id: number; expense_date: string; supplier_id: number | null; supplier_name: string | null;
  project_id: number | null; project_name: string | null; category: string; description: string;
  amount: string | number; vat_amount: string | number; invoice_number: string | null;
  status: 'paid' | 'unpaid'; due_date: string | null; paid_at: string | null; method: string | null; notes: string | null;
  voided_at: string | null; void_reason: string | null;
}
interface IncomeRow {
  id: number; amount: string | number; paid_at: string; method: string; payment_type: string; receipt_number: string | null;
  project_id: number; project_name: string; customer_name: string | null;
}

type TabId = 'summary' | 'expenses' | 'suppliers' | 'income';
const yearStart = () => `${today().slice(0, 4)}-01-01`;

/* ---------- טווח תאריכים ---------- */
function RangeBar({ from, to, onChange }: { from: string; to: string; onChange: (from: string, to: string) => void }) {
  const t = today();
  const monthStart = `${t.slice(0, 8)}01`;
  const d12 = new Date();
  d12.setMonth(d12.getMonth() - 11, 1);
  const last12 = d12.toISOString().slice(0, 10);
  const presets = [
    { label: 'החודש', from: monthStart, to: t },
    { label: 'השנה', from: yearStart(), to: t },
    { label: '12 חודשים', from: last12, to: t },
  ];
  return (
    <div className="mb-5 flex flex-wrap items-end gap-3" role="group" aria-label="טווח תאריכים">
      <Field label="מתאריך"><input className="input" type="date" value={from} max={to} onChange={(e) => e.target.value && onChange(e.target.value, to)} /></Field>
      <Field label="עד תאריך"><input className="input" type="date" value={to} min={from} onChange={(e) => e.target.value && onChange(from, e.target.value)} /></Field>
      <div className="flex gap-1">
        {presets.map((p) => (
          <button key={p.label} type="button" className={`btn-sm btn ${p.from === from && p.to === to ? 'bg-brand-700 text-white' : 'btn-secondary'}`} onClick={() => onChange(p.from, p.to)} aria-pressed={p.from === from && p.to === to}>
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- הדף ---------- */
export function FinancePage() {
  const [tab, setTab] = useState<TabId>('summary');
  const [from, setFrom] = useState(yearStart());
  const [to, setTo] = useState(today());
  const qs = `from=${from}&to=${to}`;
  const summary = useApi<Summary>(`/finance/summary?${qs}`);
  const s = summary.data;

  return (
    <>
      <PageHeader
        title="כספים"
        subtitle="הכנסות מלקוחות, הוצאות ותשלומים לספקים. ההכנסות נלקחות מהתשלומים שנרשמו בפרויקטים."
        actions={<ExportButton path={`/export/expenses?${qs}`} filename="הוצאות" label="ייצוא הוצאות לאקסל" />}
      />
      <RangeBar from={from} to={to} onChange={(f, t) => { setFrom(f); setTo(t); }} />

      {summary.error && <ErrorBox message={summary.error} onRetry={summary.reload} />}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="הכנסות" icon="money" tone="brand" value={s ? money(s.income) : '…'} hint={s && `${s.income_count} תשלומים מלקוחות`} />
        <StatCard label="הוצאות" icon="doc" tone="gold" value={s ? money(s.expenses) : '…'} hint={s && `${s.expenses_count} הוצאות · מע״מ תשומות ${money(s.expenses_vat)}`} />
        <StatCard label="רווח (הכנסות פחות הוצאות)" icon="check" tone={s && s.net < 0 ? 'red' : 'green'} value={s ? money(s.net) : '…'} />
        <StatCard
          label="חוב פתוח לספקים"
          icon="alert"
          tone={s && s.overdue_count > 0 ? 'red' : 'gold'}
          value={s ? money(s.owed_to_suppliers) : '…'}
          hint={s && (s.overdue_count ? `${s.overdue_count} באיחור · סה״כ ${s.owed_count} חשבוניות` : `${s.owed_count} חשבוניות לתשלום`)}
        />
      </div>

      <Tabs<TabId>
        label="אזורי כספים"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'summary', label: 'סיכום' },
          { id: 'expenses', label: 'הוצאות ותשלומים לספקים' },
          { id: 'suppliers', label: 'ספקים' },
          { id: 'income', label: 'הכנסות' },
        ]}
      />
      <div className="mt-4">
        {tab === 'summary' && (s ? <SummaryTab s={s} /> : <Spinner />)}
        {tab === 'expenses' && <ExpensesTab qs={qs} onChange={summary.reload} />}
        {tab === 'suppliers' && <SuppliersTab onChange={summary.reload} />}
        {tab === 'income' && <IncomeTab qs={qs} />}
      </div>
    </>
  );
}

/* ---------- סיכום ---------- */
function SummaryTab({ s }: { s: Summary }) {
  const maxCat = Math.max(1, ...s.by_category.map((c) => c.total));
  return (
    <div className="grid gap-6 xl:grid-cols-3">
      <section className="card p-5 xl:col-span-2" aria-labelledby="monthly-h">
        <h2 id="monthly-h" className="section-title mb-3">הכנסות מול הוצאות לפי חודש</h2>
        {s.months.some((m) => m.income || m.expenses) ? <MonthlyChart months={s.months} /> : <Empty title="אין עדיין הכנסות או הוצאות בטווח הזה" icon="money" />}
        {/* תצוגת טבלה: המספרים המדויקים (נגישות, והמקום לבדוק ערכים) */}
        <details className="mt-4 rounded-xl bg-slate-50 p-3 text-sm">
          <summary className="cursor-pointer font-medium text-slate-700">הצגה כטבלה</summary>
          <div className="mt-2 overflow-x-auto">
            <table className="table">
              <thead><tr><th scope="col">חודש</th><th scope="col">הכנסות</th><th scope="col">הוצאות</th><th scope="col">רווח</th></tr></thead>
              <tbody>
                {s.months.map((m) => (
                  <tr key={m.month}>
                    <th scope="row" className="font-medium">{monthLabel(m.month)}</th>
                    <td>{money(m.income)}</td>
                    <td>{money(m.expenses)}</td>
                    <td className={m.income - m.expenses < 0 ? 'text-red-700' : ''}>{money(m.income - m.expenses)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section className="card p-5" aria-labelledby="cat-h">
        <h2 id="cat-h" className="section-title mb-3">הוצאות לפי סוג</h2>
        {!s.by_category.length ? <Empty title="אין הוצאות בטווח" /> : (
          <ul className="space-y-3">
            {s.by_category.map((c) => (
              <li key={c.category}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="text-slate-800">{EXPENSE_CATEGORY[c.category] || c.category}</span>
                  <span className="font-medium text-slate-900">{money(c.total)}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-100" aria-hidden>
                  <div className="h-2 rounded-full bg-gold-400" style={{ width: `${(c.total / maxCat) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export const monthLabel = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('he-IL', { month: 'short', year: '2-digit' });
};

/* ---------- הוצאות ותשלומים לספקים ---------- */
function ExpensesTab({ qs, onChange }: { qs: string; onChange: () => void }) {
  const [status, setStatus] = useState<'' | 'unpaid' | 'paid'>('');
  const [category, setCategory] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const filter = `${status === 'unpaid' ? '' : qs}&status=${status}&category=${category}&supplier_id=${supplierId}`;
  const list = useApi<Expense[]>(`/finance/expenses?${filter}`);
  const suppliers = useApi<Supplier[]>('/finance/suppliers');
  const [editing, setEditing] = useState<Expense | 'new' | null>(null);
  const [paying, setPaying] = useState<Expense | null>(null);
  const [voiding, setVoiding] = useState<Expense | null>(null);

  const refresh = () => { list.reload(); suppliers.reload(); onChange(); };
  const total = (list.data || []).reduce((n, e) => n + Number(e.amount), 0);

  return (
    <section className="card">
      <div className="flex flex-wrap items-end gap-3 border-b border-slate-200 px-4 py-3">
        <Field label="מצב">
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="">הכל (בטווח התאריכים)</option>
            <option value="unpaid">לא שולם לספק (כל החובות הפתוחים)</option>
            <option value="paid">שולם</option>
          </select>
        </Field>
        <Field label="סוג">
          <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">כל הסוגים</option>
            {Object.entries(EXPENSE_CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="ספק">
          <select className="input" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
            <option value="">כל הספקים</option>
            {(suppliers.data || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </Field>
        <button className="btn-primary mr-auto" onClick={() => setEditing('new')}><Icon name="plus" className="h-4 w-4" />הוצאה חדשה</button>
      </div>

      {list.error && <div className="p-4"><ErrorBox message={list.error} onRetry={list.reload} /></div>}
      {list.loading && !list.data ? <Spinner /> : !list.data?.length ? <Empty title="אין הוצאות להצגה" /> : (
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr>
                <th scope="col">תאריך</th><th scope="col">ספק</th><th scope="col">תיאור</th><th scope="col">סוג</th>
                <th scope="col">סכום</th><th scope="col">תשלום לספק</th><th scope="col" />
              </tr>
            </thead>
            <tbody>
              {list.data.map((e) => {
                const overdue = e.status === 'unpaid' && e.due_date && e.due_date < today();
                return (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap">{date(e.expense_date)}</td>
                    <td>{e.supplier_name || <span className="text-slate-400">—</span>}</td>
                    <td>
                      {e.description}
                      {(e.invoice_number || e.project_name) && (
                        <span className="block text-xs text-slate-500">
                          {e.invoice_number && <>חשבונית {e.invoice_number}</>}
                          {e.invoice_number && e.project_name && ' · '}
                          {e.project_id && <Link className="underline" to={`/projects/${e.project_id}`}>{e.project_name}</Link>}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap">{EXPENSE_CATEGORY[e.category]}</td>
                    <td className="whitespace-nowrap font-medium">{money(e.amount)}</td>
                    <td className="whitespace-nowrap">
                      {e.status === 'paid'
                        ? <Badge tone="green">שולם {e.paid_at && date(e.paid_at)}</Badge>
                        : <Badge tone={overdue ? 'red' : 'amber'}>{overdue ? 'באיחור' : 'לא שולם'}{e.due_date && ` · עד ${date(e.due_date)}`}</Badge>}
                    </td>
                    <td>
                      <div className="flex justify-end gap-1">
                        {e.status === 'unpaid' && <button className="btn-primary btn-sm" onClick={() => setPaying(e)}>סימון כשולם</button>}
                        <button className="btn-secondary btn-sm" onClick={() => setEditing(e)}>עריכה</button>
                        <button className="btn-ghost btn-sm text-red-600" onClick={() => setVoiding(e)}>ביטול</button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr><th scope="row" colSpan={4} className="text-left">סה״כ ברשימה</th><td className="font-bold">{money(total)}</td><td colSpan={2} /></tr>
            </tfoot>
          </table>
        </div>
      )}

      {editing && (
        <ExpenseModal
          expense={editing === 'new' ? null : editing}
          suppliers={(suppliers.data || []).filter((s) => s.is_active || (editing !== 'new' && s.id === editing.supplier_id))}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); refresh(); }}
          onSupplierAdded={suppliers.reload}
        />
      )}
      {paying && <PayModal expense={paying} onClose={() => setPaying(null)} onSaved={() => { setPaying(null); refresh(); }} />}
      {voiding && <VoidModal expense={voiding} onClose={() => setVoiding(null)} onSaved={() => { setVoiding(null); refresh(); }} />}
    </section>
  );
}

function ExpenseModal({ expense, suppliers, onClose, onSaved, onSupplierAdded }: {
  expense: Expense | null; suppliers: Supplier[]; onClose: () => void; onSaved: () => void; onSupplierAdded: () => void;
}) {
  const toast = useToast();
  const projects = useApi<Project[]>('/projects');
  const [f, setF] = useState({
    expense_date: expense?.expense_date?.slice(0, 10) || today(),
    supplier_id: expense?.supplier_id ? String(expense.supplier_id) : '',
    project_id: expense?.project_id ? String(expense.project_id) : '',
    category: expense?.category || 'materials',
    description: expense?.description || '',
    amount: expense ? String(Number(expense.amount)) : '',
    vat_amount: expense ? String(Number(expense.vat_amount)) : '',
    invoice_number: expense?.invoice_number || '',
    status: expense?.status || 'paid',
    due_date: expense?.due_date?.slice(0, 10) || '',
    paid_at: expense?.paid_at?.slice(0, 10) || '',
    method: expense?.method || 'transfer',
    notes: expense?.notes || '',
  });
  const [vatAuto, setVatAuto] = useState(!expense);
  const [addingSupplier, setAddingSupplier] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));

  // מע"מ אוטומטי מתוך סכום כולל מע"מ (18%). אפשר לבטל ולהקליד ידנית (למשל ספק פטור)
  const setAmount = (v: string) => {
    setF((x) => ({ ...x, amount: v, vat_amount: vatAuto && v ? String(Math.round((Number(v) * 18 / 118) * 100) / 100) : x.vat_amount }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body = { ...f, supplier_id: f.supplier_id || null, project_id: f.project_id || null, vat_amount: f.vat_amount || 0 };
    try {
      if (expense) await api.put(`/finance/expenses/${expense.id}`, body);
      else await api.post('/finance/expenses', body);
      toast(expense ? 'ההוצאה עודכנה' : 'ההוצאה נרשמה');
      onSaved();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} wide title={expense ? 'עריכת הוצאה' : 'הוצאה חדשה'}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="תאריך החשבונית" required><input className="input" type="date" value={f.expense_date} onChange={(e) => set('expense_date', e.target.value)} required /></Field>
          <Field label="סוג הוצאה" required>
            <select className="input" value={f.category} onChange={(e) => set('category', e.target.value)}>
              {Object.entries(EXPENSE_CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="ספק">
            <div className="flex gap-1">
              <select className="input" value={f.supplier_id} onChange={(e) => set('supplier_id', e.target.value)}>
                <option value="">ללא ספק</option>
                {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <button type="button" className="btn-secondary btn-sm shrink-0" onClick={() => setAddingSupplier(true)} aria-label="ספק חדש" title="ספק חדש"><Icon name="plus" className="h-4 w-4" /></button>
            </div>
          </Field>
        </div>
        <Field label="תיאור" required><input className="input" value={f.description} onChange={(e) => set('description', e.target.value)} required maxLength={300} placeholder="למשל: כבלים ומפסקים לפרויקט כהן" /></Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="סכום כולל מע״מ (₪)" required><input className="input" type="number" min="0.01" step="0.01" value={f.amount} onChange={(e) => setAmount(e.target.value)} required /></Field>
          <Field label="מתוכו מע״מ (₪)">
            <input className="input" type="number" min="0" step="0.01" value={f.vat_amount} onChange={(e) => { setVatAuto(false); set('vat_amount', e.target.value); }} />
          </Field>
          <Field label="מספר חשבונית"><input className="input" dir="ltr" value={f.invoice_number} onChange={(e) => set('invoice_number', e.target.value)} maxLength={40} /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" className="h-4 w-4 accent-brand-700" checked={vatAuto} onChange={(e) => { setVatAuto(e.target.checked); if (e.target.checked) setAmount(f.amount); }} />
          חישוב מע״מ אוטומטי (18% מתוך הסכום). לבטל עבור ספק פטור או הוצאה בלי מע״מ.
        </label>
        <Field label="שיוך לפרויקט (לא חובה)">
          <select className="input" value={f.project_id} onChange={(e) => set('project_id', e.target.value)}>
            <option value="">ללא פרויקט</option>
            {(projects.data || []).map((p) => <option key={p.id} value={p.id}>{p.name}{p.customer_name ? ` · ${p.customer_name}` : ''}</option>)}
          </select>
        </Field>

        <fieldset className="rounded-xl border border-slate-200 p-3">
          <legend className="px-1 text-sm font-semibold text-slate-800">תשלום לספק</legend>
          <div className="mb-3 flex gap-4 text-sm">
            <label className="flex items-center gap-2"><input type="radio" name="st" className="accent-brand-700" checked={f.status === 'paid'} onChange={() => set('status', 'paid')} />שולם</label>
            <label className="flex items-center gap-2"><input type="radio" name="st" className="accent-brand-700" checked={f.status === 'unpaid'} onChange={() => set('status', 'unpaid')} />עוד לא שולם (חוב לספק)</label>
          </div>
          {f.status === 'paid' ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="תאריך תשלום"><input className="input" type="date" value={f.paid_at} onChange={(e) => set('paid_at', e.target.value)} /></Field>
              <Field label="אמצעי תשלום">
                <select className="input" value={f.method} onChange={(e) => set('method', e.target.value)}>
                  {Object.entries(EXPENSE_METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Field>
            </div>
          ) : (
            <Field label="לשלם עד" hint="יופיע כ״באיחור״ אחרי התאריך"><input className="input sm:max-w-xs" type="date" value={f.due_date} onChange={(e) => set('due_date', e.target.value)} /></Field>
          )}
        </fieldset>
        <Field label="הערות"><textarea className="input" rows={2} value={f.notes} onChange={(e) => set('notes', e.target.value)} maxLength={1000} /></Field>
        {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
        <div className="flex gap-2">
          <button className="btn-primary" disabled={busy}>{busy ? 'שומר…' : 'שמירה'}</button>
          <button type="button" className="btn-secondary" onClick={onClose}>ביטול</button>
        </div>
      </form>
      {addingSupplier && (
        <SupplierModal
          supplier={null}
          onClose={() => setAddingSupplier(false)}
          onSaved={(s) => { setAddingSupplier(false); onSupplierAdded(); set('supplier_id', String(s.id)); }}
        />
      )}
    </Modal>
  );
}

function PayModal({ expense, onClose, onSaved }: { expense: Expense; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [paidAt, setPaidAt] = useState(today());
  const [method, setMethod] = useState('transfer');
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post(`/finance/expenses/${expense.id}/pay`, { paid_at: paidAt, method });
      toast('התשלום לספק נרשם');
      onSaved();
    } catch (err) {
      setError(errMsg(err));
    }
  };
  return (
    <Modal open onClose={onClose} title="רישום תשלום לספק">
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm text-slate-700">{expense.supplier_name || 'ללא ספק'} · {expense.description} · <b>{money(expense.amount)}</b></p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="תאריך תשלום" required><input className="input" type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} required /></Field>
          <Field label="אמצעי תשלום">
            <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
              {Object.entries(EXPENSE_METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
        </div>
        {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
        <div className="flex gap-2"><button className="btn-primary">שמירה</button><button type="button" className="btn-secondary" onClick={onClose}>ביטול</button></div>
      </form>
    </Modal>
  );
}

function VoidModal({ expense, onClose, onSaved }: { expense: Expense; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post(`/finance/expenses/${expense.id}/void`, { reason });
      toast('ההוצאה בוטלה');
      onSaved();
    } catch (err) {
      setError(errMsg(err));
    }
  };
  return (
    <Modal open onClose={onClose} title="ביטול הוצאה">
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm text-slate-700">
          ההוצאה "{expense.description}" ({money(expense.amount)}) תבוטל ולא תיספר בסיכומים. היא לא נמחקת: רשומות כספיות נשמרות 7 שנים לפי חוק.
        </p>
        <Field label="סיבת הביטול" required><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} required maxLength={300} placeholder="למשל: נרשם פעמיים" /></Field>
        {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
        <div className="flex gap-2"><button className="btn-danger">ביטול ההוצאה</button><button type="button" className="btn-secondary" onClick={onClose}>חזרה</button></div>
      </form>
    </Modal>
  );
}

/* ---------- ספקים ---------- */
function SuppliersTab({ onChange }: { onChange: () => void }) {
  const list = useApi<Supplier[]>('/finance/suppliers');
  const [editing, setEditing] = useState<Supplier | 'new' | null>(null);
  return (
    <section className="card">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <h2 className="font-semibold">ספקים</h2>
        <button className="btn-primary btn-sm" onClick={() => setEditing('new')}><Icon name="plus" className="h-4 w-4" />ספק חדש</button>
      </div>
      {list.error && <div className="p-4"><ErrorBox message={list.error} onRetry={list.reload} /></div>}
      {list.loading && !list.data ? <Spinner /> : !list.data?.length ? <Empty title="עדיין אין ספקים" icon="customers">אפשר להוסיף ספק כאן או ישירות מתוך הוצאה חדשה.</Empty> : (
        <div className="overflow-x-auto">
          <table className="table">
            <thead><tr><th scope="col">ספק</th><th scope="col">איש קשר</th><th scope="col">טלפון</th><th scope="col">סה״כ רכישות</th><th scope="col">יתרה לתשלום</th><th scope="col">רכישה אחרונה</th><th scope="col" /></tr></thead>
            <tbody>
              {list.data.map((s) => (
                <tr key={s.id} className={s.is_active ? '' : 'opacity-60'}>
                  <td>
                    <span className="font-medium">{s.name}</span>
                    {!s.is_active && <Badge tone="gray">לא פעיל</Badge>}
                    {(s.category || s.business_id) && <span className="block text-xs text-slate-500">{[s.category, s.business_id && `ח.פ. ${s.business_id}`].filter(Boolean).join(' · ')}</span>}
                  </td>
                  <td>{s.contact_name || '—'}</td>
                  <td dir="ltr" className="text-right">{s.phone ? <a className="underline" href={`tel:${s.phone.replace(/[^\d+]/g, '')}`}>{s.phone}</a> : '—'}</td>
                  <td>{money(s.total_purchases)}</td>
                  <td className={s.balance_owed > 0 ? 'font-semibold text-red-700' : ''}>{money(s.balance_owed)}</td>
                  <td>{s.last_purchase ? date(s.last_purchase) : '—'}</td>
                  <td><div className="flex justify-end"><button className="btn-secondary btn-sm" onClick={() => setEditing(s)}>עריכה</button></div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && (
        <SupplierModal
          supplier={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); list.reload(); onChange(); }}
        />
      )}
    </section>
  );
}

function SupplierModal({ supplier, onClose, onSaved }: { supplier: Supplier | null; onClose: () => void; onSaved: (s: Supplier) => void }) {
  const toast = useToast();
  const [f, setF] = useState({
    name: supplier?.name || '', business_id: supplier?.business_id || '', contact_name: supplier?.contact_name || '',
    phone: supplier?.phone || '', email: supplier?.email || '', category: supplier?.category || '', notes: supplier?.notes || '',
    is_active: supplier ? supplier.is_active : true,
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    e.stopPropagation(); // חלון בתוך חלון: לא לשלוח את טופס ההוצאה
    setBusy(true);
    setError(null);
    try {
      const s = supplier ? await api.put<Supplier>(`/finance/suppliers/${supplier.id}`, f) : await api.post<Supplier>('/finance/suppliers', f);
      toast(supplier ? 'הספק עודכן' : 'הספק נוסף');
      onSaved(s);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open onClose={onClose} title={supplier ? 'עריכת ספק' : 'ספק חדש'}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="שם הספק" required><input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} required maxLength={120} autoFocus /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="ח.פ. / עוסק מורשה"><input className="input" dir="ltr" value={f.business_id} onChange={(e) => set('business_id', e.target.value)} maxLength={20} /></Field>
          <Field label="תחום" hint="למשל: חנות חשמל, קבלן משנה"><input className="input" value={f.category} onChange={(e) => set('category', e.target.value)} maxLength={60} /></Field>
          <Field label="איש קשר"><input className="input" value={f.contact_name} onChange={(e) => set('contact_name', e.target.value)} maxLength={120} /></Field>
          <Field label="טלפון"><input className="input" type="tel" dir="ltr" value={f.phone} onChange={(e) => set('phone', e.target.value)} maxLength={30} /></Field>
        </div>
        <Field label="אימייל"><input className="input" type="email" dir="ltr" value={f.email} onChange={(e) => set('email', e.target.value)} maxLength={254} /></Field>
        <Field label="הערות"><textarea className="input" rows={2} value={f.notes} onChange={(e) => set('notes', e.target.value)} maxLength={1000} /></Field>
        {supplier && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-brand-700" checked={f.is_active} onChange={(e) => set('is_active', e.target.checked)} />
            ספק פעיל (ספק לא פעיל לא מופיע בבחירה בהוצאה חדשה)
          </label>
        )}
        {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
        <div className="flex gap-2"><button className="btn-primary" disabled={busy}>{busy ? 'שומר…' : 'שמירה'}</button><button type="button" className="btn-secondary" onClick={onClose}>ביטול</button></div>
      </form>
    </Modal>
  );
}

/* ---------- הכנסות ---------- */
function IncomeTab({ qs }: { qs: string }) {
  const list = useApi<IncomeRow[]>(`/finance/income?${qs}`);
  const total = (list.data || []).reduce((n, r) => n + Number(r.amount), 0);
  return (
    <section className="card">
      <div className="border-b border-slate-200 px-4 py-3">
        <h2 className="font-semibold">הכנסות מלקוחות</h2>
        <p className="text-sm text-slate-600">התשלומים שנרשמו בלשונית "תשלומים" של כל פרויקט. רישום תשלום חדש נעשה מתוך הפרויקט.</p>
      </div>
      {list.error && <div className="p-4"><ErrorBox message={list.error} onRetry={list.reload} /></div>}
      {list.loading && !list.data ? <Spinner /> : !list.data?.length ? <Empty title="אין הכנסות בטווח הזה" icon="money" /> : (
        <div className="overflow-x-auto">
          <table className="table">
            <thead><tr><th scope="col">תאריך</th><th scope="col">לקוח</th><th scope="col">פרויקט</th><th scope="col">סוג</th><th scope="col">אמצעי</th><th scope="col">אסמכתא</th><th scope="col">סכום</th></tr></thead>
            <tbody>
              {list.data.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap">{date(r.paid_at)}</td>
                  <td>{r.customer_name || '—'}</td>
                  <td><Link className="underline" to={`/projects/${r.project_id}?tab=payments`}>{r.project_name}</Link></td>
                  <td>{PAYMENT_TYPE[r.payment_type] || r.payment_type}</td>
                  <td>{PAYMENT_METHOD[r.method] || r.method}</td>
                  <td dir="ltr" className="text-right font-mono text-xs">{r.receipt_number || '—'}</td>
                  <td className="font-medium">{money(r.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><th scope="row" colSpan={6} className="text-left">סה״כ</th><td className="font-bold">{money(total)}</td></tr></tfoot>
          </table>
        </div>
      )}
    </section>
  );
}
