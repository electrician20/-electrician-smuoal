import { useRef, useState, type FormEvent } from 'react';
import { api, openProtectedFile } from '../../lib/api';
import { dateTime, fileSize } from '../../lib/format';
import { DOC_CATEGORY } from '../../lib/labels';
import type { DocumentItem, Project } from '../../lib/types';
import { errMsg, useApi } from '../../lib/useApi';
import { Badge, Empty, ErrorBox, Field, Modal, Spinner, useConfirm, useToast } from '../../components/ui';

const ACCEPT = '.pdf,.jpg,.jpeg,.png,.gif,.webp,.doc,.docx,.xls,.xlsx';

export function DocumentsTab({ project }: { project: Project }) {
  const base = `/projects/${project.id}/documents`;
  const { data, error, loading, reload } = useApi<DocumentItem[]>(base);
  const [uploading, setUploading] = useState<{ replace?: DocumentItem } | null>(null);
  const [versionsOf, setVersionsOf] = useState<DocumentItem | null>(null);
  const [category, setCategory] = useState('');
  const toast = useToast();
  const confirm = useConfirm();

  const open = (d: DocumentItem) => openProtectedFile(`${base}/${d.id}/download`).catch((e) => toast(errMsg(e), 'error'));

  const voidDoc = async (d: DocumentItem) => {
    const ok = await confirm({
      title: 'הסרת מסמך',
      message: `המסמך "${d.title}" (כל הגרסאות) יוסר מהרשימה. הקבצים נשמרים בשרת לתיעוד.`,
      confirmText: 'הסרה',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.post(`${base}/${d.id}/void`);
      reload();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };

  const list = (data || []).filter((d) => !category || d.category === category);

  return (
    <section className="card">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-3">
        <h2 className="font-semibold">מסמכים ותוכניות</h2>
        <select className="input ms-auto w-auto py-1 text-xs" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">כל הקטגוריות</option>
          {Object.entries(DOC_CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className="btn-primary btn-sm" onClick={() => setUploading({})}>+ העלאת מסמך</button>
      </div>
      {error && <div className="p-4"><ErrorBox message={error} onRetry={reload} /></div>}
      {loading && !data ? <Spinner /> : !list.length ? <Empty title="אין מסמכים" /> : (
        <ul className="divide-y divide-slate-100">
          {list.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-[10px] font-bold uppercase text-slate-500">
                {(d.mime_type || '').split('/')[1]?.slice(0, 4) || 'file'}
              </span>
              <div className="min-w-[200px] flex-1">
                <button className="font-medium text-brand-700 hover:underline" onClick={() => open(d)}>{d.title}</button>
                <p className="text-xs text-slate-500">
                  {DOC_CATEGORY[d.category] || d.category} · גרסה {d.version_number}
                  {Number(d.versions_count) > 1 && ` מתוך ${d.versions_count}`} · {fileSize(d.size_bytes)} · {d.uploaded_by_name} · {dateTime(d.created_at)}
                </p>
              </div>
              <div className="flex flex-wrap gap-1">
                <button className="btn-secondary btn-sm" onClick={() => setUploading({ replace: d })}>גרסה חדשה</button>
                {Number(d.versions_count) > 1 && <button className="btn-ghost btn-sm" onClick={() => setVersionsOf(d)}>היסטוריה</button>}
                <button className="btn-ghost btn-sm text-red-600" onClick={() => voidDoc(d)}>הסרה</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {uploading && <UploadDialog base={base} replace={uploading.replace} onClose={() => setUploading(null)} onDone={() => { setUploading(null); reload(); }} />}
      {versionsOf && <VersionsDialog base={base} doc={versionsOf} onClose={() => setVersionsOf(null)} onRestored={() => { setVersionsOf(null); reload(); }} />}
    </section>
  );
}

function UploadDialog({ base, replace, onClose, onDone }: { base: string; replace?: DocumentItem; onClose: () => void; onDone: () => void }) {
  const [title, setTitle] = useState(replace?.title || '');
  const [category, setCategory] = useState(replace?.category || 'plan');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const toast = useToast();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) return setError('יש לבחור קובץ');
    setSaving(true);
    setError(null);
    const fd = new FormData();
    fd.append('file', file);
    fd.append('title', title);
    fd.append('category', category);
    if (replace) fd.append('replace_doc_id', String(replace.id));
    try {
      await api.post(base, fd);
      toast(replace ? 'נשמרה גרסה חדשה' : 'המסמך הועלה');
      onDone();
    } catch (err) {
      setError(errMsg(err));
      setSaving(false);
    }
  };

  return (
    <Modal open onClose={onClose} title={replace ? `גרסה חדשה: ${replace.title}` : 'העלאת מסמך'}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="קובץ *" hint="PDF, תמונות, Word או Excel — עד 25MB. סוג הקובץ נבדק לפי תוכנו.">
          <input ref={fileRef} type="file" className="input" accept={ACCEPT} required />
        </Field>
        <Field label="כותרת"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="ברירת מחדל: שם הקובץ" /></Field>
        {!replace && (
          <Field label="קטגוריה">
            <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>
              {Object.entries(DOC_CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
        )}
        {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
        <div className="flex gap-2">
          <button className="btn-primary" disabled={saving}>{saving ? 'מעלה…' : 'העלאה'}</button>
          <button type="button" className="btn-secondary" onClick={onClose}>ביטול</button>
        </div>
      </form>
    </Modal>
  );
}

function VersionsDialog({ base, doc, onClose, onRestored }: { base: string; doc: DocumentItem; onClose: () => void; onRestored: () => void }) {
  const { data, loading } = useApi<DocumentItem[]>(`${base}/${doc.id}/versions`);
  const toast = useToast();
  const restore = async (v: DocumentItem) => {
    try {
      await api.post(`${base}/${v.id}/restore`);
      toast(`גרסה ${v.version_number} שוחזרה כגרסה הנוכחית`);
      onRestored();
    } catch (e) {
      toast(errMsg(e), 'error');
    }
  };
  return (
    <Modal open onClose={onClose} title={`היסטוריית גרסאות: ${doc.title}`}>
      {loading ? <Spinner /> : (
        <ul className="divide-y divide-slate-100">
          {data?.map((v) => (
            <li key={v.id} className="flex items-center gap-2 py-2 text-sm">
              <span className="font-semibold">גרסה {v.version_number}</span>
              {v.is_current && <Badge tone="green">נוכחית</Badge>}
              <span className="flex-1 text-xs text-slate-500">{dateTime(v.created_at)} · {v.uploaded_by_name} · {fileSize(v.size_bytes)}</span>
              <button className="btn-ghost btn-sm" onClick={() => openProtectedFile(`${base}/${v.id}/download`).catch((e) => toast(errMsg(e), 'error'))}>פתיחה</button>
              {!v.is_current && <button className="btn-secondary btn-sm" onClick={() => restore(v)}>שחזור</button>}
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
