import { useState, type FormEvent } from 'react';
import { api } from '../../lib/api';
import { date, today } from '../../lib/format';
import type { Project, ProgressReport } from '../../lib/types';
import { errMsg, useApi } from '../../lib/useApi';
import { Badge, Empty, ErrorBox, Field, Spinner, useToast } from '../../components/ui';
import { VoiceTextarea } from '../../components/VoiceTextarea';
import { DeleteButton } from '../../components/DeleteButton';
import { useAuth } from '../../lib/auth';

export function ReportsTab({ project, onChange }: { project: Project; onChange: () => void }) {
  const { user, hasRole } = useAuth();
  const { data, error, loading, reload } = useApi<ProgressReport[]>(`/projects/${project.id}/progress-reports`);
  const [form, setForm] = useState({ report_date: today(), stage: '', progress_percent: String(project.progress), description: '', issues: '' });
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post(`/projects/${project.id}/progress-reports`, { ...form, progress_percent: form.progress_percent === '' ? null : Number(form.progress_percent) });
      toast('הדיווח נשמר');
      setForm((f) => ({ ...f, stage: '', description: '', issues: '' }));
      reload();
      onChange();
    } catch (err) {
      toast(errMsg(err), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <form onSubmit={submit} className="card space-y-3 p-4">
        <h2 className="font-semibold">דיווח התקדמות חדש</h2>
        <div className="grid grid-cols-2 gap-3">
          <Field label="תאריך"><input className="input" type="date" value={form.report_date} onChange={set('report_date')} /></Field>
          <Field label="אחוז התקדמות"><input className="input" type="number" min="0" max="100" value={form.progress_percent} onChange={set('progress_percent')} /></Field>
        </div>
        <Field label="שלב"><input className="input" value={form.stage} onChange={set('stage')} placeholder="לדוגמה: השחלת כבלים בקומה א׳" /></Field>
        <Field label="מה בוצע *"><VoiceTextarea className="input" rows={3} value={form.description} onChange={set('description')} required /></Field>
        <Field label="בעיות / עיכובים"><VoiceTextarea className="input" rows={2} value={form.issues} onChange={set('issues')} /></Field>
        <button className="btn-primary w-full" disabled={saving}>{saving ? 'שומר…' : 'שליחת דיווח'}</button>
        <p className="text-xs text-slate-500">אחוז ההתקדמות יעדכן גם את התקדמות הפרויקט.</p>
      </form>
      <section className="card lg:col-span-2">
        <h2 className="border-b border-slate-200 px-4 py-3 font-semibold">היסטוריית דיווחים</h2>
        {error && <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div>}
        {loading && !data ? <Spinner /> : !data?.length ? <Empty title="עדיין לא הוגשו דיווחים" /> : (
          <ol className="divide-y divide-slate-100">
            {data.map((r) => (
              <li key={r.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-semibold">{date(r.report_date)}</span>
                  {r.progress_percent !== null && <Badge tone="blue">{r.progress_percent}%</Badge>}
                  {r.stage && <span className="text-slate-600">· {r.stage}</span>}
                  <span className="ms-auto text-xs text-slate-500">{r.reported_by_name} ({r.reported_by_role})</span>
                  {(hasRole('admin', 'office') || r.reported_by_name === user?.full_name) && (
                    <DeleteButton path={`/projects/${project.id}/progress-reports/${r.id}`} what="דיווח" name={`הדיווח מ-${date(r.report_date)}`} onDone={reload} compact />
                  )}
                </div>
                <p className="mt-1 whitespace-pre-wrap text-sm">{r.description}</p>
                {r.issues && <p className="mt-1 whitespace-pre-wrap rounded bg-amber-50 px-2 py-1 text-sm text-amber-900">⚠ {r.issues}</p>}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
