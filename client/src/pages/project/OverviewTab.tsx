import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { date, telHref } from '../../lib/format';
import { PROJECT_STATUS, WORK_TYPES } from '../../lib/labels';
import type { Project, User } from '../../lib/types';
import { errMsg, useApi } from '../../lib/useApi';
import { Field, useConfirm, useToast } from '../../components/ui';
import { VoiceTextarea } from '../../components/VoiceTextarea';

export function OverviewTab({ project, onChange }: { project: Project; onChange: () => void }) {
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <ProjectDetailsForm project={project} onChange={onChange} />
      <TeamCard project={project} onChange={onChange} />
    </div>
  );
}

function ProjectDetailsForm({ project, onChange }: { project: Project; onChange: () => void }) {
  const { hasRole } = useAuth();
  const [form, setForm] = useState({
    name: project.name,
    address: project.address || '',
    work_type: project.work_type || '',
    contract_amount: project.contract_amount?.toString() || '',
    start_date: project.start_date || '',
    end_date: project.end_date || '',
    status: project.status,
    progress: String(project.progress),
    notes: project.notes || '',
  });
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put(`/projects/${project.id}`, {
        ...form,
        contract_amount: form.contract_amount ? Number(form.contract_amount) : null,
        progress: Number(form.progress),
      });
      toast('הפרויקט עודכן');
      onChange();
    } catch (err) {
      toast(errMsg(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    const ok = await confirm({
      title: 'מחיקת פרויקט',
      message: 'הפרויקט וכל הקבצים שלו יימחקו לצמיתות מהשרת. פעולה זו אינה הפיכה. פרויקט עם תשלומים או חוזה חתום לא ניתן למחיקה — יש לשנות את הסטטוס ל"בוטל".',
      confirmText: 'מחיקה לצמיתות',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.del(`/projects/${project.id}`);
      toast('הפרויקט נמחק');
      navigate('/projects');
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  };

  return (
    <form onSubmit={submit} className="card grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:col-span-2">
      <h2 className="font-semibold sm:col-span-2">פרטי הפרויקט</h2>
      <Field label="שם" className="sm:col-span-2"><input className="input" value={form.name} onChange={set('name')} required /></Field>
      <Field label="כתובת"><input className="input" value={form.address} onChange={set('address')} /></Field>
      <Field label="סוג עבודה">
        <input className="input" list="ov-work-types" value={form.work_type} onChange={set('work_type')} />
        <datalist id="ov-work-types">{WORK_TYPES.map((w) => <option key={w} value={w} />)}</datalist>
      </Field>
      <Field label="סטטוס">
        <select className="input" value={form.status} onChange={set('status')}>
          {Object.entries(PROJECT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </Field>
      <Field label={`התקדמות: ${form.progress}%`}>
        <input type="range" min="0" max="100" step="5" className="w-full accent-brand-600" value={form.progress} onChange={set('progress')} />
      </Field>
      <Field label="סכום חוזה (₪)"><input className="input" type="number" min="0" step="0.01" value={form.contract_amount} onChange={set('contract_amount')} /></Field>
      <div />
      <Field label="תאריך התחלה"><input className="input" type="date" value={form.start_date} onChange={set('start_date')} /></Field>
      <Field label="תאריך סיום מתוכנן"><input className="input" type="date" value={form.end_date} onChange={set('end_date')} /></Field>
      <Field label="הערות" className="sm:col-span-2"><VoiceTextarea className="input" rows={3} value={form.notes} onChange={set('notes')} /></Field>
      <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
        <button className="btn-primary" disabled={saving}>{saving ? 'שומר…' : 'שמירת שינויים'}</button>
        <span className="text-xs text-slate-500">דיווח אחרון: {date(project.last_report_date)}</span>
        {hasRole('admin') && <button type="button" className="btn-ghost btn-sm ms-auto text-red-600" onClick={remove}>מחיקת פרויקט</button>}
      </div>
    </form>
  );
}

function TeamCard({ project, onChange }: { project: Project; onChange: () => void }) {
  const { hasRole } = useAuth();
  const canManage = hasRole('admin', 'office');
  const users = useApi<User[]>(canManage ? '/users?active=1' : null);
  const [selected, setSelected] = useState('');
  const toast = useToast();
  const team = project.team || [];
  const available = (users.data || []).filter((u) => !team.some((t) => t.id === u.id));

  const assign = async () => {
    if (!selected) return;
    try {
      await api.post(`/projects/${project.id}/assign`, { user_id: Number(selected) });
      setSelected('');
      toast('המשתתף שויך לפרויקט');
      onChange();
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  };

  const unassign = async (userId: number) => {
    try {
      await api.del(`/projects/${project.id}/assign/${userId}`);
      onChange();
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  };

  return (
    <section className="card p-4">
      <h2 className="mb-3 font-semibold">צוות הפרויקט</h2>
      <ul className="mb-4 space-y-2">
        {team.map((m) => (
          <li key={m.id} className="flex items-center gap-2 text-sm">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-50 font-semibold text-brand-700">{m.full_name[0]}</span>
            <div className="flex-1">
              <p className="font-medium">{m.full_name}</p>
              <p className="text-xs text-slate-500">{m.role_label}{m.phone && <> · <a href={telHref(m.phone)} dir="ltr">{m.phone}</a></>}</p>
            </div>
            {canManage && <button className="btn-ghost btn-sm text-red-600" onClick={() => unassign(m.id)} title="הסרה מהפרויקט">הסרה</button>}
          </li>
        ))}
        {!team.length && <li className="text-sm text-slate-500">אין משתתפים</li>}
      </ul>
      {canManage && (
        <div className="flex gap-2">
          <select className="input" value={selected} onChange={(e) => setSelected(e.target.value)}>
            <option value="">בחירת משתתף…</option>
            {available.map((u) => <option key={u.id} value={u.id}>{u.full_name} ({u.role_label})</option>)}
          </select>
          <button className="btn-secondary" onClick={assign} disabled={!selected}>שיוך</button>
        </div>
      )}
    </section>
  );
}
