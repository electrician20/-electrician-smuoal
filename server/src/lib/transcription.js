// תמלול הכתבה קולית (עברית) דרך שירות ענן. הספקים:
//  google — Google Cloud Speech-to-Text (פתוח ב-NetFree נכון לבדיקה). הקלטה עד 60 שניות לבקשה.
//  openai — OpenAI audio transcriptions (נחסם ב-NetFree נכון לבדיקה; דורש אישור פתיחה).
const { HttpError, badRequest } = require('./http');
const { getSetting } = require('./settings');

const PROVIDERS = {
  google: { label: 'Google Cloud Speech-to-Text', host: 'speech.googleapis.com', maxSeconds: 55 },
  openai: { label: 'OpenAI', host: 'api.openai.com', maxSeconds: 300 },
};
const OPENAI_DEFAULT_MODEL = 'whisper-1';

// מונחים מקצועיים שעוזרים למנוע לזהות נכון את המילים
const VOCABULARY = [
  'לוח חשמל', 'הארקה', 'מפסק פחת', 'ממסר פחת', 'שקע', 'נקודת חשמל', 'תלת פאזי', 'חד פאזי', 'מאמ"ת',
  'בודק חשמל', 'הצעת מחיר', 'כבל', 'צנרת', 'תעלה', 'גוף תאורה', 'מונה', 'חברת החשמל', 'אמפר',
];

function transcriptionSettings() {
  const provider = getSetting('transcription_provider', process.env.TRANSCRIPTION_PROVIDER || 'google');
  return {
    provider: PROVIDERS[provider] ? provider : 'google',
    apiKey: getSetting('transcription_api_key', process.env.TRANSCRIPTION_API_KEY || ''),
    model: getSetting('transcription_model', process.env.TRANSCRIPTION_MODEL || ''),
  };
}

const isTranscriptionConfigured = () => !!transcriptionSettings().apiKey;

/** קריאה לספק עם תרגום שגיאות רשת / חסימת סינון / מפתח שגוי להודעות בעברית */
async function callProvider(providerKey, url, init) {
  const { host } = PROVIDERS[providerKey];
  let res;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(90_000) });
  } catch {
    throw new HttpError(502, 'TRANSCRIBE_NETWORK', `אין חיבור לשירות התמלול (${host}). ייתכן שהרשת או הסינון חוסמים אותו.`);
  }
  if (res.status === 418) {
    throw new HttpError(502, 'TRANSCRIBE_BLOCKED', `שירות התמלול חסום בסינון NetFree. יש לבקש מהם לפתוח את הכתובת ${host}.`);
  }
  const raw = await res.text();
  let data = {};
  try {
    data = JSON.parse(raw);
  } catch {
    /* תשובה שאינה JSON */
  }
  const msg = String(data?.error?.message || '');
  if (res.status === 401 || /API key not valid|Incorrect API key|invalid.*api.?key/i.test(msg)) {
    throw new HttpError(502, 'TRANSCRIBE_AUTH', 'מפתח ה-API של שירות התמלול שגוי. בדקו אותו במסך "הגדרות".');
  }
  if (res.status === 403) {
    const hint = providerKey === 'google'
      ? 'ודאו שה-API בשם "Cloud Speech-to-Text API" מופעל בפרויקט ב-Google Cloud, ושיש בו חיוב (Billing) פעיל.'
      : 'ודאו שלחשבון יש הרשאה ויתרה.';
    throw new HttpError(502, 'TRANSCRIBE_FORBIDDEN', `אין הרשאה לשירות התמלול. ${hint}`);
  }
  if (res.status === 429) throw new HttpError(502, 'TRANSCRIBE_QUOTA', 'חרגתם ממכסת השימוש בשירות התמלול. נסו שוב מאוחר יותר.');
  return { status: res.status, ok: res.ok, data, msg };
}

async function transcribeGoogle(apiKey, buffer, mimetype) {
  const encoding = /webm/i.test(mimetype) ? 'WEBM_OPUS' : /ogg/i.test(mimetype) ? 'OGG_OPUS' : null;
  if (!encoding) throw badRequest('פורמט ההקלטה לא נתמך. השתמשו בדפדפן Chrome או Edge.');
  const r = await callProvider('google', `https://speech.googleapis.com/v1/speech:recognize?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      config: { encoding, sampleRateHertz: 48000, languageCode: 'he-IL', speechContexts: [{ phrases: VOCABULARY }] },
      audio: { content: buffer.toString('base64') },
    }),
  });
  if (!r.ok) {
    console.error('[transcribe] google error', r.status, r.msg);
    if (/too long|duration/i.test(r.msg)) throw badRequest('ההקלטה ארוכה מדי. הקליטו עד דקה בכל פעם.');
    throw new HttpError(502, 'TRANSCRIBE_FAILED', 'התמלול נכשל. נסו שוב.');
  }
  return (r.data.results || []).map((x) => x.alternatives?.[0]?.transcript || '').join(' ').trim();
}

async function transcribeOpenAI(apiKey, model, buffer, mimetype) {
  const ext = /webm/i.test(mimetype) ? 'webm' : /ogg/i.test(mimetype) ? 'ogg' : /mp4|m4a|aac/i.test(mimetype) ? 'm4a' : /wav/i.test(mimetype) ? 'wav' : 'mp3';
  const fd = new FormData();
  fd.append('file', new Blob([buffer], { type: mimetype }), `dictation.${ext}`);
  fd.append('model', model || OPENAI_DEFAULT_MODEL);
  fd.append('language', 'he');
  fd.append('prompt', VOCABULARY.join(', '));
  const r = await callProvider('openai', 'https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: fd,
  });
  if (!r.ok) {
    console.error('[transcribe] openai error', r.status, r.msg);
    throw new HttpError(502, 'TRANSCRIBE_FAILED', 'התמלול נכשל. נסו שוב.');
  }
  return String(r.data.text || '').trim();
}

async function transcribe(buffer, mimetype) {
  const s = transcriptionSettings();
  if (!s.apiKey) throw new HttpError(400, 'TRANSCRIBE_NOT_CONFIGURED', 'התמלול עדיין לא הוגדר. המנהל יכול להגדיר אותו במסך "הגדרות".');
  return s.provider === 'openai'
    ? transcribeOpenAI(s.apiKey, s.model, buffer, mimetype)
    : transcribeGoogle(s.apiKey, buffer, mimetype);
}

/** בודק שהשירות נגיש ושהמפתח תקין, בלי לתמלל בפועל */
async function testTranscription() {
  const s = transcriptionSettings();
  if (!s.apiKey) throw new HttpError(400, 'TRANSCRIBE_NOT_CONFIGURED', 'לא הוזן מפתח API לתמלול.');
  if (s.provider === 'openai') {
    const r = await callProvider('openai', 'https://api.openai.com/v1/models', { headers: { Authorization: `Bearer ${s.apiKey}` } });
    if (!r.ok) throw new HttpError(502, 'TRANSCRIBE_FAILED', 'הבדיקה מול OpenAI נכשלה.');
    return;
  }
  // בקשה בלי אודיו: עם מפתח תקין גוגל מחזירה שגיאת "אודיו חסר" (400) ולא שגיאת מפתח/הרשאה
  const r = await callProvider('google', `https://speech.googleapis.com/v1/speech:recognize?key=${encodeURIComponent(s.apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ config: { languageCode: 'he-IL' }, audio: { content: '' } }),
  });
  if (!r.ok && r.status !== 400) {
    console.error('[transcribe] google test error', r.status, r.msg);
    throw new HttpError(502, 'TRANSCRIBE_FAILED', 'הבדיקה מול Google נכשלה.');
  }
}

module.exports = { PROVIDERS, transcribe, testTranscription, transcriptionSettings, isTranscriptionConfigured };
