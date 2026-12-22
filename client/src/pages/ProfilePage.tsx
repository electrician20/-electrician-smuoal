import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dateTime } from '../lib/format';
import type { User } from '../lib/types';
import { errMsg } from '../lib/useApi';
import { Badge, Field, PageHeader, useConfirm, useToast } from '../components/ui';
import { Icon } from '../components/icons';

const MIN_PASSWORD = 10;

function MfaCard() {
  const { user, setUser } = useAuth();
  const toast = useToast();
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [code, setCode] = useState('');
  const [disablePw, setDisablePw] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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

  const start = () => run(async () => setSetup(await api.post('/auth/mfa/setup')));
  const enable = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const r = await api.post<{ user: User }>('/auth/mfa/enable', { code: code.replace(/\s/g, '') });
      setUser(r.user);
      setSetup(null);
      setCode('');
      toast('אימות דו-שלבי הופעל');
    });
  };
  const disable = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const r = await api.post<{ user: User }>('/auth/mfa/disable', { password: disablePw, code: code.replace(/\s/g, '') });
      setUser(r.user);
      setDisablePw('');
      setCode('');
      toast('אימות דו-שלבי בוטל');
    });
  };

  return (
    <section className="card p-5" aria-labelledby="mfa-h">
      <div className="mb-3 flex items-center justify-between">
        <h2 id="mfa-h" className="section-title"><Icon name="shield" className="h-5 w-5 text-brand-600" />אימות דו-שלבי</h2>
        {user?.totp_enabled ? <Badge tone="green">פעיל</Badge> : <Badge tone={user?.mfa_required ? 'red' : 'amber'}>{user?.mfa_required ? 'חובה להפעיל' : 'לא פעיל'}</Badge>}
      </div>
      <p className="mb-4 text-sm text-slate-600">בכל כניסה, בנוסף לסיסמה, יידרש קוד בן 6 ספרות מאפליקציית אימות. אפשר להשתמש בתוכנה במחשב (למשל KeePassXC) או באפליקציה בטלפון חכם (Google Authenticator וכדומה).</p>

      {!user?.totp_enabled && !setup && (
        <>
          <button className="btn-primary" onClick={start} disabled={busy}>הפעלת אימות דו-שלבי</button>
          {error && <p className="mt-2 text-sm text-red-700" role="alert">{error}</p>}
        </>
      )}

      {setup && (
        <form onSubmit={enable} className="space-y-4">
          <ol className="list-decimal space-y-1 pr-5 text-sm text-slate-700">
            <li>פתחו את תוכנת האימות (במחשב או בטלפון) והוסיפו את המפתח שמופיע כאן, או סרקו את הקוד.</li>
            <li>הזינו את הקוד בן 6 הספרות שמופיע בתוכנה.</li>
          </ol>
          <div className="flex flex-wrap items-center gap-4">
            <img src={setup.qr} alt="קוד QR להגדרת אפליקציית האימות" className="h-44 w-44 rounded-xl border border-slate-200 bg-white p-2" />
            <div className="text-sm">
              <p className="text-slate-600">מפתח להזנה ידנית (סוג: מבוסס זמן):</p>
              <code className="mt-1 block select-all break-all rounded-lg bg-slate-100 px-2 py-1 font-mono text-xs" dir="ltr">{setup.secret}</code>
            </div>
          </div>
          <Field label="קוד מהאפליקציה" required>
            <input className="input max-w-[12rem] text-center tracking-[0.3em]" inputMode="numeric" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} required autoComplete="one-time-code" dir="ltr" />
          </Field>
          {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
          <div className="flex gap-2">
            <button className="btn-primary" disabled={busy}>אימות והפעלה</button>
            <button type="button" className="btn-ghost" onClick={() => setSetup(null)}>ביטול</button>
          </div>
        </form>
      )}

      {user?.totp_enabled && user.role !== 'admin' && (
        <details className="mt-2 rounded-xl bg-slate-50 p-3 text-sm">
          <summary className="cursor-pointer font-medium text-slate-700">ביטול אימות דו-שלבי</summary>
          <form onSubmit={disable} className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="סיסמה נוכחית" required><input className="input" type="password" value={disablePw} onChange={(e) => setDisablePw(e.target.value)} required autoComplete="current-password" /></Field>
            <Field label="קוד מהאפליקציה" required><input className="input" inputMode="numeric" maxLength={7} value={code} onChange={(e) => setCode(e.target.value)} required dir="ltr" /></Field>
            {error && <p className="text-sm text-red-700 sm:col-span-2" role="alert">{error}</p>}
            <button className="btn-danger sm:col-span-2 sm:w-fit" disabled={busy}>ביטול האימות</button>
          </form>
        </details>
      )}
      {user?.totp_enabled && user.role === 'admin' && <p className="text-sm text-slate-600">למנהלים האימות הדו-שלבי הוא חובה ולא ניתן לבטל אותו.</p>}
    </section>
  );
}

export function ProfilePage() {
  const { user, setUser, logout } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const [profile, setProfile] = useState({ full_name: user?.full_name || '', phone: user?.phone || '' });
  const [pw, setPw] = useState({ current_password: '', new_password: '', confirm: '' });
  const [pwError, setPwError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const r = await api.put<{ user: User }>('/auth/profile', profile);
      setUser(r.user);
      toast('הפרופיל עודכן');
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  };

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwError(null);
    if (pw.new_password.length < MIN_PASSWORD) return setPwError(`הסיסמה החדשה צריכה לכלול לפחות ${MIN_PASSWORD} תווים`);
    if (pw.new_password !== pw.confirm) return setPwError('הסיסמאות אינן תואמות');
    setBusy(true);
    try {
      const r = await api.post<{ user: User }>('/auth/change-password', { current_password: pw.current_password, new_password: pw.new_password });
      setPw({ current_password: '', new_password: '', confirm: '' });
      setUser(r.user);
      toast('הסיסמה הוחלפה. שאר המכשירים נותקו.');
    } catch (err) {
      setPwError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const logoutAll = async () => {
    const ok = await confirm({ title: 'יציאה מכל המכשירים', message: 'כל החיבורים הפעילים שלך, כולל במכשיר הזה, יבוטלו ותצטרכו להתחבר מחדש.', confirmText: 'יציאה מכולם', danger: true });
    if (!ok) return;
    await logout(true);
    navigate('/login');
  };

  return (
    <>
      <PageHeader title="הפרופיל שלי" subtitle={<span>{user?.email} · {user?.role_label}{user?.last_login_at && <> · כניסה אחרונה {dateTime(user.last_login_at)}</>}</span>} />
      <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
        <form onSubmit={changePassword} className={`card space-y-4 p-5 ${user?.must_change_password ? 'ring-2 ring-gold-400' : ''}`} aria-labelledby="pw-h">
          <h2 id="pw-h" className="section-title"><Icon name="lock" className="h-5 w-5 text-brand-600" />החלפת סיסמה</h2>
          {user?.must_change_password && <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">יש להחליף את הסיסמה הראשונית.</p>}
          <Field label="סיסמה נוכחית" required><input className="input" type="password" value={pw.current_password} onChange={(e) => setPw({ ...pw, current_password: e.target.value })} required autoComplete="current-password" /></Field>
          <Field label="סיסמה חדשה" required hint={`לפחות ${MIN_PASSWORD} תווים. מומלץ משפט קצר שקל לזכור.`}>
            <input className="input" type="password" minLength={MIN_PASSWORD} value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} required autoComplete="new-password" />
          </Field>
          <Field label="אימות סיסמה חדשה" required><input className="input" type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} required autoComplete="new-password" /></Field>
          {pwError && <p className="text-sm text-red-700" role="alert">{pwError}</p>}
          <button className="btn-primary" disabled={busy}>{busy ? 'מחליף…' : 'החלפת סיסמה'}</button>
        </form>

        {!user?.must_change_password && <MfaCard />}

        {!user?.must_change_password && !user?.mfa_required && (
          <>
            <form onSubmit={saveProfile} className="card space-y-4 p-5" aria-labelledby="pr-h">
              <h2 id="pr-h" className="section-title"><Icon name="users" className="h-5 w-5 text-brand-600" />פרטים אישיים</h2>
              <Field label="שם מלא" required><input className="input" value={profile.full_name} onChange={(e) => setProfile({ ...profile, full_name: e.target.value })} required autoComplete="name" /></Field>
              <Field label="טלפון"><input className="input" type="tel" value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} autoComplete="tel" dir="ltr" /></Field>
              <button className="btn-primary">שמירה</button>
            </form>
            <section className="card space-y-3 p-5" aria-labelledby="ses-h">
              <h2 id="ses-h" className="section-title"><Icon name="logout" className="h-5 w-5 text-brand-600" />חיבורים פעילים</h2>
              <p className="text-sm text-slate-600">אם שכחתם להתנתק ממחשב אחר, או שיש חשש שמישהו השתמש בחשבון, צאו מכל המכשירים והחליפו סיסמה.</p>
              <button className="btn-secondary" onClick={logoutAll}>יציאה מכל המכשירים</button>
            </section>
          </>
        )}
      </div>
    </>
  );
}
