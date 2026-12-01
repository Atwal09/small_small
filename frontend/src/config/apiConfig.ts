import Constants from 'expo-constants';

const DEFAULT_PORT = 8787;
const PRODUCTION_API_URL = 'https://affordating.workforme.space';

export function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return getDefaultApiBaseUrl();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

/**
 * Resolves the Node.js backend base URL:
 * 1. EXPO_PUBLIC_API_URL if injected at build time (e.g. EAS Build)
 * 2. Metro/Expo Go host IP when running locally in dev
 * 3. Deployed production domain (https://affordating.workforme.space) for standalone APKs
 */
export function getDefaultApiBaseUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL;
  if (envUrl && envUrl.trim()) {
    return envUrl.trim().replace(/\/+$/, '');
  }

  const hostUri = Constants.expoConfig?.hostUri;
  if (hostUri) {
    const host = hostUri.split(':')[0];
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return `http://${host}:${DEFAULT_PORT}`;
    }
  }

  return PRODUCTION_API_URL;
}

export function getWebSocketUrl(baseUrl: string, token: string): string {
  const clean = baseUrl.replace(/\/+$/, '');
  const wsBase = clean.replace(/^http/i, 'ws');
  return `${wsBase}/ws?token=${encodeURIComponent(token)}`;
}

