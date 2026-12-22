import { useState } from 'react';
import { money } from '../lib/format';

// צבעים שנבדקו בכלי בדיקת הפלטה (dataviz validate_palette): ניגוד מספיק גם לעיוורון צבעים.
// הזהב בהיר יחסית על לבן, ולכן יש מקרא, חלונית מידע בריחוף וטבלה עם המספרים המדויקים.
const INCOME = '#3a5ea8'; // brand-500
const EXPENSE = '#cfa84f'; // gold-400

const W = 720;
const H = 260;
const PAD = { top: 12, right: 12, bottom: 28, left: 56 };

type Month = { month: string; income: number; expenses: number };

const monthShort = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('he-IL', { month: 'short' });
};
const monthLong = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });
};

/** ציר עם צעדים עגולים (1, 2, 2.5 או 5 כפול חזקת 10), בערך 5 קווי רשת */
function niceTicks(v: number) {
  const target = v > 0 ? v / 5 : 200;
  const exp = 10 ** Math.floor(Math.log10(target));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * exp).find((s) => s >= target)!;
  const max = Math.max(step, Math.ceil(v / step) * step);
  return { max, ticks: Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step) };
}
const compact = (n: number) => (n >= 1000 ? `${Number((n / 1000).toFixed(1))}K` : String(Math.round(n)));

/** עמודה עם פינות מעוגלות רק בקצה העליון (4px), צמודה לבסיס */
function barPath(x: number, y: number, w: number, h: number) {
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

/** הכנסות מול הוצאות לפי חודש: שתי עמודות לכל חודש, ציר אחד */
export function MonthlyChart({ months }: { months: Month[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const { max, ticks } = niceTicks(Math.max(...months.map((m) => Math.max(m.income, m.expenses))));
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / months.length;
  const barW = Math.max(4, Math.min(28, (slot - 12) / 2 - 1));
  const gap = 2; // רווח בצבע הרקע בין שתי העמודות
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;
  const h = hover !== null ? months[hover] : null;

  return (
    <div>
      {/* מקרא: תמיד מוצג כשיש שתי סדרות. הטקסט בצבע טקסט רגיל, והריבוע הצבעוני מזהה */}
      <ul className="mb-2 flex gap-4 text-sm text-slate-700" aria-label="מקרא">
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm" style={{ background: INCOME }} aria-hidden />הכנסות</li>
        <li className="flex items-center gap-1.5"><span className="h-3 w-3 rounded-sm" style={{ background: EXPENSE }} aria-hidden />הוצאות</li>
      </ul>
      <div className="relative" dir="ltr">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="תרשים עמודות: הכנסות מול הוצאות לפי חודש. המספרים המדויקים נמצאים בטבלה שמתחת לתרשים.">
          {/* רשת וציר: עדינים */}
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? '#94a3b8' : '#e2e8f0'} strokeWidth={1} />
              <text x={PAD.left - 8} y={y(t)} textAnchor="end" dominantBaseline="middle" fontSize="11" fill="#64748b">₪{compact(t)}</text>
            </g>
          ))}
          {months.map((m, i) => {
            const cx = PAD.left + slot * i + slot / 2;
            const xi = cx - gap / 2 - barW;
            const xe = cx + gap / 2;
            return (
              <g key={m.month}>
                {hover === i && <rect x={PAD.left + slot * i + 2} y={PAD.top} width={slot - 4} height={plotH} fill="#f1f5fc" rx={6} />}
                <path d={barPath(xi, y(m.income), barW, y(0) - y(m.income))} fill={INCOME} />
                <path d={barPath(xe, y(m.expenses), barW, y(0) - y(m.expenses))} fill={EXPENSE} />
                <text x={cx} y={H - 8} textAnchor="middle" fontSize="11" fill="#64748b">{monthShort(m.month)}</text>
                {/* אזור ריחוף רחב מהעמודות, גם למקלדת */}
                <rect
                  x={PAD.left + slot * i}
                  y={PAD.top}
                  width={slot}
                  height={plotH + PAD.bottom}
                  fill="transparent"
                  tabIndex={0}
                  role="button"
                  aria-label={`${monthLong(m.month)}: הכנסות ${money(m.income)}, הוצאות ${money(m.expenses)}`}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  className="cursor-default outline-none focus-visible:stroke-brand-400"
                  strokeWidth={2}
                />
              </g>
            );
          })}
        </svg>
        {h && hover !== null && (
          <div
            className="pointer-events-none absolute top-2 z-10 min-w-[11rem] rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm shadow-lift"
            style={{ left: `${Math.min(78, Math.max(2, ((PAD.left + slot * hover + slot / 2) / W) * 100 - 12))}%` }}
            dir="rtl"
            role="status"
          >
            <p className="mb-1 font-semibold text-slate-900">{monthLong(h.month)}</p>
            <p className="flex items-center justify-between gap-3 text-slate-700"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: INCOME }} />הכנסות</span>{money(h.income)}</p>
            <p className="flex items-center justify-between gap-3 text-slate-700"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: EXPENSE }} />הוצאות</span>{money(h.expenses)}</p>
            <p className="mt-1 flex justify-between gap-3 border-t border-slate-100 pt-1 font-medium text-slate-900"><span>רווח</span>{money(h.income - h.expenses)}</p>
          </div>
        )}
      </div>
    </div>
  );
}
