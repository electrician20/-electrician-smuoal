import { useState, type FormEvent } from 'react';
import { api } from '../../lib/api';
import { date, money, today } from '../../lib/format';
import { PAYMENT_METHOD, PAYMENT_TYPE } from '../../lib/labels';
import type { Payment, PaymentsResponse, Project } from '../../lib/types';
import { errMsg, useApi } from '../../lib/useApi';
import { Badge, Empty, ErrorBox, Field, Modal, Spinner, useConfirm, useToast } from '../../components/ui';

export function PaymentsTab({ project, onChange }: { project: Project; onChange: () => void }) {
  const { data, error, loading, reload } = useApi<PaymentsResponse>(`/projects/${project.id}/payments`);
  const [editing, setEditing] = useState<Partial<Payment> | null>(null);
  const [voiding, setVoiding] = useState<Payment | null>(null);
  const toast = useToast();
  const confirm = useConfirm();

  const refresh = () => {
    reload();
    onChange();
  };

  const issueReceipt = async (p: Payment) => {
    const ok = await confirm({
      title: 'הנפקת קבלה',
      message: (
        <>
          תונפק קבלה על סך <b>{money(p.amount)}</b> ({PAYMENT_METHOD[p.method]}) מתאריך {date(p.paid_at)}.
          <br />
          <b>פעולה זו אינה הפיכה</b>: מספר הקבלה נקבע לצמיתות, והתשלום לא יהיה ניתן לעריכה.
        </>
      ),
      confirmText: 'הנפקת קבלה',
    });
    if (!ok) return;
    try {
      const r = await api.post<Payment>(`/projects/${project.id}/payments/${p.id}/receipt`);
      toast(`הונפקה קבלה ${r.receipt_number}`);
      reload();
      window.open(`/print/receipt/${project.id}/${p.id}`, '_blank');
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  const s = data?.summary;

  return (
    <div className="space-y-4">
      {s && (
        <div className="grid grid-cols-3 gap-3">
          <div className="card p-3"><p className="text-xs text-slate-500">סכום חוזה</p><p className="text-lg font-bold">{money(s.contract_amount)}</p></div>
          <div className="card p-3"><p className="text-xs text-slate-500">שולם</p><p className="text-lg font-bold text-emerald-700">{money(s.paid)}</p></div>
          <div className="card p-3"><p className="text-xs text-slate-500">יתרה לתשלום</p><p className={`text-lg font-bold ${s.balance && s.balance > 0 ? 'text-amber-700' : ''}`}>{money(s.balance)}</p></div>
        </div>
      )}
      <section className="card">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <h2 className="font-semibold">תשלומים וקבלות</h2>
          <button className="btn-primary btn-sm" onClick={() => setEditing({})}>+ רישום תשלום</button>
        </div>
        {error && <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div>}
        {loading && !data ? <Spinner /> : !data?.payments.length ? <Empty title="לא נרשמו תשלומים" /> : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th scope="col">תאריך</th><th scope="col">סכום</th><th scope="col">סוג</th><th scope="col">אמצעי</th><th scope="col">קבלה</th><th scope="col">הערות</th><th scope="col" /></tr></thead>
              <tbody>
                {data.payments.map((p) => {
                  const voided = !!p.voided_at;
                  return (
                    <tr key={p.id} className={voided ? 'text-slate-500' : ''}>
                      <td>{date(p.paid_at)}</td>
                      <td className={`font-semibold ${voided ? 'line-through' : ''}`}>{money(p.amount)}</td>
                      <td>{PAYMENT_TYPE[p.payment_type]}</td>
                      <td>{PAYMENT_METHOD[p.method]}</td>
                      <td>{p.receipt_number ? <span dir="ltr" className="font-mono">{p.receipt_number}</span> : '—'}</td>
                      <td className="max-w-[220px] truncate">{voided ? <Badge tone="red">בוטל{p.void_reason ? `: ${p.void_reason}` : ''}</Badge> : p.notes}</td>
                      <td>
                        {!voided && (
                          <div className="flex justify-end gap-1">
                            {p.receipt_number ? (
                              <a className="btn-secondary btn-sm" href={`/print/receipt/${project.id}/${p.id}`} target="_blank" rel="noreferrer">הדפסת קבלה</a>
                            ) : (
                              <>
                                <button className="btn-primary btn-sm" onClick={() => issueReceipt(p)}>הנפקת קבלה</button>
                                <button className="btn-ghost btn-sm" onClick={() => setEditing(p)}>עריכה</button>
                              </>
                            )}
                            <button className="btn-ghost btn-sm text-red-600" onClick={() => setVoiding(p)}>ביטול</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {editing && <PaymentForm projectId={project.id} payment={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />}
      {voiding && <VoidDialog projectId={project.id} payment={voiding} onClose={() => setVoiding(null)} onDone={() => { setVoiding(null); refresh(); }} />}
    </div>
  );
}

function PaymentForm({ projectId, payment, onClose, onSaved }: { projectId: number; payment: Partial<Payment>; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    amount: payment.amount?.toString() || '',
    payment_type: payment.payment_type || 'milestone',
    method: payment.method || 'transfer',
    paid_at: payment.paid_at || today(),
    notes: payment.notes || '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const body = { ...form, amount: Number(form.amount) };
      if (payment.id) await api.put(`/projects/${projectId}/payments/${payment.id}`, body);
      else await api.post(`/projects/${projectId}/payments`, body);
      onSaved();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={payment.id ? 'עריכת תשלום' : 'רישום תשלום'}>
      <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="סכום (₪) *"><input className="input" type="number" min="0.01" step="0.01" value={form.amount} onChange={set('amount')} required autoFocus /></Field>
        <Field label="תאריך תשלום"><input className="input" type="date" value={form.paid_at} onChange={set('paid_at')} /></Field>
        <Field label="סוג תשלום">
          <select className="input" value={form.payment_type} onChange={set('payment_type')}>
            {Object.entries(PAYMENT_TYPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="אמצעי תשלום">
          <select className="input" value={form.method} onChange={set('method')}>
            {Object.entries(PAYMENT_METHOD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="הערות (מס׳ צ׳ק, אסמכתא…)" className="sm:col-span-2"><input className="input" value={form.notes} onChange={set('notes')} /></Field>
        {error && <p className="text-sm text-red-700 sm:col-span-2" role="alert">{error}</p>}
        <div className="flex gap-2 sm:col-span-2">
          <button className="btn-primary" disabled={saving}>{saving ? 'שומר…' : 'שמירה'}</button>
          <button type="button" className="btn-secondary" onClick={onClose}>ביטול</button>
        </div>
        <p className="text-xs text-slate-500 sm:col-span-2">אחרי השמירה אפשר להנפיק קבלה. לאחר הנפקת קבלה התשלום ננעל לעריכה.</p>
      </form>
    </Modal>
  );
}

function VoidDialog({ projectId, payment, onClose, onDone }: { projectId: number; payment: Payment; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post(`/projects/${projectId}/payments/${payment.id}/void`, { reason });
      toast('התשלום סומן כמבוטל');
      onDone();
    } catch (err) {
      toast(errMsg(err), 'error');
      setSaving(false);
    }
  };
  return (
    <Modal open onClose={onClose} title="ביטול תשלום">
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm">
          התשלום על סך <b>{money(payment.amount)}</b> יסומן כמבוטל ולא ייכלל ביתרה. הרשומה נשמרת לתיעוד ואינה נמחקת.
          {payment.receipt_number && <> לתשלום זה הונפקה קבלה <span dir="ltr">{payment.receipt_number}</span>.</>}
        </p>
        <Field label="סיבת הביטול *"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} required autoFocus /></Field>
        <div className="flex gap-2">
          <button className="btn-danger" disabled={saving}>ביטול התשלום</button>
          <button type="button" className="btn-secondary" onClick={onClose}>חזרה</button>
        </div>
      </form>
    </Modal>
  );
}
