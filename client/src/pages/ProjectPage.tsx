import { Link, useParams, useSearchParams } from 'react-router-dom';
import { money, telHref } from '../lib/format';
import { PROJECT_STATUS } from '../lib/labels';
import type { Project } from '../lib/types';
import { useApi } from '../lib/useApi';
import { StageDiagram } from '../components/StageDiagram';
import { ErrorBox, PageHeader, Spinner, StatusBadge, Tabs } from '../components/ui';
import { OverviewTab } from './project/OverviewTab';
import { QuotesTab } from './project/QuotesTab';
import { ContractsTab } from './project/ContractsTab';
import { WorkOrdersTab } from './project/WorkOrdersTab';
import { ReportsTab } from './project/ReportsTab';
import { PaymentsTab } from './project/PaymentsTab';
import { DocumentsTab } from './project/DocumentsTab';

const TABS = [
  { key: 'overview', label: 'פרטים וצוות' },
  { key: 'quotes', label: 'הצעות מחיר' },
  { key: 'contracts', label: 'חוזים' },
  { key: 'work', label: 'פקודות עבודה' },
  { key: 'reports', label: 'דיווחי התקדמות' },
  { key: 'payments', label: 'תשלומים' },
  { key: 'documents', label: 'מסמכים' },
] as const;
type TabKey = (typeof TABS)[number]['key'];

export function ProjectPage() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') || 'overview';
  const { data: project, error, loading, reload } = useApi<Project>(`/projects/${id}`);

  if (loading && !project) return <Spinner />;
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!project) return null;

  const balance = project.contract_amount !== null ? project.contract_amount - project.paid_amount : null;

  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3">{project.name} <StatusBadge map={PROJECT_STATUS} value={project.status} /></span>}
        subtitle={
          <span className="flex flex-wrap gap-x-4 gap-y-1">
            <Link to="/projects" className="hover:underline">← פרויקטים</Link>
            {project.customer_name && (
              <span>
                לקוח: {project.customer_id ? <Link className="text-brand-700 hover:underline" to={`/customers/${project.customer_id}`}>{project.customer_name}</Link> : project.customer_name}
                {project.customer_phone && <> · <a href={telHref(project.customer_phone)} dir="ltr">{project.customer_phone}</a></>}
              </span>
            )}
            {project.address && <span>{project.address}</span>}
          </span>
        }
      />

      <div className="card mb-4 p-4">
        <StageDiagram project={project} />
        <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-3 text-sm sm:grid-cols-4">
          <div><p className="text-slate-500">סכום חוזה</p><p className="font-semibold">{money(project.contract_amount)}</p></div>
          <div><p className="text-slate-500">שולם</p><p className="font-semibold text-emerald-700">{money(project.paid_amount)}</p></div>
          <div><p className="text-slate-500">יתרה</p><p className={`font-semibold ${balance && balance > 0 ? 'text-amber-700' : ''}`}>{money(balance)}</p></div>
          <div><p className="text-slate-500">פקודות עבודה פתוחות</p><p className="font-semibold">{project.open_work_orders ?? 0}</p></div>
        </div>
      </div>

      <div className="mb-5">
        <Tabs label="חלקי הפרויקט" tabs={TABS.map((t) => ({ id: t.key, label: t.label }))} value={tab as TabKey} onChange={(k) => setParams({ tab: k }, { replace: true })} />
      </div>

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
      {tab === 'overview' && <OverviewTab key={project.updated_at} project={project} onChange={reload} />}
      {tab === 'quotes' && <QuotesTab project={project} onChange={reload} />}
      {tab === 'contracts' && <ContractsTab project={project} onChange={reload} />}
      {tab === 'work' && <WorkOrdersTab project={project} onChange={reload} />}
      {tab === 'reports' && <ReportsTab project={project} onChange={reload} />}
      {tab === 'payments' && <PaymentsTab project={project} onChange={reload} />}
      {tab === 'documents' && <DocumentsTab project={project} />}
      </div>
    </>
  );
}
