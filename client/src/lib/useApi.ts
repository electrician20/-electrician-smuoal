import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api';

/** טעינת נתונים מ-GET עם מצב טעינה/שגיאה ופונקציית רענון */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const seq = useRef(0);

  const reload = useCallback(async () => {
    if (!path) return;
    const my = ++seq.current;
    setLoading(true);
    try {
      const r = await api.get<T>(path);
      if (my === seq.current) {
        setData(r);
        setError(null);
      }
    } catch (e) {
      if (my === seq.current) setError(e instanceof ApiError ? e.message : 'שגיאה בטעינה');
    } finally {
      if (my === seq.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { data, error, loading, reload, setData };
}

export const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : 'אירעה שגיאה');
