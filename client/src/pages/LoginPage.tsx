import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { errMsg } from '../lib/useApi';
import { Icon } from '../components/icons';
import { LegalLinks } from '../components/Layout';

export function LoginPage() {
  const { user, login, verifyMfa } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [ticket, setTicket] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const next = params.get('next') || '/';
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/';

  if (user) return <Navigate to={safeNext} replace />;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const r = await login(email, password, remember);
      if (r.done) navigate(safeNext, { replace: true });
      else {
        setTicket(r.mfaTicket);
        setPassword('');
      }
    });
  };


  const submitCode = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      await verifyMfa(ticket!, code.replace(/\s/g, ''));
      navigate(safeNext, { replace: true });
    });
  };

  const errorLine = error && <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">{error}</p>;

  return (
    <div className="grid min-h-screen bg-canvas lg:grid-cols-[1.1fr_1fr]">
      {/* פאנל מותג: התמונה דקורטיבית בלבד (alt ריק) */}
      <div className="relative hidden overflow-hidden bg-brand-950 lg:block">
        <img src="/login-bg.webp" alt="" className="absolute inset-0 h-full w-full object-cover opacity-50" />
        <div className="absolute inset-0 bg-gradient-to-t from-brand-950 via-brand-950/70 to-brand-900/30" />
        <div className="relative flex h-full flex-col justify-end p-14 text-white">
          <span className="mb-6 grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-gold-300 to-gold-600 text-brand-950 shadow-luxe"><Icon name="bolt" className="h-7 w-7" /></span>
          <p className="text-3xl font-bold leading-snug">שמואל נייהוז<br /><span className="text-gold-300">חשמלאי מוסמך</span></p>
          <p className="mt-3 max-w-sm text-brand-100">ניהול לידים, לקוחות, פרויקטים ותשלומים במקום אחד, מאובטח.</p>
          <ul className="mt-8 space-y-2 text-sm text-brand-100">
            <li className="flex items-center gap-2"><Icon name="shield" className="h-4 w-4 text-gold-300" />חיבור מאובטח ואימות דו-שלבי</li>
            <li className="flex items-center gap-2"><Icon name="lock" className="h-4 w-4 text-gold-300" />הרשאות לפי תפקיד ויומן פעילות</li>
          </ul>
        </div>
      </div>

      <main className="flex flex-col items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm animate-fade-up">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-gold-300 to-gold-600 text-brand-950"><Icon name="bolt" /></span>
            <p className="font-semibold text-brand-900">שמואל נייהוז · חשמלאי מוסמך</p>
          </div>

          {!ticket ? (
            <form onSubmit={submit}>
              <h1 className="text-2xl font-bold">כניסה למערכת</h1>
              <p className="mb-7 mt-1 text-sm text-slate-600">הזינו את פרטי המשתמש שקיבלתם</p>
              <label className="mb-4 block">
                <span className="label">אימייל</span>
                <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus autoComplete="username" dir="ltr" />
              </label>
              <label className="mb-4 block">
                <span className="label">סיסמה</span>
                <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" dir="ltr" />
              </label>
              <label className="mb-6 flex items-center gap-2 text-sm text-slate-700">
                <input type="checkbox" className="h-4 w-4 accent-brand-700" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                השאר אותי מחובר שנה (רק במחשב אישי)
              </label>
              {errorLine}
              <button className="btn-primary w-full py-3" disabled={busy}>{busy ? 'מתחבר…' : 'כניסה'}</button>
            </form>
          ) : (
            <form onSubmit={submitCode}>
              <span className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-brand-50 text-brand-700"><Icon name="shield" className="h-6 w-6" /></span>
              <h1 className="text-2xl font-bold">אימות דו-שלבי</h1>
              <p className="mb-7 mt-1 text-sm text-slate-600">הזינו את הקוד בן 6 הספרות מתוכנת האימות (במחשב או בטלפון).</p>
              <label className="mb-6 block">
                <span className="label">קוד אימות</span>
                <input
                  className="input text-center text-2xl tracking-[0.4em] tabular-nums"
                  inputMode="numeric"
                  maxLength={7}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  required
                  autoFocus
                  autoComplete="one-time-code"
                  dir="ltr"
                />
              </label>
              {errorLine}
              <button className="btn-primary w-full py-3" disabled={busy}>{busy ? 'מאמת…' : 'אימות וכניסה'}</button>
              <button type="button" className="btn-ghost mt-2 w-full" onClick={() => { setTicket(null); setCode(''); setError(null); }}>חזרה</button>
            </form>
          )}
          <LegalLinks className="mt-10 justify-center text-slate-600" />
        </div>
      </main>
    </div>
  );
}
