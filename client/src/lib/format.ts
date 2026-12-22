const currency = new Intl.NumberFormat('he-IL', { style: 'currency', currency: 'ILS', maximumFractionDigits: 2 });

export const money = (n: number | string | null | undefined) =>
  n === null || n === undefined || n === '' ? '—' : currency.format(Number(n));

export function date(d: string | null | undefined) {
  if (!d) return '—';
  const v = d.length === 10 ? new Date(`${d}T00:00:00`) : new Date(d);
  return v.toLocaleDateString('he-IL');
}

export function dateTime(d: string | null | undefined) {
  if (!d) return '—';
  return new Date(d).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' });
}

export function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/** ערך ל-<input type="datetime-local"> */
export function toLocalInput(d: string | null | undefined) {
  if (!d) return '';
  const v = new Date(d);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}T${pad(v.getHours())}:${pad(v.getMinutes())}`;
}

export const today = () => new Date().toISOString().slice(0, 10);

export const telHref = (phone: string | null | undefined) => (phone ? `tel:${phone.replace(/[^\d+]/g, '')}` : undefined);
