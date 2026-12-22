import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Icon, type IconName } from './icons';

type Tone = 'gray' | 'blue' | 'green' | 'amber' | 'red' | 'purple';
const TONES: Record<Tone, { cls: string; dot: string }> = {
  gray: { cls: 'bg-slate-100 text-slate-700 ring-slate-200', dot: 'bg-slate-500' },
  blue: { cls: 'bg-brand-50 text-brand-800 ring-brand-200', dot: 'bg-brand-500' },
  green: { cls: 'bg-emerald-50 text-emerald-800 ring-emerald-200', dot: 'bg-emerald-600' },
  amber: { cls: 'bg-amber-50 text-amber-900 ring-amber-200', dot: 'bg-amber-500' },
  red: { cls: 'bg-red-50 text-red-800 ring-red-200', dot: 'bg-red-600' },
  purple: { cls: 'bg-violet-50 text-violet-800 ring-violet-200', dot: 'bg-violet-600' },
};

/** תג סטטוס: הצבע תמיד מלווה בטקסט (נגישות A13) */
export function Badge({ tone = 'gray', children }: { tone?: Tone; children: ReactNode }) {
  const t = TONES[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${t.cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${t.dot}`} aria-hidden />
      {children}
    </span>
  );
}

export function StatusBadge({ map, value }: { map: Record<string, { label: string; tone: Tone }>; value: string }) {
  const m = map[value] || { label: value, tone: 'gray' as Tone };
  return <Badge tone={m.tone}>{m.label}</Badge>;
}

/** שדה טופס עם תווית מקושרת. required מוצג גם בטקסט ולא רק בצבע (A9) */
export function Field({ label, children, hint, className = '', required = false }: { label: string; children: ReactNode; hint?: string; className?: string; required?: boolean }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">
        {label}
        {required && <span className="text-red-700"> *<span className="sr-only"> (שדה חובה)</span></span>}
      </span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-slate-600">{hint}</span>}
    </label>
  );
}

export function Spinner({ text = 'טוען…' }: { text?: string }) {
  return (
    <div className="flex items-center justify-center gap-2.5 py-12 text-sm text-slate-600" role="status">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-brand-100 border-t-brand-600" aria-hidden />
      {text}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
      <span className="flex items-center gap-2"><Icon name="alert" className="h-4 w-4" />{message}</span>
      {onRetry && <button className="btn-secondary btn-sm" onClick={onRetry}>נסו שוב</button>}
    </div>
  );
}

export function Empty({ title, children, icon = 'doc' }: { title: string; children?: ReactNode; icon?: IconName }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
      <span className="mb-1 grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-500"><Icon name={icon} className="h-6 w-6" /></span>
      <p className="font-medium text-slate-700">{title}</p>
      {children && <div className="text-sm text-slate-600">{children}</div>}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold sm:text-[1.7rem]">{title}</h1>
        {subtitle && <div className="mt-1 text-sm text-slate-600">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** כרטיס נתון מרכזי בדשבורד */
export function StatCard({ label, value, icon, tone = 'brand', hint }: { label: string; value: ReactNode; icon: IconName; tone?: 'brand' | 'gold' | 'red' | 'green'; hint?: ReactNode }) {
  const tones = {
    brand: 'bg-brand-50 text-brand-700',
    gold: 'bg-gold-100 text-gold-800',
    red: 'bg-red-50 text-red-700',
    green: 'bg-emerald-50 text-emerald-700',
  } as const;
  return (
    <div className="card flex h-full items-start gap-4 p-5 transition-shadow hover:shadow-lift">
      <span className={`grid h-11 w-11 place-items-center rounded-xl ${tones[tone]}`}><Icon name={icon} /></span>
      <div className="min-w-0">
        <p className="text-sm text-slate-600">{label}</p>
        <p className="mt-0.5 text-2xl font-semibold tabular-nums text-brand-950">{value}</p>
        {hint && <p className="mt-1 text-xs text-slate-600">{hint}</p>}
      </div>
    </div>
  );
}

const FOCUSABLE = 'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

const modalStack: object[] = [];

/** חלון קופץ נגיש (A7): המיקוד נכנס לחלון ונשאר בו, Esc סוגר, והמיקוד חוזר לכפתור שפתח */
export function Modal({ open, onClose, title, children, wide = false }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const node = panel.current;
    const first = node?.querySelector<HTMLElement>('[autofocus]') || node?.querySelector<HTMLElement>(FOCUSABLE);
    (first || node)?.focus();
    // חלונות מקוננים (למשל מחירון מתוך הצעת מחיר): רק החלון העליון מגיב למקלדת
    const token = {};
    modalStack.push(token);
    const onKey = (e: KeyboardEvent) => {
      if (modalStack[modalStack.length - 1] !== token) return;
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      }
      if (e.key === 'Tab' && node) {
        const items = [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
        if (!items.length) return;
        const [a, z] = [items[0], items[items.length - 1]];
        if (e.shiftKey && document.activeElement === a) {
          e.preventDefault();
          z.focus();
        } else if (!e.shiftKey && document.activeElement === z) {
          e.preventDefault();
          a.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      modalStack.splice(modalStack.indexOf(token), 1);
      if (!modalStack.length) document.body.style.overflow = '';
      opener?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-brand-950/40 p-4 backdrop-blur-[2px] sm:items-center" onMouseDown={onClose}>
      <div
        ref={panel}
        tabIndex={-1}
        className={`card my-8 w-full animate-fade-up shadow-lift ${wide ? 'max-w-4xl' : 'max-w-lg'}`}
        onMouseDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="card-header">
          <h2 id={titleId} className="text-lg font-semibold text-brand-900">{title}</h2>
          <button className="btn-ghost btn-sm h-9 w-9 !px-0" onClick={onClose} aria-label="סגירת החלון">
            <Icon name="close" className="h-5 w-5" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

/** לשוניות נגישות (role=tablist, ניווט בחצים) */
export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void; label: string }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: React.KeyboardEvent, i: number) => {
    // RTL: חץ שמאלה = הלשונית הבאה
    const dir = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const next = (i + dir + tabs.length) % tabs.length;
    onChange(tabs[next].id);
    refs.current[next]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className="no-print -mx-1 flex gap-1 overflow-x-auto border-b border-slate-200 px-1">
      {tabs.map((t, i) => {
        const active = t.id === value;
        return (
          <button
            key={t.id}
            ref={(el) => { refs.current[i] = el; }}
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={active}
            aria-controls={`panel-${t.id}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(t.id)}
            onKeyDown={(e) => onKey(e, i)}
            className={`relative -mb-px whitespace-nowrap px-3.5 py-2.5 text-sm font-medium transition-colors ${active ? 'text-brand-800' : 'text-slate-600 hover:text-brand-700'}`}
          >
            {t.label}
            {t.count !== undefined && <span className="mr-1.5 rounded-full bg-slate-100 px-1.5 text-xs text-slate-600">{t.count}</span>}
            {active && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-gold-500" aria-hidden />}
          </button>
        );
      })}
    </div>
  );
}

/* ---------- הודעות (toast), מוכרזות לקורא מסך (A18) ---------- */
type ToastKind = 'success' | 'error';
interface ToastMsg { id: number; text: string; kind: ToastKind }
const ToastContext = createContext<(text: string, kind?: ToastKind) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastMsg[]>([]);
  const push = useCallback((text: string, kind: ToastKind = 'success') => {
    const id = Date.now() + Math.random();
    setItems((s) => [...s, { id, text, kind }]);
    setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), kind === 'error' ? 7000 : 3500);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="no-print pointer-events-none fixed bottom-4 left-4 z-[60] flex flex-col gap-2" aria-live="polite" role="status">
        {items.map((t) => (
          <div key={t.id} className={`pointer-events-auto flex animate-fade-up items-center gap-2 rounded-xl px-4 py-3 text-sm text-white shadow-lift ${t.kind === 'error' ? 'bg-red-700' : 'bg-brand-900'}`}>
            <Icon name={t.kind === 'error' ? 'alert' : 'check'} className="h-4 w-4" />
            {t.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
export const useToast = () => useContext(ToastContext);

/* ---------- אישור פעולה (פעולות בלתי הפיכות, S37) ---------- */
interface ConfirmOptions { title: string; message: ReactNode; confirmText?: string; danger?: boolean }
const ConfirmContext = createContext<(o: ConfirmOptions) => Promise<boolean>>(async () => false);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const confirm = useCallback((o: ConfirmOptions) => new Promise<boolean>((resolve) => setState({ ...o, resolve })), []);
  const close = (v: boolean) => {
    state?.resolve(v);
    setState(null);
  };
  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Modal open={!!state} onClose={() => close(false)} title={state?.title || ''}>
        <div className="text-sm leading-relaxed text-slate-700">{state?.message}</div>
        <div className="mt-6 flex justify-start gap-2">
          <button className={state?.danger ? 'btn-danger' : 'btn-primary'} onClick={() => close(true)} autoFocus>
            {state?.confirmText || 'אישור'}
          </button>
          <button className="btn-secondary" onClick={() => close(false)}>ביטול</button>
        </div>
      </Modal>
    </ConfirmContext.Provider>
  );
}
export const useConfirm = () => useContext(ConfirmContext);
