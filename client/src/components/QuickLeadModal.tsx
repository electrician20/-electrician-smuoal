import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { errMsg } from '../lib/useApi';
import { LEAD_SOURCE, WORK_TYPES } from '../lib/labels';
import type { Lead } from '../lib/types';
import { Field, Modal, useToast } from './ui';
import { VoiceTextarea } from './VoiceTextarea';

const EMPTY = { name: '', phone: '', address: '', work_type: '', source: 'phone', notes: '' };

/** רישום פנייה מהיר — 6 שדות בלבד, מותאם לשיחת טלפון */
export function QuickLeadModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const navigate = useNavigate();
  const set = (k: keyof typeof EMPTY) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.post<Lead>('/leads/quick', form);
      toast('הפנייה נרשמה');
      setForm(EMPTY);
      onClose();
      navigate('/leads');
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="פנייה חדשה">
      <form onSubmit={submit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {/* P4: חובת יידוע בעת איסוף מידע (סעיף 11 לחוק הגנת הפרטיות) */}
        <details className="rounded-xl border border-brand-100 bg-brand-50 px-3 py-2 text-sm text-brand-900 sm:col-span-2">
          <summary className="cursor-pointer font-medium">נוסח יידוע ללקוח (להקריא בשיחה)</summary>
          <p className="mt-2 leading-relaxed">
            "הפרטים שתמסור ישמשו אותנו רק לטיפול בפנייה שלך ולמתן השירות, ולא יועברו לאחרים לצורכי פרסום. אינך חייב למסור אותם, אבל בלעדיהם לא נוכל לחזור אליך.
            אפשר לבקש לעיין בהם או למחוק אותם בכל עת."
          </p>
        </details>
        <Field label="שם *">
          <input className="input" value={form.name} onChange={set('name')} required autoFocus />
        </Field>
        <Field label="טלפון *">
          <input className="input" type="tel" value={form.phone} onChange={set('phone')} required />
        </Field>
        <Field label="כתובת" className="sm:col-span-2">
          <input className="input" value={form.address} onChange={set('address')} />
        </Field>
        <Field label="סוג עבודה">
          <input className="input" list="work-types" value={form.work_type} onChange={set('work_type')} />
          <datalist id="work-types">{WORK_TYPES.map((w) => <option key={w} value={w} />)}</datalist>
        </Field>
        <Field label="מקור הפנייה">
          <select className="input" value={form.source} onChange={set('source')}>
            {Object.entries(LEAD_SOURCE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="הערות" className="sm:col-span-2">
          <VoiceTextarea className="input" rows={2} value={form.notes} onChange={set('notes')} />
        </Field>
        {error && <p className="text-sm text-red-700 sm:col-span-2" role="alert">{error}</p>}
        <div className="flex gap-2 sm:col-span-2">
          <button className="btn-primary" disabled={saving}>{saving ? 'שומר…' : 'שמירת פנייה'}</button>
          <button type="button" className="btn-secondary" onClick={onClose}>ביטול</button>
        </div>
        <p className="text-xs text-slate-500 sm:col-span-2">מועד מעקב נקבע אוטומטית למחר. אפשר לשנות אותו ברשימת הלידים.</p>
      </form>
    </Modal>
  );
}
