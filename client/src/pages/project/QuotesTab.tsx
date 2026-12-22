import { useState } from 'react';
import { api, ApiError } from '../../lib/api';
import { date, money } from '../../lib/format';
import { QUOTE_STATUS } from '../../lib/labels';
import type { Project, Quote, QuoteItem } from '../../lib/types';
import { errMsg, useApi } from '../../lib/useApi';
import type { Settings } from '../PrintPages';
import { Empty, ErrorBox, Field, Modal, Spinner, StatusBadge, useConfirm, useToast } from '../../components/ui';
import { VoiceTextarea } from '../../components/VoiceTextarea';
import { ProductPicker, type PickedProduct } from '../../components/ProductPicker';
import { ProductAutocomplete, productLabel } from '../../components/ProductAutocomplete';
import type { Product } from '../../lib/types';


export function QuotesTab({ project, onChange }: { project: Project; onChange: () => void }) {
  const { data, error, loading, reload } = useApi<Quote[]>(`/projects/${project.id}/quotes`);
  const [editing, setEditing] = useState<Quote | 'new' | null>(null);
  const toast = useToast();
  const confirm = useConfirm();

  const refresh = () => {
    reload();
    onChange();
  };

  const setStatus = async (q: Quote, status: string) => {
    if (status === 'sent') {
      const ok = await confirm({
        title: 'סימון ההצעה כנשלחה',
        message: 'לאחר הסימון כ"נשלחה" לא ניתן יהיה לערוך את שורות ההצעה והסכומים. תיקון ייעשה בהצעה חדשה.',
        confirmText: 'סימון כנשלחה',
      });
      if (!ok) return;
    }
    try {
      await api.patch(`/projects/${project.id}/quotes/${q.id}/status`, { status });
      toast('הסטטוס עודכן');
      refresh();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  const duplicate = async (q: Quote) => {
    try {
      const full = await api.get<Quote>(`/projects/${project.id}/quotes/${q.id}`);
      const copy = await api.post<Quote>(`/projects/${project.id}/quotes`, {
        items: full.items?.map(({ description, quantity, unit_price }) => ({ description, quantity, unit_price })),
        notes: full.notes,
      });
      toast(`נוצרה הצעה חדשה ${copy.quote_number}`);
      reload();
      setEditing(copy);
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  const remove = async (q: Quote) => {
    if (!(await confirm({ title: 'מחיקת טיוטה', message: `למחוק את ${q.quote_number}?`, confirmText: 'מחיקה', danger: true }))) return;
    try {
      await api.del(`/projects/${project.id}/quotes/${q.id}`);
      refresh();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  return (
    <section className="card">
      <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <h2 className="font-semibold">הצעות מחיר</h2>
        <button className="btn-primary btn-sm" onClick={() => setEditing('new')}>+ הצעה חדשה</button>
      </div>
      {error && <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div>}
      {loading && !data ? <Spinner /> : !data?.length ? <Empty title="עדיין אין הצעות מחיר" /> : (
        <div className="overflow-x-auto">
          <table className="table">
            <thead><tr><th scope="col">מספר</th><th scope="col">תאריך</th><th scope="col">סטטוס</th><th scope="col">לפני מע״מ</th><th scope="col">סה״כ</th><th scope="col" /></tr></thead>
            <tbody>
              {data.map((q) => (
                <tr key={q.id}>
                  <td className="font-mono font-medium" dir="ltr">{q.quote_number}</td>
                  <td>{date(q.created_at)}</td>
                  <td><StatusBadge map={QUOTE_STATUS} value={q.status} /></td>
                  <td>{money(q.subtotal)}</td>
                  <td className="font-semibold">{money(q.total)}</td>
                  <td>
                    <div className="flex flex-wrap justify-end gap-1">
                      <button className="btn-secondary btn-sm" onClick={() => setEditing(q)}>{q.status === 'draft' ? 'עריכה' : 'צפייה'}</button>
                      <a className="btn-secondary btn-sm" href={`/print/quote/${project.id}/${q.id}`} target="_blank" rel="noreferrer">הדפסה / PDF</a>
                      {q.status === 'draft' && <button className="btn-primary btn-sm" onClick={() => setStatus(q, 'sent')}>סימון כנשלחה</button>}
                      {q.status === 'sent' && (
                        <>
                          <button className="btn-sm btn bg-emerald-600 text-white hover:bg-emerald-700" onClick={() => setStatus(q, 'approved')}>אושרה</button>
                          <button className="btn-secondary btn-sm" onClick={() => setStatus(q, 'rejected')}>נדחתה</button>
                        </>
                      )}
                      {q.status !== 'draft' && <button className="btn-ghost btn-sm" onClick={() => duplicate(q)}>שכפול לתיקון</button>}
                      {q.status === 'draft' && <button className="btn-ghost btn-sm text-red-600" onClick={() => remove(q)}>מחיקה</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && (
        <QuoteEditor
          projectId={project.id}
          quoteId={editing === 'new' ? null : editing.id}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); refresh(); }}
        />
      )}
    </section>
  );
}

const emptyItem = (): QuoteItem => ({ description: '', quantity: 1, unit_price: '' });

function QuoteEditor({ projectId, quoteId, onClose, onSaved }: { projectId: number; quoteId: number | null; onClose: () => void; onSaved: () => void }) {
  const existing = useApi<Quote>(quoteId ? `/projects/${projectId}/quotes/${quoteId}` : null);
  const settings = useApi<Settings>('/settings');
  // לתצוגה בלבד — החישוב הסופי מתבצע בשרת
  const VAT_RATE = settings.data?.vat_rate ?? 0.18;
  const [items, setItems] = useState<QuoteItem[] | null>(quoteId ? null : [emptyItem()]);
  const [notes, setNotes] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const toast = useToast();
  const catalog = useApi<Product[]>('/products');

  // בחירה מההשלמה האוטומטית: תיאור מהמחירון, ומחיר רק אם בשורה עדיין אין מחיר
  const pickForRow = (idx: number, p: Product) =>
    setItems((list) => list!.map((it, i) => {
      if (i !== idx) return it;
      const hasPrice = it.unit_price !== '' && Number(it.unit_price) > 0;
      const price = p.unit_price === null || p.unit_price === '' ? it.unit_price : Number(p.unit_price);
      return { ...it, description: productLabel(p), unit_price: hasPrice ? it.unit_price : price };
    }));

  // פריטים מהמחירון: מחליפים שורה ריקה (אם יש) ומתווספים בסוף
  const addFromCatalog = (picked: PickedProduct[]) => {
    setItems((list) => [...(list || []).filter((i) => String(i.description).trim()), ...picked]);
    setPicking(false);
    if (picked.some((p) => p.unit_price === '')) toast('לחלק מהפריטים אין מחיר במחירון. יש להשלים מחיר בהצעה.');
  };

  // אתחול מהצעה קיימת
  if (quoteId && existing.data && items === null) {
    setItems(existing.data.items?.map((i) => ({ description: i.description, quantity: i.quantity ?? 1, unit_price: i.unit_price ?? 0 })) || [emptyItem()]);
    setNotes(existing.data.notes || '');
    setValidUntil(existing.data.valid_until || '');
  }

  const locked = !!existing.data && existing.data.status !== 'draft';
  const rows = items || [];
  const subtotal = rows.reduce((s, i) => s + (Number(i.quantity) || 0) * (Number(i.unit_price) || 0), 0);
  const vat = Math.round(subtotal * VAT_RATE * 100) / 100;

  const update = (idx: number, k: keyof QuoteItem, v: string) => setItems((list) => list!.map((it, i) => (i === idx ? { ...it, [k]: v } : it)));
  const move = (idx: number, dir: -1 | 1) =>
    setItems((list) => {
      const copy = [...list!];
      const j = idx + dir;
      if (j < 0 || j >= copy.length) return copy;
      [copy[idx], copy[j]] = [copy[j], copy[idx]];
      return copy;
    });

  const save = async () => {
    setSaving(true);
    setError(null);
    const body = {
      items: rows.filter((i) => String(i.description).trim()).map((i) => ({
        description: i.description,
        quantity: i.quantity === '' ? 1 : Number(i.quantity),
        unit_price: i.unit_price === '' ? 0 : Number(i.unit_price),
      })),
      notes,
      valid_until: validUntil || null,
    };
    try {
      if (quoteId) await api.put(`/projects/${projectId}/quotes/${quoteId}`, body);
      else await api.post(`/projects/${projectId}/quotes`, body);
      toast('ההצעה נשמרה');
      onSaved();
    } catch (e) {
      setError(e instanceof ApiError && e.code === 'QUOTE_LOCKED' ? e.message : errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} wide title={existing.data ? `הצעת מחיר ${existing.data.quote_number}` : 'הצעת מחיר חדשה'}>
      {quoteId && !existing.data ? <Spinner /> : (
        <div className="space-y-4">
          {locked && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              ההצעה נשלחה ולכן נעולה לעריכה. לתיקון — סגרו את החלון ולחצו "שכפול לתיקון".
            </p>
          )}
          {/* במסך רחב בלי גלילה, כדי שרשימת ההשלמה לא תיחתך */}
          <div className="overflow-x-auto pb-1 lg:overflow-visible">
            <table className="table">
              <thead><tr><th scope="col" className="w-8">#</th><th scope="col">תיאור</th><th scope="col" className="w-24">כמות</th><th scope="col" className="w-32">מחיר יחידה</th><th scope="col" className="w-32">סה״כ שורה</th><th scope="col" className="w-24" /></tr></thead>
              <tbody>
                {rows.map((it, idx) => (
                  <tr key={idx}>
                    <td className="text-slate-500">{idx + 1}</td>
                    <td className="min-w-[16rem]">
                      <ProductAutocomplete
                        value={String(it.description)}
                        onChange={(v) => update(idx, 'description', v)}
                        onPick={(p) => pickForRow(idx, p)}
                        products={catalog.data || []}
                        disabled={locked}
                        placeholder="התחילי להקליד, למשל: לוח, שקע, ספוט"
                      />
                    </td>
                    <td><input className="input" type="number" min="0" step="0.01" value={it.quantity} onChange={(e) => update(idx, 'quantity', e.target.value)} disabled={locked} /></td>
                    <td><input className="input" type="number" min="0" step="0.01" value={it.unit_price} onChange={(e) => update(idx, 'unit_price', e.target.value)} disabled={locked} placeholder="0" /></td>
                    <td className="font-medium">{money((Number(it.quantity) || 0) * (Number(it.unit_price) || 0))}</td>
                    <td>
                      {!locked && (
                        <div className="flex gap-0.5">
                          <button className="btn-ghost btn-sm" onClick={() => move(idx, -1)} title="למעלה">↑</button>
                          <button className="btn-ghost btn-sm" onClick={() => move(idx, 1)} title="למטה">↓</button>
                          <button className="btn-ghost btn-sm text-red-600" onClick={() => setItems((l) => l!.filter((_, i) => i !== idx))} title="הסרה">×</button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!locked && (
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary btn-sm" onClick={() => setPicking(true)}>+ בחירה מהמחירון</button>
              <button className="btn-secondary btn-sm" onClick={() => setItems((l) => [...(l || []), emptyItem()])}>+ שורה ידנית</button>
            </div>
          )}
          {picking && <ProductPicker onClose={() => setPicking(false)} onAdd={addFromCatalog} />}

          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="grid flex-1 gap-3 sm:grid-cols-2">
              <Field label="בתוקף עד"><input className="input" type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} disabled={locked} /></Field>
              <Field label="הערות להצעה" className="sm:col-span-2"><VoiceTextarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} disabled={locked} /></Field>
            </div>
            <dl className="min-w-[220px] space-y-1 rounded-lg bg-slate-50 p-3 text-sm">
              <div className="flex justify-between"><dt>סכום לפני מע״מ</dt><dd>{money(subtotal)}</dd></div>
              <div className="flex justify-between"><dt>מע״מ {VAT_RATE * 100}%</dt><dd>{money(vat)}</dd></div>
              <div className="flex justify-between border-t border-slate-200 pt-1 text-base font-bold"><dt>סה״כ לתשלום</dt><dd>{money(subtotal + vat)}</dd></div>
            </dl>
          </div>
          {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
          <div className="flex gap-2">
            {!locked && <button className="btn-primary" onClick={save} disabled={saving}>{saving ? 'שומר…' : 'שמירה'}</button>}
            <button className="btn-secondary" onClick={onClose}>סגירה</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
