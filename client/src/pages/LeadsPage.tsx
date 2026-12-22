import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { dateTime, telHref, toLocalInput } from '../lib/format';
import { LEAD_SOURCE, LEAD_STATUS, WORK_TYPES } from '../lib/labels';
import type { Lead, User } from '../lib/types';
import { errMsg, useApi } from '../lib/useApi';
import { Empty, ErrorBox, Field, Modal, PageHeader, Spinner, StatusBadge, useConfirm, useToast } from '../components/ui';
import { VoiceTextarea } from '../components/VoiceTextarea';
import { DeleteButton } from '../components/DeleteButton';
import { ExportButton } from '../components/ExportButton';

const FILTERS = [
  { key: 'open', label: 'פתוחים', value: 'new,in_progress,quote_sent,approved' },
  { key: 'new', label: 'חדשים', value: 'new' },
  { key: 'quote_sent', label: 'הצעה נשלחה', value: 'quote_sent' },
  { key: 'approved', label: 'אושרו', value: 'approved' },
  { key: 'closed', label: 'סגורים', value: 'rejected,irrelevant' },
  { key: 'all', label: 'הכול', value: '' },
];

export function LeadsPage() {
  const [filter, setFilter] = useState('open');
  const [q, setQ] = useState('');
  const status = FILTERS.find((f) => f.key === filter)!.value;
  const qs = new URLSearchParams();
  if (status) qs.set('status', status);
  if (q.trim()) qs.set('q', q.trim());
  const { data, error, loading, reload } = useApi<Lead[]>(`/leads?${qs}`);
  const [editing, setEditing] = useState<Lead | null>(null);
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();

  const convert = async (lead: Lead) => {
    const ok = await confirm({
      title: 'המרת ליד לפרויקט',
      message: `ייווצר פרויקט חדש עבור "${lead.name}"${lead.customer_id ? '' : ' וגם כרטיס לקוח'}. להמשיך?`,
      confirmText: 'המרה לפרויקט',
    });
    if (!ok) return;
    try {
      const r = await api.post<{ project_id: number }>(`/leads/${lead.id}/convert`);
      toast('נוצר פרויקט');
      navigate(`/projects/${r.project_id}`);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'ALREADY_CONVERTED') {
        navigate(`/projects/${e.data.project_id}`);
        return;
      }
      toast(errMsg(e), 'error');
    }
  };

  const isDue = (l: Lead) => l.next_followup_at && new Date(l.next_followup_at) <= new Date() && !l.project_id;

  return (
    <>
      <PageHeader title="לידים" subtitle="פניות שטרם הפכו לפרויקט" actions={<><ExportButton path="/export/leads" filename="לידים" /><button className="btn-primary" onClick={() => setEditing({} as Lead)}>+ ליד מלא</button></>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button key={f.key} className={filter === f.key ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} onClick={() => setFilter(f.key)}>
            {f.label}
          </button>
        ))}
        <input className="input max-w-xs sm:ms-auto" placeholder="חיפוש שם / טלפון / כתובת" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {error && <ErrorBox message={error} onRetry={reload} />}
      <div className="card overflow-x-auto">
        {loading && !data ? (
          <Spinner />
        ) : !data?.length ? (
          <Empty title="אין לידים להצגה" />
        ) : (
          <table className="table">
            <thead>
              <tr><th scope="col">שם</th><th scope="col">טלפון</th><th scope="col">סוג עבודה</th><th scope="col">מקור</th><th scope="col">סטטוס</th><th scope="col">מעקב הבא</th><th scope="col" /></tr>
            </thead>
            <tbody>
              {data.map((l) => (
                <tr key={l.id} className="cursor-pointer" onClick={() => setEditing(l)}>
                  <td className="font-medium">{l.name}<div className="text-xs font-normal text-slate-500">{l.address}</div></td>
                  <td>{l.phone && <a href={telHref(l.phone)} dir="ltr" className="text-brand-600 hover:underline" onClick={(e) => e.stopPropagation()}>{l.phone}</a>}</td>
                  <td>{l.work_type || '—'}</td>
                  <td>{LEAD_SOURCE[l.source] || l.source}</td>
                  <td><StatusBadge map={LEAD_STATUS} value={l.status} /></td>
                  <td className={isDue(l) ? 'font-semibold text-red-600' : ''}>{dateTime(l.next_followup_at)}</td>
                  <td className="text-left" onClick={(e) => e.stopPropagation()}>
                    {l.project_id ? (
                      <button className="btn-secondary btn-sm" onClick={() => navigate(`/projects/${l.project_id}`)}>לפרויקט</button>
                    ) : (
                      <span className="inline-flex gap-1">
                        {['quote_sent', 'approved'].includes(l.status) && <button className="btn-primary btn-sm" onClick={() => convert(l)}>המרה לפרויקט</button>}
                        <DeleteButton path={`/leads/${l.id}`} what="ליד" name={l.name} onDone={reload} compact />
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {editing && <LeadForm lead={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </>
  );
}

function LeadForm({ lead, onClose, onSaved }: { lead: Lead; onClose: () => void; onSaved: () => void }) {
  const isNew = !lead.id;
  const [form, setForm] = useState({
    name: lead.name || '',
    phone: lead.phone || '',
    address: lead.address || '',
    work_type: lead.work_type || '',
    source: lead.source || 'phone',
    status: lead.status || 'new',
    notes: lead.notes || '',
    next_followup_at: toLocalInput(lead.next_followup_at),
    assigned_to: lead.assigned_to ? String(lead.assigned_to) : '',
  });
  const users = useApi<User[]>('/users?active=1');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const body = {
      ...form,
      next_followup_at: form.next_followup_at ? new Date(form.next_followup_at).toISOString() : null,
      assigned_to: form.assigned_to ? Number(form.assigned_to) : null,
    };
    try {
      if (isNew) await api.post('/leads', body);
      else await api.put(`/leads/${lead.id}`, body);
      toast('נשמר');
      onSaved();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={isNew ? 'ליד חדש' : `ליד: ${lead.name}`} wide>
      <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="שם *"><input className="input" value={form.name} onChange={set('name')} required /></Field>
        <Field label="טלפון"><input className="input" type="tel" value={form.phone} onChange={set('phone')} /></Field>
        <Field label="כתובת"><input className="input" value={form.address} onChange={set('address')} /></Field>
        <Field label="סוג עבודה">
          <input className="input" list="lead-work-types" value={form.work_type} onChange={set('work_type')} />
          <datalist id="lead-work-types">{WORK_TYPES.map((w) => <option key={w} value={w} />)}</datalist>
        </Field>
        <Field label="מקור">
          <select className="input" value={form.source} onChange={set('source')}>
            {Object.entries(LEAD_SOURCE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="סטטוס">
          <select className="input" value={form.status} onChange={set('status')}>
            {Object.entries(LEAD_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </Field>
        <Field label="מועד מעקב הבא"><input className="input" type="datetime-local" value={form.next_followup_at} onChange={set('next_followup_at')} /></Field>
        <Field label="אחראי">
          <select className="input" value={form.assigned_to} onChange={set('assigned_to')}>
            <option value="">—</option>
            {users.data?.map((u) => <option key={u.id} value={u.id}>{u.full_name} ({u.role_label})</option>)}
          </select>
        </Field>
        <div />
        <Field label="הערות" className="sm:col-span-3"><VoiceTextarea className="input" rows={3} value={form.notes} onChange={set('notes')} /></Field>
        {error && <p className="text-sm text-red-700 sm:col-span-3" role="alert">{error}</p>}
        <div className="flex gap-2 sm:col-span-3">
          <button className="btn-primary" disabled={saving}>{saving ? 'שומר…' : 'שמירה'}</button>
          <button type="button" className="btn-secondary" onClick={onClose}>ביטול</button>
        </div>
      </form>
    </Modal>
  );
}
