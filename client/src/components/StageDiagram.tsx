import type { Project } from '../lib/types';

/** ציר שלבים אופקי: ליד → הצעת מחיר → חוזה → ביצוע → הושלם */
export function StageDiagram({ project }: { project: Project }) {
  const completed = project.status === 'completed';
  const executing = project.status === 'active' || project.status === 'on_hold' || completed;
  const stages = [
    { label: 'פנייה / תכנון', done: true },
    { label: 'הצעת מחיר', done: !!project.has_sent_quote, sub: project.has_approved_quote ? 'אושרה' : project.has_sent_quote ? 'נשלחה' : undefined },
    { label: 'חוזה חתום', done: !!project.has_signed_contract },
    { label: 'ביצוע', done: completed, active: executing && !completed, sub: executing ? `${project.progress}%` : undefined },
    { label: 'הושלם', done: completed },
  ];
  const currentIdx = stages.findIndex((s) => !s.done);

  return (
    <ol className="flex w-full items-start overflow-x-auto pb-1">
      {stages.map((s, i) => {
        const isCurrent = i === currentIdx;
        const circle = s.done
          ? 'bg-emerald-500 text-white border-emerald-500'
          : isCurrent
            ? 'bg-white text-brand-600 border-brand-600 ring-4 ring-brand-100'
            : 'bg-white text-slate-500 border-slate-300';
        return (
          <li key={s.label} className="flex min-w-[96px] flex-1 flex-col items-center text-center">
            <div className="flex w-full items-center">
              <div className={`h-0.5 flex-1 ${i === 0 ? 'invisible' : stages[i - 1].done ? 'bg-emerald-400' : 'bg-slate-200'}`} />
              <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold ${circle}`}>
                {s.done ? '✓' : i + 1}
              </div>
              <div className={`h-0.5 flex-1 ${i === stages.length - 1 ? 'invisible' : s.done ? 'bg-emerald-400' : 'bg-slate-200'}`} />
            </div>
            <span className={`mt-1.5 text-xs font-medium ${isCurrent ? 'text-brand-700' : 'text-slate-600'}`}>{s.label}</span>
            {s.sub && <span className="text-[11px] text-slate-500">{s.sub}</span>}
          </li>
        );
      })}
    </ol>
  );
}
