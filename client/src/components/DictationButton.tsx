import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { pickRecordingMime, useTranscriptionStatus } from '../lib/transcription';
import { errMsg } from '../lib/useApi';
import { useToast } from './ui';

type Phase = 'idle' | 'recording' | 'processing';

/** כפתור מיקרופון: לחיצה מתחילה הקלטה, לחיצה נוספת עוצרת ושולחת לתמלול */
export function DictationButton({ onText, disabled }: { onText: (text: string) => void; disabled?: boolean }) {
  const status = useTranscriptionStatus();
  const toast = useToast();
  const [phase, setPhase] = useState<Phase>('idle');
  const [seconds, setSeconds] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const timer = useRef<number | null>(null);
  const onTextRef = useRef(onText);
  onTextRef.current = onText;

  const stopTimer = () => {
    if (timer.current) window.clearInterval(timer.current);
    timer.current = null;
  };

  // שחרור המיקרופון אם הרכיב נסגר באמצע הקלטה
  useEffect(() => () => {
    stopTimer();
    const r = recorder.current;
    if (r && r.state !== 'inactive') {
      r.onstop = null;
      r.stop();
      r.stream.getTracks().forEach((t) => t.stop());
    }
  }, []);

  if (!status?.enabled) return null;

  const send = async (blob: Blob) => {
    setPhase('processing');
    try {
      const fd = new FormData();
      fd.append('audio', blob, 'dictation');
      const { text } = await api.post<{ text: string }>('/transcribe', fd);
      if (text) onTextRef.current(text);
      else toast('לא זוהה דיבור בהקלטה', 'error');
    } catch (e) {
      toast(errMsg(e), 'error');
    } finally {
      setPhase('idle');
    }
  };

  const start = async () => {
    const mime = pickRecordingMime();
    if (!mime) return toast('הדפדפן לא תומך בהקלטה. השתמשו ב-Chrome או Edge.', 'error');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      return toast('אין גישה למיקרופון. אשרו גישה למיקרופון בדפדפן ונסו שוב.', 'error');
    }
    const chunks: Blob[] = [];
    const r = new MediaRecorder(stream, { mimeType: mime });
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = () => {
      stopTimer();
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, { type: mime.split(';')[0] });
      if (blob.size) void send(blob);
      else setPhase('idle');
    };
    recorder.current = r;
    r.start();
    setSeconds(0);
    setPhase('recording');
    const max = status.max_seconds;
    timer.current = window.setInterval(() => {
      setSeconds((s) => {
        if (s + 1 >= max && r.state === 'recording') r.stop();
        return s + 1;
      });
    }, 1000);
  };

  const stop = () => {
    if (recorder.current?.state === 'recording') recorder.current.stop();
  };

  if (phase === 'processing') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-600" aria-live="polite">
        <span className="h-3 w-3 animate-spin rounded-full border-2 border-slate-300 border-t-brand-600" /> מתמלל…
      </span>
    );
  }
  if (phase === 'recording') {
    const left = status.max_seconds - seconds;
    return (
      <button type="button" onClick={stop} className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-2 py-1 text-xs font-medium text-white hover:bg-red-700" title="עצירה ותמלול">
        <span className="h-2 w-2 animate-pulse rounded-full bg-white" /> עצירה · {left} שנ׳
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={start}
      disabled={disabled}
      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-brand-700 disabled:opacity-40"
      title="הכתבה קולית"
      aria-label="הכתבה קולית"
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden>
        <path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z" />
      </svg>
      הכתבה
    </button>
  );
}
