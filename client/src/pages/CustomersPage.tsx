import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, downloadFile } from '../lib/api';
import { useAuth } from '../lib/auth';
import { date, money, telHref } from '../lib/format';
import { LEAD_STATUS, PROJECT_STATUS } from '../lib/labels';
import type { Customer, Lead, Project } from '../lib/types';
import { errMsg, useApi } from '../lib/useApi';
import { Badge, Empty, ErrorBox, Field, Modal, PageHeader, Spinner, StatusBadge, useConfirm, useToast } from '../components/ui';
import { Icon } from '../components/icons';

/** זכויות נושא המידע (P10-P12): עיון/ייצוא ומחיקה/התממה. מנהל בלבד */
function PrivacyActions({ customer, onDone }: { customer: CustomerDetail; onDone: () => void }) {
  const toast = useToast();
  const confirm = useConfirm();
  const exportData = async () => {
    try {
      await downloadFile(`/privacy/customers/${customer.id}/export`, `מידע על לקוח - ${customer.name}.xlsx`);
      toast('קובץ המידע הורד');
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  };
  const anonymize = async () => {
    const ok = await confirm({
      title: 'מחיקת פרטי לקוח (התממה)',
      message: (
        <>
          <p>הפעולה מבצעת בקשת מחיקה של הלקוח <b>{customer.name}</b> ואינה הפיכה.</p>
          <ul className="mt-2 list-disc space-y-1 pr-5">
            <li>טלפון, מייל, הערות ופרטי הלידים יימחקו.</li>
            <li>אם הופקו ללקוח מסמכים כספיים, השם והכתובת יישמרו כנדרש בדיני המס (7 שנים), וכל השאר יימחק.</li>
          </ul>
        </>
      ),
      confirmText: 'מחיקת הפרטים',
      danger: true,
    });
    if (!ok) return;
    try {
      const r = await api.post<{ mode: string }>(`/privacy/customers/${customer.id}/anonymize`);
      toast(r.mode === 'full' ? 'פרטי הלקוח נמחקו' : 'הפרטים נמחקו. נשמרו רק נתונים שחובה לשמור לפי דין');
      onDone();
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  };
  return (
    <section className="card space-y-3 p-5 text-sm" aria-labelledby="priv-h">
      <h2 id="priv-h" className="section-title"><Icon name="shield" className="h-5 w-5 text-brand-600" />פרטיות</h2>
      <p className="text-slate-600">לטיפול בבקשת עיון או מחיקה של הלקוח לפי חוק הגנת הפרטיות.</p>
      <div className="flex flex-wrap gap-2">
        <button className="btn-secondary btn-sm" onClick={exportData}><Icon name="download" className="h-4 w-4" />ייצוא כל המידע לאקסל</button>
        {!customer.anonymized_at && <button className="btn-danger btn-sm" onClick={anonymize}><Icon name="trash" className="h-4 w-4" />מחיקת פרטים</button>}
      </div>
    </section>
  );
}
import { VoiceTextarea } from '../components/VoiceTextarea';
import { DeleteButton } from '../components/DeleteButton';
import { ExportButton } from '../components/ExportButton';

export function CustomersPage() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const { data, error, loading, reload } = useApi<Customer[]>(`/customers${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`);
  const [editing, setEditing] = useState<Partial<Customer> | null>(null);

  return (
    <>
      <PageHeader title="לקוחות" actions={<><ExportButton path="/export/customers" filename="לקוחות" /><button className="btn-primary" onClick={() => setEditing({})}>+ לקוח חדש</button></>} />
      <input className="input mb-4 max-w-sm" placeholder="חיפוש שם / טלפון / כתובת / מייל" value={q} onChange={(e) => setQ(e.target.value)} />
      {error && <ErrorBox message={error} onRetry={reload} />}
      <div className="card overflow-x-auto">
        {loading && !data ? (
          <Spinner />
        ) : !data?.length ? (
          <Empty title="לא נמצאו לקוחות" />
        ) : (
          <table className="table">
            <thead><tr><th scope="col">שם</th><th scope="col">טלפון</th><th scope="col">כתובת</th><th scope="col">מייל</th><th scope="col">פרויקטים</th><th scope="col"><span className="sr-only">פעולות</span></th></tr></thead>
            <tbody>
              {data.map((c) => (
                <tr key={c.id} className="cursor-pointer hover:bg-slate-50" onClick={() => navigate(`/customers/${c.id}`)}>
                  <td><Link to={`/customers/${c.id}`} className="font-medium text-brand-700 hover:underline">{c.name}</Link></td>
                  <td>{c.phone && <a href={telHref(c.phone)} dir="ltr" className="hover:underline" onClick={(e) => e.stopPropagation()}>{c.phone}</a>}</td>
                  <td>{c.address || '—'}</td>
                  <td dir="ltr" className="text-right">{c.email || '—'}</td>
                  <td>{c.projects_count}</td>
                  <td className="whitespace-nowrap text-left">
                    <Link to={`/customers/${c.id}`} className="btn-secondary btn-sm" onClick={(e) => e.stopPropagation()}>כרטיס לקוח</Link>
                    {Number(c.projects_count) === 0 && <DeleteButton path={`/customers/${c.id}`} what="לקוח" name={c.name} onDone={reload} compact />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {editing && <CustomerForm customer={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </>
  );
}

export function CustomerForm({ customer, onClose, onSaved }: { customer: Partial<Customer>; onClose: () => void; onSaved: (c: Customer) => void }) {
  const [form, setForm] = useState({
    name: customer.name || '',
    phone: customer.phone || '',
    address: customer.address || '',
    email: customer.email || '',
    notes: customer.notes || '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const c = customer.id ? await api.put<Customer>(`/customers/${customer.id}`, form) : await api.post<Customer>('/customers', form);
      toast('הלקוח נשמר');
      onSaved(c);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={customer.id ? 'עריכת לקוח' : 'לקוח חדש'}>
      <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="שם *" className="sm:col-span-2"><input className="input" value={form.name} onChange={set('name')} required autoFocus /></Field>
        <Field label="טלפון"><input className="input" type="tel" value={form.phone} onChange={set('phone')} /></Field>
        <Field label="מייל"><input className="input" type="email" value={form.email} onChange={set('email')} /></Field>
        <Field label="כתובת" className="sm:col-span-2"><input className="input" value={form.address} onChange={set('address')} /></Field>
        <Field label="הערות" className="sm:col-span-2"><VoiceTextarea className="input" rows={2} value={form.notes} onChange={set('notes')} /></Field>
        {error && <p className="text-sm text-red-700 sm:col-span-2" role="alert">{error}</p>}
        <div className="flex gap-2 sm:col-span-2">
          <button className="btn-primary" disabled={saving}>{saving ? 'שומר…' : 'שמירה'}</button>
          <button type="button" className="btn-secondary" onClick={onClose}>ביטול</button>
        </div>
      </form>
    </Modal>
  );
}

type CustomerDetail = Customer & { projects: Project[]; leads: Lead[] };

export function CustomerPage() {
  const { id } = useParams();
  const { data, error, loading, reload } = useApi<CustomerDetail>(`/customers/${id}`);
  const [editing, setEditing] = useState(false);
  const { hasRole } = useAuth();
  const navigate = useNavigate();

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return null;

  return (
    <>
      <PageHeader
        title={<>{data.name} {data.anonymized_at && <Badge tone="gray">פרטים נמחקו</Badge>}</>}
        subtitle={<Link to="/customers" className="hover:underline">← לכל הלקוחות</Link>}
        actions={
          <>
            <Link className="btn-primary" to={`/projects?new=1&customer=${data.id}`}>+ פרויקט ללקוח</Link>
            <button className="btn-secondary" onClick={() => setEditing(true)}>עריכה</button>
            {data.projects.length === 0 && <DeleteButton path={`/customers/${data.id}`} what="לקוח" name={data.name} onDone={() => navigate('/customers')} />}
          </>
        }
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card space-y-2 p-4 text-sm">
          <p><span className="text-slate-500">טלפון: </span>{data.phone ? <a href={telHref(data.phone)} dir="ltr" className="text-brand-600">{data.phone}</a> : '—'}</p>
          <p><span className="text-slate-500">מייל: </span>{data.email || '—'}</p>
          <p><span className="text-slate-500">כתובת: </span>{data.address || '—'}</p>
          <p><span className="text-slate-500">לקוח מאז: </span>{date(data.created_at)}</p>
          {data.notes && <p className="whitespace-pre-wrap rounded bg-slate-50 p-2">{data.notes}</p>}
        </section>
        {hasRole('admin') && <PrivacyActions customer={data} onDone={reload} />}
        <section className="card lg:col-span-2">
          <h2 className="border-b border-slate-200 px-4 py-3 font-semibold">פרויקטים</h2>
          {!data.projects.length ? <Empty title="אין פרויקטים" /> : (
            <table className="table">
              <thead><tr><th scope="col">שם</th><th scope="col">סטטוס</th><th scope="col">התקדמות</th><th scope="col">סכום חוזה</th></tr></thead>
              <tbody>
                {data.projects.map((p) => (
                  <tr key={p.id}>
                    <td><Link className="text-brand-700 hover:underline" to={`/projects/${p.id}`}>{p.name}</Link></td>
                    <td><StatusBadge map={PROJECT_STATUS} value={p.status} /></td>
                    <td>{p.progress}%</td>
                    <td>{money(p.contract_amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {data.leads.length > 0 && (
            <>
              <h3 className="border-y border-slate-200 px-4 py-2 text-sm font-semibold">לידים</h3>
              <ul className="divide-y divide-slate-100 text-sm">
                {data.leads.map((l) => (
                  <li key={l.id} className="flex items-center justify-between px-4 py-2">
                    <span>{l.work_type || l.name} · {date(l.created_at)}</span>
                    <StatusBadge map={LEAD_STATUS} value={l.status} />
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
      {editing && <CustomerForm customer={data} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); reload(); }} />}
    </>
  );
}
