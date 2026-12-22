import { useMemo, useState } from 'react';
import { money } from '../lib/format';
import type { Product } from '../lib/types';
import { useApi } from '../lib/useApi';
import { Empty, ErrorBox, Modal, Spinner } from './ui';
import { Icon } from './icons';

export type PickedProduct = { description: string; quantity: number; unit_price: number | '' };

/** בחירת מוצרים ועבודות מהמחירון להצעת מחיר. אפשר לבחור כמה פריטים ולקבוע כמות לכל אחד */
export function ProductPicker({ onClose, onAdd }: { onClose: () => void; onAdd: (items: PickedProduct[]) => void }) {
  const { data, error, loading, reload } = useApi<Product[]>('/products');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [qty, setQty] = useState<Record<number, string>>({});

  const categories = useMemo(() => [...new Set((data || []).map((p) => p.category))], [data]);
  const term = search.trim();
  const visible = (data || []).filter(
    (p) => (!category || p.category === category) && (!term || p.name.includes(term) || p.category.includes(term))
  );
  const grouped = visible.reduce<Record<string, Product[]>>((acc, p) => {
    (acc[p.category] ||= []).push(p);
    return acc;
  }, {});

  const selected = (data || []).filter((p) => qty[p.id] !== undefined);
  const toggle = (p: Product) =>
    setQty((q) => {
      const next = { ...q };
      if (next[p.id] !== undefined) delete next[p.id];
      else next[p.id] = '1';
      return next;
    });

  const add = () => {
    onAdd(
      selected.map((p) => ({
        // היחידה נכתבת בתיאור כשהיא לא "יחידה", כדי שהלקוח יבין את הכמות (למשל "מטר")
        description: p.unit && p.unit !== 'יחידה' ? `${p.name} (${p.unit})` : p.name,
        quantity: Number(qty[p.id]) > 0 ? Number(qty[p.id]) : 1,
        unit_price: p.unit_price === null || p.unit_price === '' ? '' : Number(p.unit_price),
      }))
    );
  };

  return (
    <Modal open onClose={onClose} wide title="בחירה מהמחירון">
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <label className="relative min-w-[12rem] flex-1">
            <span className="sr-only">חיפוש במחירון</span>
            <Icon name="search" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input className="input pr-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="חיפוש: שקע, לוח, ספוט…" autoFocus />
          </label>
          <label>
            <span className="sr-only">קטגוריה</span>
            <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">כל הקטגוריות</option>
              {categories.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
        </div>

        {error && <ErrorBox message={error} onRetry={reload} />}
        {loading && !data ? <Spinner /> : !visible.length ? <Empty title="לא נמצאו פריטים" /> : (
          <div className="max-h-[55vh] space-y-4 overflow-y-auto pl-1">
            {Object.entries(grouped).map(([cat, items]) => (
              <fieldset key={cat}>
                <legend className="mb-1 text-sm font-semibold text-brand-800">{cat}</legend>
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {items.map((p) => {
                    const on = qty[p.id] !== undefined;
                    return (
                      <li key={p.id} className={`flex items-center gap-3 px-3 py-2 ${on ? 'bg-brand-50' : ''}`}>
                        <input id={`pp-${p.id}`} type="checkbox" className="h-4 w-4 accent-brand-700" checked={on} onChange={() => toggle(p)} />
                        <label htmlFor={`pp-${p.id}`} className="flex-1 cursor-pointer text-sm">
                          {p.name}
                          <span className="mr-2 text-xs text-slate-500">
                            ({p.unit}{p.unit_price !== null && p.unit_price !== '' ? ` · ${money(Number(p.unit_price))}` : ' · ללא מחיר'})
                          </span>
                        </label>
                        {on && (
                          <label className="flex items-center gap-1 text-xs text-slate-600">
                            כמות
                            <input
                              className="input w-20 py-1 text-center"
                              type="number"
                              min="0"
                              step="0.01"
                              value={qty[p.id]}
                              onChange={(e) => setQty((q) => ({ ...q, [p.id]: e.target.value }))}
                            />
                          </label>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <p className="text-sm text-slate-600">נבחרו {selected.length} פריטים. אפשר לשנות תיאור ומחיר בהצעה אחרי ההוספה.</p>
          <div className="flex gap-2">
            <button className="btn-primary" onClick={add} disabled={!selected.length}>הוספה להצעה</button>
            <button className="btn-secondary" onClick={onClose}>ביטול</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
