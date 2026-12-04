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

let inFlightRefresh: Promise<string | null> | null = null;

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

export function getRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(REFRESH_KEY);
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
  if (inFlightRefresh) return inFlightRefresh;
  inFlightRefresh = (async () => {
    const refreshToken = localStorage.getItem(REFRESH_KEY);
    if (!refreshToken) return null;
    try {
      const res = await fetch(`${API_BASE}/api/admin/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(refreshToken ? { refreshToken } : {}),
      });
      if (!res.ok) {
        clearAdminTokens();
        return null;
      }
      const data = await res.json();
      saveAdminTokens(data.accessToken, data.refreshToken, data.admin);
      return data.accessToken as string;
    } catch {
      return null;
    } finally {
      inFlightRefresh = null;
    }
  })();
  return inFlightRefresh;
}

export async function adminFetch<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    timeoutMs?: number;
  } = {},
): Promise<T> {
  const { method = 'GET', body, timeoutMs = 15000 } = options;
  let token = getAccessToken();

  const doCall = async (tok: string | null) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(`${API_BASE}${path}`, {
        method,
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  let res = await doCall(token);
  if (res.status === 401 && token) {
    const refreshed = await tryRefreshToken();
    if (refreshed) {
      token = refreshed;
      res = await doCall(token);
    }
  }

  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = {};
  }

  if (!res.ok) {
    const err = new Error(
      typeof json.error === 'string' ? json.error : `Request failed (${res.status})`,
    ) as Error & {
      code?: string;
      status?: number;
    };
    err.code = typeof json.code === 'string' ? json.code : undefined;
    err.status = res.status;
    throw err;
  }
  return json as T;
}

export async function fetchAdminFrameBlobUrl(
  verificationId: string,
  frameId: string,
): Promise<string> {
  let token = getAccessToken();
  const url = `${API_BASE}/api/admin/verifications/${encodeURIComponent(
    verificationId,
  )}/frames/${encodeURIComponent(frameId)}`;

  const doFetch = (tok: string | null) =>
    fetch(url, {
      headers: tok ? { Authorization: `Bearer ${tok}` } : {},
    });

  let res = await doFetch(token);
  if (res.status === 401 && token) {
    const refreshed = await tryRefreshToken();
    if (refreshed) {
      token = refreshed;
      res = await doFetch(token);
    }
  }
  if (!res.ok) {
    throw new Error(`Unable to load evidence image (${res.status})`);
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export function sanitizeImageUrl(url?: string | null): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://') || trimmed.startsWith('/uploads/')) {
    return trimmed.startsWith('/uploads/') ? `${API_BASE}${trimmed}` : trimmed;
  }
  return null;
}
