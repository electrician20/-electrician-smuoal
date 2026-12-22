import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { date, money } from '../lib/format';
import { PROJECT_STATUS, WORK_TYPES } from '../lib/labels';
import type { Customer, Project } from '../lib/types';
import { errMsg, useApi } from '../lib/useApi';
import { Empty, ErrorBox, Field, Modal, PageHeader, Spinner, StatusBadge, useToast } from '../components/ui';
import { VoiceTextarea } from '../components/VoiceTextarea';
import { DeleteButton } from '../components/DeleteButton';
import { ExportButton } from '../components/ExportButton';

const FILTERS = [
  { key: 'open', label: 'פתוחים', value: 'planning,active,on_hold' },
  { key: 'active', label: 'פעילים', value: 'active' },
  { key: 'planning', label: 'בתכנון', value: 'planning' },
  { key: 'done', label: 'הושלמו / בוטלו', value: 'completed,cancelled' },
  { key: 'all', label: 'הכול', value: '' },
];

export function ProgressBar({ value }: { value: number }) {
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-200">
        <div className="h-full rounded-full bg-brand-500" style={{ width: `${value}%` }} />
      </div>
      <span className="text-xs text-slate-600">{value}%</span>
    </div>
  );
}

export function ProjectsPage() {
  const { hasRole } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [filter, setFilter] = useState('open');
  const [q, setQ] = useState('');
  const qs = new URLSearchParams();
  const status = FILTERS.find((f) => f.key === filter)!.value;
  if (status) qs.set('status', status);
  if (q.trim()) qs.set('q', q.trim());
  const { data, error, loading, reload } = useApi<Project[]>(`/projects?${qs}`);
  const creating = params.get('new') === '1';
  const closeCreate = () => setParams({});

  return (
    <>
      <PageHeader
        title="פרויקטים"
        actions={hasRole('admin', 'office') && (
          <>
            <ExportButton path="/export/projects" filename="פרויקטים" />
            <ExportButton path="/export/payments" filename="תשלומים" label="ייצוא תשלומים" />
            <button className="btn-primary" onClick={() => setParams({ new: '1' })}>+ פרויקט חדש</button>
          </>
        )}
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button key={f.key} className={filter === f.key ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} onClick={() => setFilter(f.key)}>{f.label}</button>
        ))}
        <input className="input max-w-xs sm:ms-auto" placeholder="חיפוש פרויקט / לקוח / כתובת" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {error && <ErrorBox message={error} onRetry={reload} />}
      <div className="card overflow-x-auto">
        {loading && !data ? <Spinner /> : !data?.length ? <Empty title="אין פרויקטים להצגה" /> : (
          <table className="table">
            <thead><tr><th scope="col">פרויקט</th><th scope="col">לקוח</th><th scope="col">סטטוס</th><th scope="col">התקדמות</th><th scope="col">תאריכים</th><th scope="col">חוזה</th><th scope="col">שולם</th>{hasRole('admin') && <th scope="col"><span className="sr-only">פעולות</span></th>}</tr></thead>
            <tbody>
              {data.map((p) => (
                <tr key={p.id} className="cursor-pointer hover:bg-slate-50" onClick={() => navigate(`/projects/${p.id}`)}>
                  <td><Link to={`/projects/${p.id}`} className="font-medium text-brand-700 hover:underline">{p.name}</Link><div className="text-xs text-slate-500">{p.address}</div></td>
                  <td>{p.customer_name || '—'}</td>
                  <td><StatusBadge map={PROJECT_STATUS} value={p.status} /></td>
                  <td><ProgressBar value={p.progress} /></td>
                  <td className="whitespace-nowrap text-xs">{date(p.start_date)} – {date(p.end_date)}</td>
                  <td>{money(p.contract_amount)}</td>
                  <td>{money(p.paid_amount)}</td>
                  {hasRole('admin') && (
                    <td className="text-left">
                      <DeleteButton
                        path={`/projects/${p.id}`}
                        what="פרויקט"
                        name={p.name}
                        onDone={reload}
                        compact
                        message={<p>למחוק את הפרויקט <b>{p.name}</b> עם כל הצעות המחיר, פקודות העבודה, הדיווחים והקבצים שלו? אי אפשר לבטל את הפעולה. פרויקט שיש בו תשלומים או חוזה חתום לא יימחק (חובת שמירה לפי דין), ואפשר לשנות את הסטטוס שלו ל"בוטל".</p>}
                      />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {creating && <ProjectForm initialCustomerId={params.get('customer')} onClose={closeCreate} />}
    </>
  );
}

function ProjectForm({ initialCustomerId, onClose }: { initialCustomerId: string | null; onClose: () => void }) {
  const customers = useApi<Customer[]>('/customers');
  const [form, setForm] = useState({
    name: '', customer_id: initialCustomerId || '', address: '', work_type: '', contract_amount: '', start_date: '', end_date: '', notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const toast = useToast();
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const p = await api.post<Project>('/projects', {
        ...form,
        customer_id: form.customer_id ? Number(form.customer_id) : null,
        contract_amount: form.contract_amount ? Number(form.contract_amount) : null,
      });
      toast('הפרויקט נוצר');
      navigate(`/projects/${p.id}`);
    } catch (err) {
      setError(errMsg(err));
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="פרויקט חדש" wide>
      <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="שם הפרויקט *" className="sm:col-span-2"><input className="input" value={form.name} onChange={set('name')} required autoFocus /></Field>
        <Field label="לקוח">
          <select className="input" value={form.customer_id} onChange={set('customer_id')}>
            <option value="">—</option>
            {customers.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="כתובת" className="sm:col-span-2"><input className="input" value={form.address} onChange={set('address')} /></Field>
        <Field label="סוג עבודה">
          <input className="input" list="p-work-types" value={form.work_type} onChange={set('work_type')} />
          <datalist id="p-work-types">{WORK_TYPES.map((w) => <option key={w} value={w} />)}</datalist>
        </Field>
        <Field label="סכום חוזה (₪)"><input className="input" type="number" min="0" step="0.01" value={form.contract_amount} onChange={set('contract_amount')} /></Field>
        <Field label="תאריך התחלה"><input className="input" type="date" value={form.start_date} onChange={set('start_date')} /></Field>
        <Field label="תאריך סיום"><input className="input" type="date" value={form.end_date} onChange={set('end_date')} /></Field>
        <Field label="הערות" className="sm:col-span-3"><VoiceTextarea className="input" rows={2} value={form.notes} onChange={set('notes')} /></Field>
        {error && <p className="text-sm text-red-700 sm:col-span-3" role="alert">{error}</p>}
        <div className="flex gap-2 sm:col-span-3">
          <button className="btn-primary" disabled={saving}>{saving ? 'יוצר…' : 'יצירת פרויקט'}</button>
          <button type="button" className="btn-secondary" onClick={onClose}>ביטול</button>
        </div>
      </form>
    </Modal>
  );
}
