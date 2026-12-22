import { useState, type FormEvent } from 'react';
import { api, openProtectedFile } from '../../lib/api';
import { date, dateTime, money } from '../../lib/format';
import { CONTRACT_STATUS } from '../../lib/labels';
import type { Contract, Project, Quote } from '../../lib/types';
import { errMsg, useApi } from '../../lib/useApi';
import { Empty, ErrorBox, Field, Modal, Spinner, StatusBadge, useConfirm, useToast } from '../../components/ui';
import { VoiceTextarea } from '../../components/VoiceTextarea';

export function ContractsTab({ project, onChange }: { project: Project; onChange: () => void }) {
  const { data, error, loading, reload } = useApi<Contract[]>(`/projects/${project.id}/contracts`);
  const [creating, setCreating] = useState(false);
  const toast = useToast();
  const confirm = useConfirm();
  const hasSigned = data?.some((c) => c.status === 'signed');

  const refresh = () => {
    reload();
    onChange();
  };

  const sign = async (c: Contract) => {
    const ok = await confirm({
      title: 'סימון החוזה כחתום',
      message: 'לאחר הסימון החוזה לא יהיה ניתן למחיקה, והפרויקט יעבור אוטומטית לסטטוס "פעיל". להמשיך?',
      confirmText: 'החוזה נחתם',
    });
    if (!ok) return;
    try {
      await api.patch(`/projects/${project.id}/contracts/${c.id}/sign`, {});
      toast('החוזה סומן כחתום והפרויקט הועבר לסטטוס פעיל');
      refresh();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  const setStatus = async (c: Contract, status: string) => {
    try {
      await api.patch(`/projects/${project.id}/contracts/${c.id}/status`, { status });
      refresh();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  const remove = async (c: Contract) => {
    if (!(await confirm({ title: 'מחיקת חוזה', message: 'למחוק את החוזה?', confirmText: 'מחיקה', danger: true }))) return;
    try {
      await api.del(`/projects/${project.id}/contracts/${c.id}`);
      refresh();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  const uploadFile = async (c: Contract, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    try {
      await api.post(`/projects/${project.id}/contracts/${c.id}/file`, fd);
      toast('הקובץ הועלה');
      reload();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  return (
    <section className="card">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <h2 className="font-semibold">חוזים</h2>
        <button className="btn-primary btn-sm" onClick={() => setCreating(true)} disabled={hasSigned} title={hasSigned ? 'לפרויקט כבר יש חוזה חתום' : undefined}>+ חוזה חדש</button>
      </div>
      {error && <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div>}
      {loading && !data ? <Spinner /> : !data?.length ? <Empty title="אין חוזים">צרו חוזה מתוך הצעת מחיר שאושרה.</Empty> : (
        <ul className="divide-y divide-slate-100">
          {data.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <div className="min-w-[200px] flex-1">
                <p className="flex items-center gap-2 font-medium">{c.title} <StatusBadge map={CONTRACT_STATUS} value={c.status} /></p>
                <p className="text-xs text-slate-500">
                  {money(c.amount)}{c.quote_number && <> · מהצעה <span dir="ltr">{c.quote_number}</span></>} · נוצר {date(c.created_at)}
                  {c.signed_at && <> · נחתם {dateTime(c.signed_at)}</>}
                </p>
              </div>
              <div className="flex flex-wrap gap-1">
                {c.file_url && <button className="btn-secondary btn-sm" onClick={() => openProtectedFile(c.file_url!.replace(/^\/api/, '')).catch((e) => toast(errMsg(e), 'error'))}>צפייה בקובץ</button>}
                {c.status !== 'signed' && c.status !== 'cancelled' && (
                  <>
                    <label className="btn-secondary btn-sm cursor-pointer">
                      {c.file_url ? 'החלפת קובץ' : 'העלאת קובץ'}
                      <input type="file" className="hidden" accept=".pdf,image/*,.doc,.docx" onChange={(e) => e.target.files?.[0] && uploadFile(c, e.target.files[0])} />
                    </label>
                    {c.status === 'draft' && <button className="btn-secondary btn-sm" onClick={() => setStatus(c, 'sent')}>נשלח ללקוח</button>}
                    <button className="btn-sm btn bg-emerald-600 text-white hover:bg-emerald-700" onClick={() => sign(c)} disabled={hasSigned}>סימון כחתום</button>
                    <button className="btn-ghost btn-sm" onClick={() => setStatus(c, 'cancelled')}>ביטול</button>
                  </>
                )}
                {c.status !== 'signed' && <button className="btn-ghost btn-sm text-red-600" onClick={() => remove(c)}>מחיקה</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {creating && <ContractForm projectId={project.id} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); refresh(); }} />}
    </section>
  );
}

function ContractForm({ projectId, onClose, onSaved }: { projectId: number; onClose: () => void; onSaved: () => void }) {
  const quotes = useApi<Quote[]>(`/projects/${projectId}/quotes`);
  const [quoteId, setQuoteId] = useState('');
  const [title, setTitle] = useState('חוזה עבודה');
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const usable = (quotes.data || []).filter((q) => q.status !== 'draft');

  const pickQuote = (id: string) => {
    setQuoteId(id);
    const q = usable.find((x) => String(x.id) === id);
    if (q) setAmount(String(q.total));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const fd = new FormData();
    fd.append('title', title);
    if (quoteId) fd.append('quote_id', quoteId);
    if (amount) fd.append('amount', amount);
    if (notes) fd.append('notes', notes);
    if (file) fd.append('file', file);
    try {
      await api.post(`/projects/${projectId}/contracts`, fd);
      onSaved();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title="חוזה חדש">
      <form onSubmit={submit} className="space-y-3">
        <Field label="כותרת"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} required /></Field>
        <Field label="מבוסס על הצעת מחיר">
          <select className="input" value={quoteId} onChange={(e) => pickQuote(e.target.value)}>
            <option value="">— ללא —</option>
            {usable.map((q) => <option key={q.id} value={q.id}>{q.quote_number} · {money(q.total)}</option>)}
          </select>
        </Field>
        <Field label="סכום החוזה (₪)" hint="בחתימה הסכום יעודכן כסכום החוזה של הפרויקט">
          <input className="input" type="number" min="0" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="קובץ החוזה (אופציונלי)"><input type="file" className="input" accept=".pdf,image/*,.doc,.docx" onChange={(e) => setFile(e.target.files?.[0] || null)} /></Field>
        <Field label="הערות"><VoiceTextarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
        <div className="flex gap-2">
          <button className="btn-primary" disabled={saving}>{saving ? 'שומר…' : 'יצירת חוזה'}</button>
          <button type="button" className="btn-secondary" onClick={onClose}>ביטול</button>
        </div>
      </form>
    </Modal>
  );
}
