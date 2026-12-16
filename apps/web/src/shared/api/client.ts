export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
  }
}

const SESSION_KEY = 'pw_session_token';

// Сверяем часы с сервером, даже если на устройстве сбиты дата или время.
let serverOffsetMs = 0;
export const serverNow = () => Date.now() + serverOffsetMs;

export function getStoredSessionToken(): string | null {
  return localStorage.getItem(SESSION_KEY);
}

export function setStoredSessionToken(token: string | null): void {
  if (token) {
    localStorage.setItem(SESSION_KEY, token);
  } else {
    localStorage.removeItem(SESSION_KEY);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredSessionToken();
  const headers = new Headers(init.headers);
  if (token) headers.set('x-session-token', token);
  if (!(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`/api/v1${path}`, { ...init, headers });
  const responseTime = Date.parse(response.headers.get('Date') ?? '');
  if (Number.isFinite(responseTime)) serverOffsetMs = responseTime - Date.now();
  if (!response.ok) {
    let message = `Ошибка сервера (${response.status})`;
    let code: string | undefined;
    try {
      const errorBody = await response.json();
      if (errorBody?.error?.message) message = errorBody.error.message;
      if (errorBody?.error?.code) code = errorBody.error.code;
    } catch {
      // ignore non-json error body
    }
    // Сервер отклонил первую запись. Подтверждение относится к конкретным суммам.
    if (response.status === 409 && code?.startsWith('CONFIRM_ORDER:') && typeof init.body === 'string') {
      const body = JSON.parse(init.body);
      if (body.confirmation) throw new ApiError(409, 'Данные изменились. Проверьте суммы ещё раз.');
      if (!window.confirm(message)) throw new ApiError(409, 'Изменения отменены', 'CANCELLED');
      return request<T>(path, { ...init, body: JSON.stringify({ ...body, confirmation: code.slice('CONFIRM_ORDER:'.length) }) });
    }
    throw new ApiError(response.status, message, code);
  }
  if (response.status === 204) return null as T;
  const text = await response.text();
  return text ? (JSON.parse(text) as T) : (null as T);
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, {
      method: 'POST',
      body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, {
      method: 'PATCH',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};
