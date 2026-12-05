// =====================================================================
// Typed fetch client for the AR Trust API.
// Reads the token from localStorage and unwraps the { ok, data } envelope.
// Use this everywhere instead of calling fetch() directly, so auth headers
// and error handling stay consistent as features move off localStorage.
// =====================================================================

import type {
  ApiResponse,
  AuthResponse,
  LoginDto,
  RegisterDto,
  RegisterResult,
  UserAccount,
  VerifyEmailDto,
} from './shared-types';

const BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
const TOKEN_KEY = 'artrust_token';

/** Base URL of the API, for consumers that open their own connections (SSE). */
export const API_BASE = BASE_URL;

// A stable id for this browser tab/session. Sent on every mutating request so
// the real-time change stream can tell a tab apart from its own echo (a tab
// ignores events it caused and need not refetch its own optimistic write).
const CLIENT_ID =
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `c_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;

export function getClientId(): string {
  return CLIENT_ID;
}

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore (private mode / SSR) */
  }
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'X-Client-Id': CLIENT_ID,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  let body: ApiResponse<T> | null = null;
  try {
    body = (await res.json()) as ApiResponse<T>;
  } catch {
    /* non-JSON response */
  }

  if (!res.ok || !body || body.ok === false) {
    const message = body && body.ok === false ? body.error : `Request failed (${res.status})`;
    throw new ApiError(res.status, message, body && body.ok === false ? body.details : undefined);
  }
  return body.data;
}

/** Meta envelope returned by list endpoints for pagination. */
export interface ListMeta {
  total: number;
  skip: number;
  take: number;
}

/**
 * Like `get`, but also returns the list `meta` ({ total, skip, take }) that the
 * `{ ok, data, meta }` envelope carries for paginated collection endpoints.
 */
async function getPage<T>(path: string): Promise<{ data: T[]; meta: ListMeta }> {
  const token = getToken();
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      'X-Client-Id': CLIENT_ID,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  let body: (ApiResponse<T[]> & { meta?: ListMeta }) | null = null;
  try {
    body = (await res.json()) as ApiResponse<T[]> & { meta?: ListMeta };
  } catch {
    /* non-JSON response */
  }
  if (!res.ok || !body || body.ok === false) {
    const message = body && body.ok === false ? body.error : `Request failed (${res.status})`;
    throw new ApiError(res.status, message, body && body.ok === false ? body.details : undefined);
  }
  return {
    data: Array.isArray(body.data) ? body.data : [],
    meta: body.meta ?? { total: 0, skip: 0, take: 0 },
  };
}

/**
 * Download a file from an authenticated endpoint (e.g. an XLSX/CSV report).
 * Sends the bearer token, reads the response as a Blob and triggers a browser
 * download using the server's Content-Disposition filename when present.
 */
async function download(path: string, fallbackName = 'download'): Promise<void> {
  const token = getToken();
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: {
      'X-Client-Id': CLIENT_ID,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!res.ok) {
    let message = `Download failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body?.error) message = body.error;
    } catch {
      /* non-JSON error */
    }
    throw new ApiError(res.status, message);
  }
  const blob = await res.blob();
  const disp = res.headers.get('Content-Disposition') || '';
  const match = /filename="?([^"]+)"?/.exec(disp);
  const name = match ? match[1] : fallbackName;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  getPage,
  download,
  post: <T>(path: string, data?: unknown) =>
    request<T>(path, { method: 'POST', body: JSON.stringify(data ?? {}) }),
  patch: <T>(path: string, data?: unknown) =>
    request<T>(path, { method: 'PATCH', body: JSON.stringify(data ?? {}) }),
  put: <T>(path: string, data?: unknown) =>
    request<T>(path, { method: 'PUT', body: JSON.stringify(data ?? {}) }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};

// ---- Auth helpers -------------------------------------------------------

export const authApi = {
  async login(dto: LoginDto): Promise<AuthResponse> {
    const result = await api.post<AuthResponse>('/api/auth/login', dto);
    setToken(result.token);
    return result;
  },
  // Signup no longer returns a token: the account is unverified, so the user
  // must confirm the emailed code (verifyEmail) before a session exists.
  async register(dto: RegisterDto): Promise<RegisterResult> {
    return api.post<RegisterResult>('/api/auth/register', dto);
  },
  // Confirm the emailed 6-digit code; on success the server returns a session
  // token and the (now active + verified) user.
  async verifyEmail(dto: VerifyEmailDto): Promise<AuthResponse> {
    const result = await api.post<AuthResponse>('/api/auth/verify-email', dto);
    setToken(result.token);
    return result;
  },
  resendCode: (email: string) => api.post<{ ok: true }>('/api/auth/resend-code', { email }),
  me: () => api.get<UserAccount>('/api/auth/me'),
  logout: () => setToken(null),
};
