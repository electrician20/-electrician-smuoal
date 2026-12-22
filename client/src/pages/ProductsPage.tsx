import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import type { Product } from '../lib/types';
import { errMsg, useApi } from '../lib/useApi';
import { Empty, ErrorBox, Field, Modal, PageHeader, Spinner, useConfirm, useToast } from '../components/ui';
import { Icon } from '../components/icons';

const UNITS = ['יחידה', 'נקודה', 'מטר', 'שעה', 'ביקור', 'בדיקה', 'קומפלט'];

type Draft = { id?: number; category: string; name: string; unit: string; unit_price: string };

/** מחירון: מוצרים ועבודות לבחירה מהירה בהצעת מחיר */
export function ProductsPage() {
  const { data, error, loading, reload, setData } = useApi<Product[]>('/products?all=1');
  const toast = useToast();
  const confirm = useConfirm();
  const [search, setSearch] = useState('');
  const [prices, setPrices] = useState<Record<number, string>>({});
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState<Draft | null>(null);

  // מחירים לעריכה מהירה בטבלה
  useEffect(() => {
    if (data) setPrices(Object.fromEntries(data.map((p) => [p.id, p.unit_price === null ? '' : String(Number(p.unit_price))])));
  }, [data]);

  const categories = useMemo(() => [...new Set((data || []).map((p) => p.category))], [data]);
  const term = search.trim();
  const visible = (data || []).filter((p) => !term || p.name.includes(term) || p.category.includes(term));
  const grouped = visible.reduce<Record<string, Product[]>>((acc, p) => {
    (acc[p.category] ||= []).push(p);
    return acc;
  }, {});

  const original = (p: Product) => (p.unit_price === null ? '' : String(Number(p.unit_price)));
  const changed = (data || []).filter((p) => (prices[p.id] ?? '') !== original(p));

  const savePrices = async () => {
    setSaving(true);
    try {
      await api.put('/products', { prices: changed.map((p) => ({ id: p.id, unit_price: prices[p.id] === '' ? null : Number(prices[p.id]) })) });
      toast(`עודכנו ${changed.length} מחירים`);
      reload();
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (p: Product) => {
    try {
      const r = await api.put<Product>(`/products/${p.id}`, { is_active: !p.is_active });
      setData((data || []).map((x) => (x.id === p.id ? r : x)));
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  const remove = async (p: Product) => {
    const ok = await confirm({
      title: 'מחיקת פריט מהמחירון',
      message: `למחוק את "${p.name}"? הצעות מחיר שכבר נוצרו לא ישתנו.`,
      confirmText: 'מחיקה',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.del(`/products/${p.id}`);
      setData((data || []).filter((x) => x.id !== p.id));
      toast('הפריט נמחק');
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  return (
    <>
      <PageHeader
        title="מחירון"
        subtitle="מוצרים ועבודות לבחירה מהירה בהצעת מחיר. המחירים לפני מע״מ."
        actions={<button className="btn-primary" onClick={() => setEditing({ category: categories[0] || '', name: '', unit: 'יחידה', unit_price: '' })}><Icon name="plus" className="h-4 w-4" />פריט חדש</button>}
      />
      {error && <ErrorBox message={error} onRetry={reload} />}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <label className="relative min-w-[14rem] flex-1 sm:max-w-sm">
          <span className="sr-only">חיפוש במחירון</span>
          <Icon name="search" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input className="input pr-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="חיפוש…" />
        </label>
        {changed.length > 0 && (
          <>
            <button className="btn-primary" onClick={savePrices} disabled={saving}>{saving ? 'שומר…' : `שמירת ${changed.length} מחירים`}</button>
            <button className="btn-ghost" onClick={() => data && setPrices(Object.fromEntries(data.map((p) => [p.id, original(p)])))}>ביטול שינויים</button>
          </>
        )}
      </div>

      {loading && !data ? <Spinner /> : !visible.length ? <Empty title="אין פריטים" /> : (
        <div className="space-y-5">
          {Object.entries(grouped).map(([cat, items]) => (
            <section key={cat} className="card overflow-hidden">
              <h2 className="border-b border-slate-200 bg-slate-50 px-4 py-2 font-semibold text-brand-900">{cat}</h2>
              <div className="overflow-x-auto">
                <table className="table">
                  <thead><tr><th scope="col">פריט</th><th scope="col" className="w-28">יחידה</th><th scope="col" className="w-40">מחיר ליחידה (₪)</th><th scope="col" className="w-28">בהצעות</th><th scope="col" className="w-40" /></tr></thead>
                  <tbody>
                    {items.map((p) => (
                      <tr key={p.id} className={p.is_active ? '' : 'opacity-60'}>
                        <td>{p.name}</td>
                        <td className="text-slate-600">{p.unit}</td>
                        <td>
                          <input
                            className="input py-1"
                            type="number"
                            min="0"
                            step="0.01"
                            aria-label={`מחיר: ${p.name}`}
                            placeholder="ללא מחיר"
                            value={prices[p.id] ?? ''}
                            onChange={(e) => setPrices((x) => ({ ...x, [p.id]: e.target.value }))}
                          />
                        </td>
                        <td>
                          <button className={`btn-sm btn ${p.is_active ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-100 text-slate-600'}`} onClick={() => toggleActive(p)} aria-pressed={p.is_active}>
                            {p.is_active ? 'מוצג' : 'מוסתר'}
                          </button>
                        </td>
                        <td>
                          <div className="flex justify-end gap-1">
                            <button className="btn-secondary btn-sm" onClick={() => setEditing({ id: p.id, category: p.category, name: p.name, unit: p.unit, unit_price: prices[p.id] ?? '' })}>עריכה</button>
                            <button className="btn-ghost btn-sm text-red-600" onClick={() => remove(p)} aria-label={`מחיקת ${p.name}`}><Icon name="trash" className="h-4 w-4" /></button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ))}
        </div>
      )}

      {editing && (
        <ProductModal
          draft={editing}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); reload(); }}
        />
      )}
    </>
  );
}

function ProductModal({ draft, categories, onClose, onSaved }: { draft: Draft; categories: string[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState(draft);
  const [newCategory, setNewCategory] = useState(!categories.length);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Draft, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body = { category: form.category, name: form.name, unit: form.unit, unit_price: form.unit_price === '' ? null : Number(form.unit_price) };
    try {
      if (form.id) await api.put(`/products/${form.id}`, body);
      else await api.post('/products', body);
      toast(form.id ? 'הפריט עודכן' : 'הפריט נוסף למחירון');
      onSaved();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={form.id ? 'עריכת פריט' : 'פריט חדש במחירון'}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="קטגוריה" required>
          {newCategory ? (
            <input className="input" value={form.category} onChange={(e) => set('category', e.target.value)} required maxLength={60} placeholder="למשל: מצלמות ואזעקות" />
          ) : (
            <select className="input" value={form.category} onChange={(e) => (e.target.value === '__new' ? (setNewCategory(true), set('category', '')) : set('category', e.target.value))} required>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              <option value="__new">+ קטגוריה חדשה…</option>
            </select>
          )}
        </Field>
        <Field label="שם המוצר או העבודה" required>
          <input className="input" value={form.name} onChange={(e) => set('name', e.target.value)} required maxLength={200} autoFocus />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="יחידת מידה">
            <input className="input" list="product-units" value={form.unit} onChange={(e) => set('unit', e.target.value)} maxLength={20} />
            <datalist id="product-units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
          </Field>
          <Field label="מחיר ליחידה (₪, לפני מע״מ)" hint="אפשר להשאיר ריק ולמלא בהצעה">
            <input className="input" type="number" min="0" step="0.01" value={form.unit_price} onChange={(e) => set('unit_price', e.target.value)} />
          </Field>
        </div>
        {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
        <div className="flex gap-2">
          <button className="btn-primary" disabled={busy}>{busy ? 'שומר…' : 'שמירה'}</button>
          <button type="button" className="btn-secondary" onClick={onClose}>ביטול</button>
        </div>
      </form>
    </Modal>
  );
}
