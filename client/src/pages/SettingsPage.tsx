import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { refreshTranscriptionStatus } from '../lib/transcription';
import { errMsg, useApi } from '../lib/useApi';
import { Badge, ErrorBox, Field, PageHeader, Spinner, useConfirm, useToast } from '../components/ui';

interface SettingsView {
  transcription: { provider: string; model: string; key_set: boolean; providers: { value: string; label: string }[] };
  business: {
    name: string; owner: string; id_number: string; phone: string; email: string; address: string;
    tax_registered: boolean; privacy_contact: string; accessibility_contact: string;
  };
}

const BUSINESS_FIELDS: { key: string; from: keyof SettingsView['business']; label: string; type?: string; ltr?: boolean; hint?: string }[] = [
  { key: 'business_name', from: 'name', label: 'שם העסק' },
  { key: 'business_owner', from: 'owner', label: 'שם בעל העסק' },
  { key: 'business_id', from: 'id_number', label: 'מספר עוסק / ח.פ.', ltr: true },
  { key: 'business_phone', from: 'phone', label: 'טלפון', type: 'tel', ltr: true },
  { key: 'business_email', from: 'email', label: 'אימייל העסק', type: 'email', ltr: true },
  { key: 'business_address', from: 'address', label: 'כתובת העסק' },
];

/** פרטי העסק, אנשי קשר לפרטיות ולנגישות, ורישום תוכנה ברשות המסים */
function BusinessCard({ s, save }: { s: SettingsView; save: (b: Record<string, unknown>) => Promise<SettingsView> }) {
  const toast = useToast();
  const init = () => ({
    ...Object.fromEntries(BUSINESS_FIELDS.map((f) => [f.key, String(s.business[f.from] ?? '')])),
    privacy_contact: s.business.privacy_contact,
    accessibility_contact: s.business.accessibility_contact,
    tax_software_registered: s.business.tax_registered,
  });
  const [form, setForm] = useState<Record<string, string | boolean>>(init);
  const [busy, setBusy] = useState(false);
  const set = (k: string, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await save(form);
      toast('פרטי העסק נשמרו');
    } catch (err) {
      toast(errMsg(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="card space-y-4 p-5 lg:col-span-2" aria-labelledby="biz-h">
      <h2 id="biz-h" className="section-title">פרטי העסק, פרטיות ונגישות</h2>
      <p className="text-sm text-slate-600">הפרטים מופיעים במסמכים ללקוח, במדיניות הפרטיות ובהצהרת הנגישות.</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {BUSINESS_FIELDS.map((f) => (
          <Field key={f.key} label={f.label}>
            <input className="input" type={f.type || 'text'} dir={f.ltr ? 'ltr' : undefined} value={String(form[f.key] ?? '')} onChange={(e) => set(f.key, e.target.value)} />
          </Field>
        ))}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="איש קשר לענייני פרטיות" hint="שם, טלפון ומייל לפניות בנושא עיון, תיקון ומחיקת מידע">
          <textarea className="input min-h-[80px]" value={String(form.privacy_contact)} onChange={(e) => set('privacy_contact', e.target.value)} />
        </Field>
        <Field label="רכז/ת נגישות" hint="שם, טלפון ומייל לפניות בנושא נגישות">
          <textarea className="input min-h-[80px]" value={String(form.accessibility_contact)} onChange={(e) => set('accessibility_contact', e.target.value)} />
        </Field>
      </div>
      <label className="flex items-start gap-3 rounded-xl border border-gold-200 bg-gold-50 p-3 text-sm">
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand-700" checked={!!form.tax_software_registered} onChange={(e) => set('tax_software_registered', e.target.checked)} />
        <span>
          <b>התוכנה רשומה ברשות המסים להפקת קבלות</b>
          <span className="mt-0.5 block text-slate-700">
            כל עוד לא מסומן, מסמכי התשלום מסומנים "אישור תשלום פנימי. אינו מהווה קבלה או חשבונית מס", וקבלה רשמית יש להפיק בתוכנה מאושרת. סמנו רק אחרי אישור רואה החשבון.
          </span>
        </span>
      </label>
      <button className="btn-primary" disabled={busy}>{busy ? 'שומר…' : 'שמירת פרטי העסק'}</button>
    </form>
  );
}

function RetentionCard() {
  const toast = useToast();
  const confirm = useConfirm();
  const policy = useApi<{ lead_months: number; audit_months: number; financial_years: number }>('/privacy/retention');
  const run = async () => {
    const ok = await confirm({ title: 'הפעלת ניקוי מידע ישן', message: 'לידים שלא טופלו מעבר לתקופת השמירה יעברו התממה (מחיקת פרטים מזהים). הפעולה אינה הפיכה. היא רצה גם אוטומטית פעם ביום.', confirmText: 'הפעלה', danger: true });
    if (!ok) return;
    try {
      const r = await api.post<Record<string, number>>('/privacy/retention/run');
      toast(`הניקוי הסתיים: ${Object.entries(r).map(([k, v]) => `${k}: ${v}`).join(', ')}`);
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  };
  return (
    <section className="card space-y-3 p-5 lg:col-span-2" aria-labelledby="ret-h">
      <h2 id="ret-h" className="section-title">מדיניות שמירת מידע</h2>
      {policy.data && (
        <ul className="grid gap-2 text-sm text-slate-700 sm:grid-cols-3">
          <li className="rounded-xl bg-slate-50 p-3">לידים שלא הפכו ללקוח: <b>{policy.data.lead_months} חודשים</b></li>
          <li className="rounded-xl bg-slate-50 p-3">יומן פעילות: <b>{policy.data.audit_months} חודשים</b></li>
          <li className="rounded-xl bg-slate-50 p-3">מסמכים כספיים: <b>{policy.data.financial_years} שנים</b> (חובה לפי דין)</li>
        </ul>
      )}
      <button className="btn-secondary" onClick={run}>הפעלת ניקוי עכשיו</button>
    </section>
  );
}

type TestResult = { ok: boolean; message: string } | null;

function ResultLine({ result }: { result: TestResult }) {
  if (!result) return null;
  return (
    <p className={`rounded-lg px-3 py-2 text-sm ${result.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700'}`}>
      {result.ok ? '✓ ' : ''}{result.message}
    </p>
  );
}

export function SettingsPage() {
  const toast = useToast();
  const settings = useApi<SettingsView>('/admin/settings');

  const [tr, setTr] = useState({ transcription_provider: 'google', transcription_model: '', transcription_api_key: '' });
  const [trBusy, setTrBusy] = useState(false);
  const [trResult, setTrResult] = useState<TestResult>(null);

  useEffect(() => {
    const s = settings.data;
    if (!s) return;
    setTr((t) => ({ ...t, transcription_provider: s.transcription.provider, transcription_model: s.transcription.model }));
  }, [settings.data]);

  if (settings.loading && !settings.data) return <Spinner />;
  if (settings.error) return <ErrorBox message={settings.error} onRetry={settings.reload} />;
  const s = settings.data!;

  const save = async (body: Record<string, unknown>) => {
    const r = await api.put<SettingsView>('/admin/settings', body);
    settings.setData(r);
    return r;
  };

  const saveTranscription = async (e: FormEvent) => {
    e.preventDefault();
    setTrBusy(true);
    setTrResult(null);
    try {
      const r = await save(tr);
      setTr((t) => ({ ...t, transcription_api_key: '' }));
      refreshTranscriptionStatus();
      if (r.transcription.key_set) setTrResult(await api.post('/admin/settings/test-transcription', {}));
      else toast('ההגדרות נשמרו');
    } catch (err) {
      setTrResult({ ok: false, message: errMsg(err) });
    } finally {
      setTrBusy(false);
    }
  };

  const clearKey = async (body: Record<string, unknown>, done: string) => {
    try {
      await save(body);
      refreshTranscriptionStatus();
      setTrResult(null);
      toast(done);
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  };

  const isGoogle = tr.transcription_provider === 'google';

  return (
    <>
      <PageHeader title="הגדרות" subtitle="פרטי העסק והכתבה קולית. השינויים נכנסים לתוקף מיד." />
      <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
        <BusinessCard s={s} save={save} />
        {/* ---------- תמלול ---------- */}
        <form onSubmit={saveTranscription} className="card space-y-3 p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">הכתבה קולית (תמלול)</h2>
            {s.transcription.key_set ? <Badge tone="green">פעיל</Badge> : <Badge tone="amber">לא הוגדר</Badge>}
          </div>
          <p className="text-sm text-slate-600">
            כשהתמלול פעיל, ליד כל שדה הערות או תיאור מופיע כפתור <b>🎤 הכתבה</b>. מדברים, לוחצים "עצירה", והטקסט נכתב בשדה.
          </p>
          <Field label="שירות תמלול">
            <select className="input" value={tr.transcription_provider} onChange={(e) => setTr({ ...tr, transcription_provider: e.target.value, transcription_model: '' })}>
              {s.transcription.providers.map((p) => (
                <option key={p.value} value={p.value}>{p.label}{p.value === 'google' ? ' (מומלץ, פתוח ב-NetFree)' : ' (חסום כרגע ב-NetFree)'}</option>
              ))}
            </select>
          </Field>
          {!isGoogle && (
            <Field label="מודל" hint="ריק = whisper-1">
              <input className="input" dir="ltr" value={tr.transcription_model} onChange={(e) => setTr({ ...tr, transcription_model: e.target.value })} placeholder="whisper-1" />
            </Field>
          )}
          <Field label="מפתח API" hint={s.transcription.key_set ? 'מפתח כבר שמור. השאירו ריק כדי לא לשנות אותו.' : undefined}>
            <input
              className="input"
              type="password"
              dir="ltr"
              autoComplete="off"
              placeholder={s.transcription.key_set ? '••••••••••••••••' : isGoogle ? 'AIza…' : 'sk-…'}
              value={tr.transcription_api_key}
              onChange={(e) => setTr({ ...tr, transcription_api_key: e.target.value })}
            />
          </Field>
          {isGoogle && (
            <details className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
              <summary className="cursor-pointer font-medium text-slate-700">איך מקבלים מפתח מ-Google?</summary>
              <ol className="mt-2 list-decimal space-y-1 pr-5">
                <li>נכנסים ל-<b>console.cloud.google.com</b> ויוצרים פרויקט.</li>
                <li>מפעילים <b>Billing</b> (חיוב). יש מכסה חינמית חודשית, ומעבר לה משלמים לפי דקה.</li>
                <li>ב-"APIs &amp; Services" ← "Library" מחפשים <b>Cloud Speech-to-Text API</b> ולוחצים Enable.</li>
                <li>ב-"Credentials" לוחצים "Create credentials" ← <b>API key</b>. מומלץ להגביל אותו ל-Speech-to-Text בלבד.</li>
                <li>מעתיקים את המפתח ומדביקים כאן.</li>
              </ol>
            </details>
          )}
          <ResultLine result={trResult} />
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" disabled={trBusy}>{trBusy ? 'בודק…' : 'שמירה ובדיקה'}</button>
            {s.transcription.key_set && (
              <button type="button" className="btn-ghost" disabled={trBusy} onClick={() => clearKey({ clear_transcription_key: true }, 'מפתח התמלול נמחק')}>
                מחיקת המפתח
              </button>
            )}
          </div>
        </form>
        <RetentionCard />
      </div>
    </>
  );
}
