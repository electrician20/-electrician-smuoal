import { useEffect, useState } from 'react';
import { api } from './api';

export interface TranscriptionStatus {
  enabled: boolean;
  max_seconds: number;
}

// מצב התמלול נטען פעם אחת ומשותף לכל השדות בעמוד
let cached: Promise<TranscriptionStatus> | null = null;
const listeners = new Set<(s: TranscriptionStatus) => void>();

function load(): Promise<TranscriptionStatus> {
  if (!cached) {
    cached = api.get<TranscriptionStatus>('/transcribe/status').catch(() => ({ enabled: false, max_seconds: 55 }));
  }
  return cached;
}

/** לקרוא אחרי שינוי הגדרות התמלול, כדי שהשדות יתעדכנו */
export function refreshTranscriptionStatus() {
  cached = null;
  load().then((s) => listeners.forEach((fn) => fn(s)));
}

export function useTranscriptionStatus(): TranscriptionStatus | null {
  const [status, setStatus] = useState<TranscriptionStatus | null>(null);
  useEffect(() => {
    let alive = true;
    load().then((s) => alive && setStatus(s));
    listeners.add(setStatus);
    return () => {
      alive = false;
      listeners.delete(setStatus);
    };
  }, []);
  return status;
}

/** פורמט הקלטה שהשרת יודע לתמלל: webm/ogg עם opus (Chrome, Edge, Firefox) */
export function pickRecordingMime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const t of ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm']) {
    if (MediaRecorder.isTypeSupported(t)) return t;
  }
  return null;
}
