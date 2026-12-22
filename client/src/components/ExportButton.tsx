import { useState } from 'react';
import { downloadFile } from '../lib/api';
import { useAuth } from '../lib/auth';
import { errMsg } from '../lib/useApi';
import { useToast } from './ui';
import { Icon } from './icons';

/** ייצוא רשימה לאקסל (מנהל ומשרד). הקובץ מכיל מידע אישי ולכן מוצגת תזכורת לשמור עליו */
export function ExportButton({ path, filename, label = 'ייצוא לאקסל' }: { path: string; filename: string; label?: string }) {
  const { hasRole } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!hasRole('admin', 'office')) return null;
  const run = async () => {
    setBusy(true);
    try {
      await downloadFile(path, `${filename}-${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast('הקובץ ירד. הוא מכיל פרטים אישיים, שמרו אותו במקום מוגן');
    } catch (err) {
      toast(errMsg(err), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" className="btn-secondary" onClick={run} disabled={busy}>
      <Icon name="download" className="h-4 w-4" />
      {busy ? 'מכין קובץ…' : label}
    </button>
  );
}
