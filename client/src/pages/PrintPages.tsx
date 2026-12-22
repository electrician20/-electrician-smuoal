import { useEffect, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { date, money } from '../lib/format';
import { PAYMENT_METHOD, PAYMENT_TYPE } from '../lib/labels';
import type { Payment, Quote } from '../lib/types';
import { useApi } from '../lib/useApi';
import { ErrorBox, Spinner } from '../components/ui';

export interface Settings {
  vat_rate: number;
  business: { name: string; owner: string; id_number: string; phone: string; email: string; address: string; tax_registered?: boolean };
}

function Sheet({ title, number, children, ready }: { title: string; number: string; children: ReactNode; ready: boolean }) {
  const settings = useApi<Settings>('/settings');
  const b = settings.data?.business;
  useEffect(() => {
    if (ready && settings.data) document.title = `${title} ${number}`;
  }, [ready, settings.data, title, number]);

  return (
    <div className="min-h-screen bg-slate-200 py-6 print:bg-white print:py-0">
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] gap-2 px-4">
        <button className="btn-primary" onClick={() => window.print()}>הדפסה / שמירה כ-PDF</button>
        <button className="btn-secondary" onClick={() => window.close()}>סגירה</button>
        <span className="self-center text-xs text-slate-600">לשמירה כ-PDF: בחלון ההדפסה בחרו "שמירה כ-PDF" כמדפסת.</span>
      </div>
      <div className="mx-auto min-h-[297mm] max-w-[210mm] bg-white p-[14mm] shadow print:min-h-0 print:p-0 print:shadow-none">
        <header className="mb-8 flex items-start justify-between border-b-2 border-slate-800 pb-4">
          <div>
            <h1 className="text-2xl font-bold">{b?.name || 'שם העסק'}</h1>
            <p className="text-sm text-slate-600">{b?.owner}{b?.id_number && ` · עוסק מורשה ${b.id_number}`}</p>
            <p className="text-sm text-slate-600">{[b?.address, b?.phone, b?.email].filter(Boolean).join(' · ')}</p>
          </div>
          <div className="text-left">
            <p className="text-xl font-bold">{title}</p>
            <p className="font-mono text-lg" dir="ltr">{number}</p>
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}

export function PrintQuotePage() {
  const { projectId, quoteId } = useParams();
  const { data: q, error } = useApi<Quote>(`/projects/${projectId}/quotes/${quoteId}`);
  if (error) return <div className="p-6"><ErrorBox message={error} /></div>;
  if (!q) return <Spinner />;
  return (
    <Sheet title="הצעת מחיר" number={q.quote_number} ready>
      <section className="mb-6 grid grid-cols-2 gap-4 text-sm">
        <div>
          <p className="font-semibold">לכבוד:</p>
          <p>{q.customer_name || '—'}</p>
          {q.customer_address && <p>{q.customer_address}</p>}
          {q.customer_phone && <p dir="ltr" className="text-right">{q.customer_phone}</p>}
        </div>
        <div className="text-left">
          <p>תאריך: {date(q.sent_at || q.created_at)}</p>
          {q.valid_until && <p>בתוקף עד: {date(q.valid_until)}</p>}
          <p>פרויקט: {q.project_name}</p>
          {q.project_address && <p>כתובת העבודה: {q.project_address}</p>}
        </div>
      </section>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-slate-100">
            <th scope="col" className="border border-slate-300 px-2 py-1.5 text-right">#</th>
            <th scope="col" className="border border-slate-300 px-2 py-1.5 text-right">תיאור</th>
            <th scope="col" className="border border-slate-300 px-2 py-1.5 text-right">כמות</th>
            <th scope="col" className="border border-slate-300 px-2 py-1.5 text-right">מחיר יחידה</th>
            <th scope="col" className="border border-slate-300 px-2 py-1.5 text-right">סה״כ</th>
          </tr>
        </thead>
        <tbody>
          {q.items?.map((it, i) => (
            <tr key={it.id ?? i}>
              <td className="border border-slate-300 px-2 py-1.5">{i + 1}</td>
              <td className="border border-slate-300 px-2 py-1.5">{it.description}</td>
              <td className="border border-slate-300 px-2 py-1.5">{Number(it.quantity)}</td>
              <td className="border border-slate-300 px-2 py-1.5">{money(it.unit_price)}</td>
              <td className="border border-slate-300 px-2 py-1.5">{money(it.line_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-4 flex justify-end">
        <dl className="w-64 text-sm">
          <div className="flex justify-between py-0.5"><dt>סכום לפני מע״מ</dt><dd>{money(q.subtotal)}</dd></div>
          <div className="flex justify-between py-0.5"><dt>מע״מ {Math.round((q.vat_rate ?? 0.18) * 100)}%</dt><dd>{money(q.vat)}</dd></div>
          <div className="flex justify-between border-t-2 border-slate-800 py-1 text-base font-bold"><dt>סה״כ לתשלום</dt><dd>{money(q.total)}</dd></div>
        </dl>
      </div>
      {q.notes && <p className="mt-6 whitespace-pre-wrap text-sm"><b>הערות: </b>{q.notes}</p>}
      <div className="mt-16 grid grid-cols-2 gap-10 text-sm">
        <div className="border-t border-slate-400 pt-1">חתימת הלקוח ואישור ההצעה</div>
        <div className="border-t border-slate-400 pt-1">תאריך</div>
      </div>
    </Sheet>
  );
}

export function PrintReceiptPage() {
  const { projectId, paymentId } = useParams();
  const { data: p, error } = useApi<Payment>(`/projects/${projectId}/payments/${paymentId}`);
  const settings = useApi<Settings>('/settings');
  if (error) return <div className="p-6"><ErrorBox message={error} /></div>;
  if (!p || !settings.data) return <Spinner />;
  if (!p.receipt_number) return <div className="p-6"><ErrorBox message="לתשלום זה טרם הונפקה קבלה" /></div>;
  // B7: קבלה רשמית רק מתוכנה רשומה ברשות המסים. עד אז זה אישור פנימי בלבד
  const official = !!settings.data.business.tax_registered;
  return (
    <Sheet title={official ? 'קבלה' : 'אישור תשלום'} number={p.receipt_number} ready>
      {!official && (
        <p className="mb-4 rounded border border-slate-400 bg-slate-50 p-2 text-center text-sm font-semibold">
          אישור תשלום פנימי. אינו מהווה קבלה או חשבונית מס.
        </p>
      )}
      {p.voided_at && <p className="mb-4 rounded border-2 border-red-600 p-2 text-center text-lg font-bold text-red-600">מבוטל{p.void_reason ? ` — ${p.void_reason}` : ''}</p>}
      <section className="mb-6 grid grid-cols-2 gap-4 text-sm">
        <div>
          <p className="font-semibold">התקבל מאת:</p>
          <p>{p.customer_name || '—'}</p>
          {p.customer_address && <p>{p.customer_address}</p>}
        </div>
        <div className="text-left">
          <p>תאריך תשלום: {date(p.paid_at)}</p>
          <p>עבור: {p.project_name}</p>
        </div>
      </section>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="bg-slate-100">
            <th scope="col" className="border border-slate-300 px-2 py-1.5 text-right">פירוט</th>
            <th scope="col" className="border border-slate-300 px-2 py-1.5 text-right">אמצעי תשלום</th>
            <th scope="col" className="border border-slate-300 px-2 py-1.5 text-right">אסמכתא / הערות</th>
            <th scope="col" className="border border-slate-300 px-2 py-1.5 text-right">סכום</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="border border-slate-300 px-2 py-1.5">{PAYMENT_TYPE[p.payment_type]} — {p.project_name}</td>
            <td className="border border-slate-300 px-2 py-1.5">{PAYMENT_METHOD[p.method]}</td>
            <td className="border border-slate-300 px-2 py-1.5">{p.notes || '—'}</td>
            <td className="border border-slate-300 px-2 py-1.5 font-semibold">{money(p.amount)}</td>
          </tr>
        </tbody>
      </table>
      <p className="mt-4 text-left text-lg font-bold">סה״כ התקבל: {money(p.amount)}</p>
      <div className="mt-16 w-64 border-t border-slate-400 pt-1 text-sm">חתימה</div>
    </Sheet>
  );
}
