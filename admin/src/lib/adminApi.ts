export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || 'https://affordating.workforme.space';

export type AdminRole =
  | 'super_admin'
  | 'moderator'
  | 'verification_reviewer'
  | 'support_admin'
  | 'analyst';

export interface AdminUserSession {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  mfaEnabled?: boolean;
}

const ACCESS_KEY = 'affordating_admin_access';
const REFRESH_KEY = 'affordating_admin_refresh';
const USER_KEY = 'affordating_admin_user';

export function getStoredAdmin(): AdminUserSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as AdminUserSession) : null;
  } catch {
    return null;
  }
}

export function getAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(ACCESS_KEY);
}

export function saveAdminTokens(
  accessToken: string,
  refreshToken: string,
  admin: AdminUserSession,
) {
  localStorage.setItem(ACCESS_KEY, accessToken);
  localStorage.setItem(REFRESH_KEY, refreshToken);
  localStorage.setItem(USER_KEY, JSON.stringify(admin));
}

export function clearAdminTokens() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(USER_KEY);
}

async function tryRefreshToken(): Promise<string | null> {
  const refreshToken = localStorage.getItem(REFRESH_KEY);
  if (!refreshToken) return null;
  const res = await fetch(`${API_BASE}/api/admin/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  if (!res.ok) {
    clearAdminTokens();
    return null;
  }
  const data = await res.json();
  saveAdminTokens(data.accessToken, data.refreshToken, data.admin);
  return data.accessToken;
}

export async function adminFetch<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
  } = {},
): Promise<T> {
  const { method = 'GET', body } = options;
  let token = getAccessToken();

  const doCall = (tok: string | null) =>
    fetch(`${API_BASE}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

  let res = await doCall(token);
  if (res.status === 401 && token) {
    const refreshed = await tryRefreshToken();
    if (refreshed) {
      token = refreshed;
      res = await doCall(token);
    }
  }

  const text = await res.text();
  const json = text ? JSON.parse(text) : {};
  if (!res.ok) {
    const err = new Error(json.error || `Request failed (${res.status})`) as Error & {
      code?: string;
      status?: number;
    };
    err.code = json.code;
    err.status = res.status;
    throw err;
  }
  return json as T;
}
