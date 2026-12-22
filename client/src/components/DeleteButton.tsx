import type { ReactNode } from 'react';
import { api } from '../lib/api';
import { errMsg } from '../lib/useApi';
import { useConfirm, useToast } from './ui';
import { Icon } from './icons';

/** כפתור מחיקה אחיד: אישור לפני מחיקה (S37), הודעה מוקראת, ועצירת הלחיצה כדי שלא תפתח את השורה */
export function DeleteButton({ path, what, name, onDone, message, compact = false }: {
  path: string;
  what: string;
  name: string;
  onDone: () => void;
  message?: ReactNode;
  compact?: boolean;
}) {
  const confirm = useConfirm();
  const toast = useToast();
  const run = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const ok = await confirm({
      title: `מחיקת ${what}`,
      message: message ?? <p>למחוק את <b>{name}</b>? אי אפשר לבטל את הפעולה.</p>,
      confirmText: 'מחיקה',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.del(path);
      toast(`${what} נמחק/ה`);
      onDone();
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  };
  return (
    <button type="button" className="btn-ghost btn-sm text-red-700 hover:bg-red-50" onClick={run} aria-label={`מחיקת ${what}: ${name}`}>
      <Icon name="trash" className="h-4 w-4" />
      {!compact && 'מחיקה'}
    </button>
  );
}
