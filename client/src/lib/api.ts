// מעטפת fetch. ההזדהות בעוגיית HttpOnly שהדפדפן שולח לבד: אין טוקן בקוד ואין טוקן ב-localStorage (security S7).
// כל בקשה נושאת X-Requested-With (הגנת CSRF, S8).

export class ApiError extends Error {
  status: number;
  code: string;
  data: Record<string, unknown>;
  constructor(status: number, code: string, message: string, data: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

// נתיבים שתשובת 401 בהם היא חלק מהזרימה ולא "החיבור פג"
const AUTH_FLOW = /^\/auth\/(login|mfa\/verify|me)$/;

function redirectToLogin() {
  const publicPaths = ['/login', '/privacy', '/accessibility'];
  if (!publicPaths.some((p) => location.pathname.startsWith(p))) {
    const next = encodeURIComponent(location.pathname + location.search);
    location.href = `/login?next=${next}`;
  }
}

export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  let res: Response;
  try {
    res = await fetch(`/api${path}`, { ...init, headers, credentials: 'same-origin' });
  } catch {
    throw new ApiError(0, 'NETWORK', 'אין חיבור לשרת. ודאו שהשרת פועל.', {});
  }
  if (res.status === 401 && !AUTH_FLOW.test(path)) {
    redirectToLogin();
    throw new ApiError(401, 'UNAUTHENTICATED', 'נדרשת התחברות', {});
  }
  if (!res.ok) {
    let data: Record<string, unknown> = {};
    try {
      data = await res.json();
    } catch {
      /* גוף ריק */
    }
    throw new ApiError(res.status, String(data.code || 'ERROR'), String(data.message || 'אירעה שגיאה'), data);
  }
  return res;
}

async function json<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiFetch(path, init);
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  get: <T>(path: string) => json<T>(path),
  post: <T>(path: string, body?: unknown) =>
    json<T>(path, { method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body ?? {}) }),
  put: <T>(path: string, body: unknown) => json<T>(path, { method: 'PUT', body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) => json<T>(path, { method: 'PATCH', body: JSON.stringify(body) }),
  del: <T = void>(path: string) => json<T>(path, { method: 'DELETE' }),
};

/** פותח קובץ מוגן בלשונית חדשה (ההורדה עוברת דרך השרת עם העוגייה) */
export async function openProtectedFile(path: string) {
  const win = window.open('', '_blank');
  try {
    const res = await apiFetch(path);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    if (win) win.location.href = url;
    else location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    win?.close();
    throw e;
  }
}

/** הורדת קובץ (למשל ייצוא מידע) בשם נתון */
export async function downloadFile(path: string, filename: string) {
  const res = await apiFetch(path);
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
