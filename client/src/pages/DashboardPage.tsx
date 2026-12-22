import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { date, dateTime, money, telHref } from '../lib/format';
import { LEAD_STATUS, WORK_ORDER_STATUS } from '../lib/labels';
import type { Dashboard } from '../lib/types';
import { useApi } from '../lib/useApi';
import { Badge, Empty, ErrorBox, PageHeader, Spinner, StatCard, StatusBadge } from '../components/ui';
import { Icon } from '../components/icons';

const REASON_TONE = { overdue: 'red', delay: 'amber', stage_overdue: 'amber', missing_report: 'purple' } as const;

function greeting() {
  const h = new Date().getHours();
  if (h < 12) return 'בוקר טוב';
  if (h < 17) return 'צהריים טובים';
  return 'ערב טוב';
}

function Section({ title, action, children, count }: { title: string; action?: React.ReactNode; children: React.ReactNode; count?: number }) {
  return (
    <section className="card overflow-hidden" aria-labelledby={`h-${title}`}>
      <div className="card-header">
        <h2 id={`h-${title}`} className="section-title">
          {title}
          {count !== undefined && <Badge tone={count ? 'red' : 'green'}>{count}</Badge>}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function DashboardPage() {
  const { user, hasRole } = useAuth();
  const { data, error, loading, reload } = useApi<Dashboard>('/dashboard');
  const isOffice = hasRole('admin', 'office');
  const today = new Date().toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <>
      <PageHeader title={`${greeting()}, ${user?.full_name.split(' ')[0] ?? ''}`} subtitle={`${today} · מה דורש טיפול היום`} />
      {loading && !data && <Spinner />}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {data && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Link to="/projects" className="rounded-2xl"><StatCard label="פרויקטים פעילים" value={data.stats.active_projects} icon="projects" /></Link>
            <Link to="/projects" className="rounded-2xl"><StatCard label="בתכנון" value={data.stats.planning_projects} icon="clock" tone="gold" /></Link>
            {isOffice && <Link to="/leads" className="rounded-2xl"><StatCard label="לידים פתוחים" value={data.stats.open_leads ?? 0} icon="leads" tone="green" /></Link>}
            {isOffice && (
              <StatCard label="יתרות פתוחות" value={money(data.stats.outstanding)} icon="money" tone={data.stats.outstanding > 0 ? 'red' : 'green'} hint={data.stats.outstanding > 0 ? 'יתרה לגבייה מלקוחות' : 'אין יתרות'} />
            )}
          </div>

          <Section title="פרויקטים שדורשים טיפול" count={data.attention.length}>
            {data.attention.length === 0 ? (
              <Empty title="הכול בסדר. אין פרויקטים שדורשים טיפול כרגע" icon="check" />
            ) : (
              <ul className="divide-y divide-slate-100">
                {data.attention.map((p) => (
                  <li key={p.id}>
                    <Link to={`/projects/${p.id}`} className="flex flex-wrap items-center gap-4 px-5 py-3.5 hover:bg-slate-50">
                      <span className="grid h-9 w-9 place-items-center rounded-xl bg-red-50 text-red-700"><Icon name="alert" className="h-4 w-4" /></span>
                      <div className="min-w-[180px] flex-1">
                        <p className="font-medium text-slate-900">{p.name}</p>
                        <p className="text-xs text-slate-600">{p.customer_name || '—'}</p>
                      </div>
                      <div className="w-28" aria-label={`התקדמות ${p.progress}%`}>
                        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-600" style={{ width: `${p.progress}%` }} /></div>
                        <p className="mt-1 text-xs text-slate-600">{p.progress}%</p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {p.reasons.map((r) => <Badge key={r.type} tone={REASON_TONE[r.type]}>{r.text}</Badge>)}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <div className="grid gap-6 lg:grid-cols-2">
            {isOffice && (
              <Section title="מעקבים להיום" action={<Link to="/leads" className="link text-sm">לכל הלידים</Link>}>
                {!data.followups?.length ? (
                  <Empty title="אין מעקבים שהגיע מועדם" icon="leads" />
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {data.followups.map((l) => (
                      <li key={l.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="font-medium">{l.name}</p>
                          <p className="text-xs text-slate-600">{l.work_type || '—'} · מועד: {dateTime(l.next_followup_at)}</p>
                        </div>
                        <StatusBadge map={LEAD_STATUS} value={l.status} />
                        {l.phone && <a href={telHref(l.phone)} className="btn-secondary btn-sm" dir="ltr"><Icon name="leads" className="h-3.5 w-3.5" />{l.phone}</a>}
                      </li>
                    ))}
                  </ul>
                )}
              </Section>
            )}
            <Section title="פקודות העבודה שלי">
              {!data.my_work_orders.length ? (
                <Empty title="אין פקודות עבודה פתוחות" icon="check" />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {data.my_work_orders.map((w) => (
                    <li key={w.id}>
                      <Link to={`/projects/${w.project_id}?tab=work`} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50">
                        <div className="min-w-0 flex-1">
                          <p className="font-medium">{w.title}</p>
                          <p className="text-xs text-slate-600">{w.project_name} · {date(w.scheduled_date)}</p>
                        </div>
                        <StatusBadge map={WORK_ORDER_STATUS} value={w.status} />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>
        </div>
      )}
    </>
  );
}
