import { useId, useRef, useState } from 'react';
import { money } from '../lib/format';
import type { Product } from '../lib/types';

const MAX_SUGGESTIONS = 8;

/** כל מילה שהוקלדה צריכה להופיע בשם או בקטגוריה ("שקע כפ" מוצא "נקודת שקע כפול") */
// מילים נרדפות נפוצות בשטח: "ארון חשמל" = לוח חשמל, "פחת" = ממסר פחת, "נורה" = תאורה
const SYNONYMS: Record<string, string[]> = { ארון: ['לוח'], נורה: ['תאורה', 'מאור'], מנורה: ['תאורה', 'מאור'], חוט: ['חוט', 'כבל'], כבל: ['כבל', 'חוט'] };

function matches(p: Product, text: string) {
  const hay = `${p.name} ${p.category}`;
  return text.split(/\s+/).filter(Boolean).every((w) => {
    if (hay.includes(w)) return true;
    const key = Object.keys(SYNONYMS).find((k) => k.startsWith(w) || w.startsWith(k));
    return !!key && SYNONYMS[key].some((s) => hay.includes(s));
  });
}

export const productLabel = (p: Product) => (p.unit && p.unit !== 'יחידה' ? `${p.name} (${p.unit})` : p.name);

/**
 * שדה תיאור עם השלמה אוטומטית מהמחירון (תבנית combobox נגישה, A1/A7):
 * חיצים למעלה/למטה לבחירה, Enter לאישור, Esc לסגירה. אפשר גם להקליד טקסט חופשי.
 */
export function ProductAutocomplete({
  value, onChange, onPick, products, disabled, placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  onPick: (p: Product) => void;
  products: Product[];
  disabled?: boolean;
  placeholder?: string;
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const blurTimer = useRef<number>();

  const text = value.trim();
  const suggestions = text.length >= 1
    ? products.filter((p) => matches(p, text) && productLabel(p) !== value).slice(0, MAX_SUGGESTIONS)
    : [];
  const show = open && !disabled && suggestions.length > 0;

  const pick = (p: Product) => {
    onPick(p);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!show) {
      if (e.key === 'ArrowDown' && suggestions.length) { setOpen(true); setActive(0); e.preventDefault(); }
      return;
    }
    if (e.key === 'ArrowDown') { setActive((i) => (i + 1) % suggestions.length); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { setActive((i) => (i - 1 + suggestions.length) % suggestions.length); e.preventDefault(); }
    else if (e.key === 'Enter') { pick(suggestions[Math.min(active, suggestions.length - 1)]); e.preventDefault(); }
    else if (e.key === 'Escape') { setOpen(false); e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); }
  };

  return (
    <div className="relative">
      <input
        className="input"
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        role="combobox"
        aria-expanded={show}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={show ? `${listId}-${active}` : undefined}
        autoComplete="off"
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(0); }}
        onFocus={() => setOpen(true)}
        onBlur={() => { blurTimer.current = window.setTimeout(() => setOpen(false), 150); }}
        onKeyDown={onKeyDown}
      />
      {show && (
        <ul
          id={listId}
          role="listbox"
          aria-label="הצעות מהמחירון"
          className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lift"
        >
          {suggestions.map((p, i) => (
            <li
              key={p.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm ${i === active ? 'bg-brand-50 text-brand-900' : 'text-slate-800'}`}
              onMouseEnter={() => setActive(i)}
              // mousedown ולא click: כדי שהבחירה תקרה לפני שהשדה מאבד מיקוד
              onMouseDown={(e) => { e.preventDefault(); window.clearTimeout(blurTimer.current); pick(p); }}
            >
              <span>
                {p.name}
                <span className="mr-2 text-xs text-slate-500">{p.category}</span>
              </span>
              <span className="shrink-0 text-xs text-slate-600">
                {p.unit_price !== null && p.unit_price !== '' ? `${money(Number(p.unit_price))} / ${p.unit}` : p.unit}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
