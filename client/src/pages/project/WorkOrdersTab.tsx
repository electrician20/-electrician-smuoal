import { useState, type FormEvent } from 'react';
import { api } from '../../lib/api';
import { date } from '../../lib/format';
import { WORK_ORDER_STATUS } from '../../lib/labels';
import type { Project, WorkOrder } from '../../lib/types';
import { errMsg, useApi } from '../../lib/useApi';
import { Empty, ErrorBox, Field, Modal, Spinner, StatusBadge, useToast } from '../../components/ui';
import { VoiceTextarea } from '../../components/VoiceTextarea';
import { DeleteButton } from '../../components/DeleteButton';
import { useAuth } from '../../lib/auth';

export function WorkOrdersTab({ project, onChange }: { project: Project; onChange: () => void }) {
  const { data, error, loading, reload } = useApi<WorkOrder[]>(`/projects/${project.id}/work-orders`);
  const [editing, setEditing] = useState<Partial<WorkOrder> | null>(null);
  const toast = useToast();
  const canDelete = useAuth().hasRole('admin', 'office');
  const today = new Date().toISOString().slice(0, 10);

  const setStatus = async (w: WorkOrder, status: string) => {
    try {
      await api.put(`/projects/${project.id}/work-orders/${w.id}`, { status });
      reload();
      onChange();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  return (
    <section className="card">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <h2 className="font-semibold">פקודות עבודה</h2>
        <button className="btn-primary btn-sm" onClick={() => setEditing({})}>+ פקודת עבודה</button>
      </div>
      {error && <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div>}
      {loading && !data ? <Spinner /> : !data?.length ? <Empty title="אין פקודות עבודה" /> : (
        <ul className="divide-y divide-slate-100">
          {data.map((w) => {
            const overdue = w.scheduled_date && w.scheduled_date < today && ['open', 'in_progress'].includes(w.status);
            return (
              <li key={w.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-[200px] flex-1">
                  <p className="flex items-center gap-2 font-medium">{w.title} <StatusBadge map={WORK_ORDER_STATUS} value={w.status} /></p>
                  <p className="text-xs text-slate-500">
                    {w.assigned_name || 'לא הוקצה'} · <span className={overdue ? 'font-semibold text-red-600' : ''}>מתוכנן ל-{date(w.scheduled_date)}</span>
                  </p>
                  {w.description && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{w.description}</p>}
                </div>
                <div className="flex flex-wrap gap-1">
                  {w.status === 'open' && <button className="btn-secondary btn-sm" onClick={() => setStatus(w, 'in_progress')}>התחלה</button>}
                  {['open', 'in_progress'].includes(w.status) && <button className="btn-sm btn bg-emerald-600 text-white hover:bg-emerald-700" onClick={() => setStatus(w, 'done')}>בוצע</button>}
                  {w.status === 'done' && <button className="btn-ghost btn-sm" onClick={() => setStatus(w, 'open')}>פתיחה מחדש</button>}
                  <button className="btn-ghost btn-sm" onClick={() => setEditing(w)}>עריכה</button>
                  {canDelete && <DeleteButton path={`/projects/${project.id}/work-orders/${w.id}`} what="פקודת עבודה" name={w.title} onDone={() => { reload(); onChange(); }} />}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {editing && <WorkOrderForm project={project} wo={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); onChange(); }} />}
    </section>
  );
}

function WorkOrderForm({ project, wo, onClose, onSaved }: { project: Project; wo: Partial<WorkOrder>; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    title: wo.title || '',
    description: wo.description || '',
    assigned_to: wo.assigned_to ? String(wo.assigned_to) : '',
    scheduled_date: wo.scheduled_date || '',
    status: wo.status || 'open',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const body = { ...form, assigned_to: form.assigned_to ? Number(form.assigned_to) : null };
    try {
      if (wo.id) await api.put(`/projects/${project.id}/work-orders/${wo.id}`, body);
      else await api.post(`/projects/${project.id}/work-orders`, body);
      onSaved();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={wo.id ? 'עריכת פקודת עבודה' : 'פקודת עבודה חדשה'}>
      <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="כותרת *" className="sm:col-span-2"><input className="input" value={form.title} onChange={set('title')} required autoFocus /></Field>
        <Field label="הקצאה ל">
          <select className="input" value={form.assigned_to} onChange={set('assigned_to')}>
            <option value="">—</option>
            {project.team?.map((m) => <option key={m.id} value={m.id}>{m.full_name} ({m.role_label})</option>)}
          </select>
        </Field>
        <Field label="תאריך מתוכנן"><input className="input" type="date" value={form.scheduled_date} onChange={set('scheduled_date')} /></Field>
        {wo.id && (
          <Field label="סטטוס">
            <select className="input" value={form.status} onChange={set('status')}>
              {Object.entries(WORK_ORDER_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </select>
          </Field>
        )}
        <Field label="תיאור העבודה" className="sm:col-span-2"><VoiceTextarea className="input" rows={4} value={form.description} onChange={set('description')} /></Field>
        <p className="text-xs text-slate-500 sm:col-span-2">ניתן להקצות רק למשתתפי הפרויקט. לשיוך משתתף — לשונית "פרטים וצוות".</p>
        {error && <p className="text-sm text-red-700 sm:col-span-2" role="alert">{error}</p>}
        <div className="flex gap-2 sm:col-span-2">
          <button className="btn-primary" disabled={saving}>{saving ? 'שומר…' : 'שמירה'}</button>
          <button type="button" className="btn-secondary" onClick={onClose}>ביטול</button>
        </div>
      </form>
    </Modal>
  );
}
