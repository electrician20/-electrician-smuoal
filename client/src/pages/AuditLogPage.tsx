import { useState } from 'react';
import { dateTime } from '../lib/format';
import { useApi } from '../lib/useApi';
import { Badge, Empty, ErrorBox, Field, PageHeader, Spinner } from '../components/ui';

interface AuditRow {
  id: number;
  user_id: number | null;
  user_label: string | null;
  action: string;
  entity: string | null;
  entity_id: number | null;
  ip: string | null;
  meta: Record<string, unknown> | null;
  created_at: string;
}

const ACTION_LABELS: Record<string, string> = {
  'auth.login': 'כניסה',
  'auth.login_failed': 'כניסה נכשלה',
  'auth.locked': 'חשבון ננעל',
  'auth.logout': 'יציאה',
  'auth.logout_all': 'יציאה מכל המכשירים',
  'auth.password_changed': 'החלפת סיסמה',
  'auth.mfa_enabled': 'הפעלת אימות דו-שלבי',
  'auth.mfa_disabled': 'ביטול אימות דו-שלבי',
  'auth.mfa_failed': 'קוד אימות שגוי',
  'privacy.export': 'ייצוא מידע לקוח',
  'data.export': 'ייצוא לאקסל',
  'privacy.anonymize': 'התממת מידע',
  'privacy.retention_run': 'ניקוי מידע ישן',
  'settings.updated': 'עדכון הגדרות',
  'email.sent': 'מייל נשלח',
  'email.failed': 'שליחת מייל נכשלה',
  'api.write': 'שינוי נתונים',
  'api.read': 'צפייה בנתונים',
};

const FILTERS = [
  { value: '', label: 'הכול' },
  { value: 'auth.', label: 'כניסות ואבטחה' },
  { value: 'privacy.', label: 'פרטיות' },
  { value: 'user.', label: 'משתמשים' },
  { value: 'settings.', label: 'הגדרות' },
  { value: 'email.', label: 'מיילים' },
  { value: 'data.export', label: 'ייצוא לאקסל' },
  { value: 'api.write', label: 'שינויי נתונים' },
];

function tone(action: string) {
  if (/failed|locked/.test(action)) return 'red' as const;
  if (action.startsWith('privacy.')) return 'purple' as const;
  if (action.startsWith('auth.')) return 'blue' as const;
  if (action === 'api.read') return 'gray' as const;
  return 'amber' as const;
}

function describe(r: AuditRow) {
  const m = r.meta || {};
  const parts: string[] = [];
  if (m.method && m.route) parts.push(`${m.method} ${m.route}`);
  if (m.status) parts.push(`(${m.status})`);
  if (r.entity) parts.push(`${r.entity}${r.entity_id ? ` #${r.entity_id}` : ''}`);
  if (m.email) parts.push(String(m.email));
  return parts.join(' ');
}

export function AuditLogPage() {
  const [action, setAction] = useState('');
  const [reads, setReads] = useState(false);
  const qs = new URLSearchParams({ limit: '300' });
  if (action) qs.set('action', action);
  if (reads) qs.set('include_reads', '1');
  const { data, error, loading, reload } = useApi<AuditRow[]>(`/admin/audit?${qs}`);

  return (
    <>
      <PageHeader title="יומן פעילות" subtitle="כל פעולה במערכת נרשמת כאן. היומן לקריאה בלבד ונשמר 24 חודשים." />
      <div className="card mb-4 flex flex-wrap items-end gap-4 p-4">
        <Field label="סוג פעולה" className="w-56">
          <select className="input" value={action} onChange={(e) => setAction(e.target.value)}>
            {FILTERS.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
          </select>
        </Field>
        <label className="flex items-center gap-2 pb-2.5 text-sm text-slate-700">
          <input type="checkbox" className="h-4 w-4 accent-brand-700" checked={reads} onChange={(e) => setReads(e.target.checked)} />
          הצגת גם צפיות בנתונים
        </label>
      </div>
      {error && <ErrorBox message={error} onRetry={reload} />}
      {loading && !data && <Spinner />}
      {data && (
        <div className="card overflow-x-auto">
          {data.length === 0 ? (
            <Empty title="אין רשומות" icon="log" />
          ) : (
            <table className="table">
              <caption className="sr-only">יומן פעילות, {data.length} רשומות אחרונות</caption>
              <thead>
                <tr>
                  <th scope="col">זמן</th>
                  <th scope="col">משתמש</th>
                  <th scope="col">פעולה</th>
                  <th scope="col">פרטים</th>
                  <th scope="col">כתובת IP</th>
                </tr>
              </thead>
              <tbody>
                {data.map((r) => (
                  <tr key={r.id}>
                    <td className="whitespace-nowrap tabular-nums">{dateTime(r.created_at)}</td>
                    <td>{r.user_label || '—'}</td>
                    <td><Badge tone={tone(r.action)}>{ACTION_LABELS[r.action] || r.action}</Badge></td>
                    <td className="max-w-md truncate text-xs text-slate-600" dir="ltr" title={describe(r)}>{describe(r) || '—'}</td>
                    <td className="text-xs text-slate-600" dir="ltr">{r.ip || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </>
  );
}
