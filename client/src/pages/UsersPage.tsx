import { useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { dateTime } from '../lib/format';
import { ROLE_LABEL } from '../lib/labels';
import type { User } from '../lib/types';
import { errMsg, useApi } from '../lib/useApi';
import { Badge, ErrorBox, Field, Modal, PageHeader, Spinner, useToast } from '../components/ui';

export function UsersPage() {
  const { data, error, loading, reload } = useApi<User[]>('/users');
  const [editing, setEditing] = useState<Partial<User> | null>(null);
  const { user: me } = useAuth();
  const toast = useToast();

  const unlock = async (u: User) => {
    try {
      await api.post(`/users/${u.id}/unlock`);
      toast(`הנעילה של ${u.full_name} שוחררה`);
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  };

  return (
    <>
      <PageHeader title="משתמשים" subtitle="מנהל רואה את כל הפרויקטים; שאר המשתמשים רואים רק פרויקטים שהם משויכים אליהם" actions={<button className="btn-primary" onClick={() => setEditing({})}>+ משתמש חדש</button>} />
      {error && <ErrorBox message={error} onRetry={reload} />}
      <div className="card overflow-x-auto">
        {loading && !data ? <Spinner /> : (
          <table className="table">
            <thead><tr><th scope="col">שם</th><th scope="col">אימייל</th><th scope="col">טלפון</th><th scope="col">תפקיד</th><th scope="col">סטטוס</th><th scope="col">כניסה אחרונה</th><th scope="col"><span className="sr-only">פעולות</span></th></tr></thead>
            <tbody>
              {data?.map((u) => (
                <tr key={u.id} className={u.is_active ? '' : 'text-slate-500'}>
                  <td className="font-medium">{u.full_name}{u.id === me?.id && <span className="text-xs text-slate-500"> (את/ה)</span>}</td>
                  <td dir="ltr" className="text-right">{u.email}</td>
                  <td dir="ltr" className="text-right">{u.phone || '—'}</td>
                  <td>{u.role_label}</td>
                  <td>
                    <span className="flex flex-wrap gap-1">
                      {u.is_active ? <Badge tone="green">פעיל</Badge> : <Badge>מושבת</Badge>}
                      {u.must_change_password && <Badge tone="amber">סיסמה ראשונית</Badge>}
                      {u.totp_enabled ? <Badge tone="blue">אימות דו-שלבי</Badge> : <Badge tone={u.role === 'admin' ? 'red' : 'gray'}>ללא אימות דו-שלבי</Badge>}
                    </span>
                  </td>
                  <td>{u.last_login_at ? dateTime(u.last_login_at) : '—'}</td>
                  <td className="whitespace-nowrap">
                    <button className="btn-ghost btn-sm" onClick={() => setEditing(u)}>עריכה</button>
                    {u.id !== me?.id && u.is_active && <button className="btn-ghost btn-sm" onClick={() => unlock(u)}>שחרור נעילה</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {editing && <UserForm user={editing} isSelf={editing.id === me?.id} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </>
  );
}

function UserForm({ user, isSelf, onClose, onSaved }: { user: Partial<User>; isSelf: boolean; onClose: () => void; onSaved: () => void }) {
  const isNew = !user.id;
  const [form, setForm] = useState({
    full_name: user.full_name || '',
    email: user.email || '',
    phone: user.phone || '',
    role: user.role || 'worker',
    password: '',
    is_active: user.is_active ?? true,
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const set = (k: 'full_name' | 'email' | 'phone' | 'role' | 'password') => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (isNew) await api.post('/users', form);
      else {
        const { password, ...rest } = form;
        await api.put(`/users/${user.id}`, password ? { ...rest, password } : rest);
      }
      toast('המשתמש נשמר');
      onSaved();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={isNew ? 'משתמש חדש' : `עריכת ${user.full_name}`}>
      <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="שם מלא *" className="sm:col-span-2"><input className="input" value={form.full_name} onChange={set('full_name')} required /></Field>
        <Field label="אימייל (שם משתמש) *" hint={isNew ? undefined : 'שינוי האימייל משנה את כתובת הכניסה'}><input className="input" type="email" value={form.email} onChange={set('email')} required /></Field>
        <Field label="טלפון"><input className="input" type="tel" value={form.phone} onChange={set('phone')} /></Field>
        <Field label="תפקיד">
          <select className="input" value={form.role} onChange={set('role')} disabled={isSelf}>
            {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label={isNew ? 'סיסמה ראשונית *' : 'איפוס סיסמה'} hint={isNew ? 'לפחות 10 תווים. המשתמש יתבקש להחליף בכניסה הראשונה' : 'השאירו ריק כדי לא לשנות. איפוס מנתק את המשתמש מכל המכשירים'}>
          <input className="input" type="text" value={form.password} onChange={set('password')} required={isNew} minLength={10} autoComplete="new-password" dir="ltr" />
        </Field>
        {!isNew && !isSelf && (
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" checked={form.is_active} onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))} />
            משתמש פעיל
          </label>
        )}
        {error && <p className="text-sm text-red-700 sm:col-span-2" role="alert">{error}</p>}
        <div className="flex gap-2 sm:col-span-2">
          <button className="btn-primary" disabled={saving}>{saving ? 'שומר…' : 'שמירה'}</button>
          <button type="button" className="btn-secondary" onClick={onClose}>ביטול</button>
        </div>
      </form>
    </Modal>
  );
}
