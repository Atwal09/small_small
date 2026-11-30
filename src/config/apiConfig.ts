import { Platform } from 'react-native';
import Constants from 'expo-constants';

const DEFAULT_PORT = 8787;

export function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) return getDefaultApiBaseUrl();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

/**
 * Resolves the Node.js backend base URL without requiring rebuilds:
 * 1. EXPO_PUBLIC_API_URL if injected at build time
 * 2. Metro/Expo Go host IP when running wirelessly on LAN
 * 3. Android emulator host loopback (10.0.2.2) or localhost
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

  if (Platform.OS === 'android') {
    return `http://10.0.2.2:${DEFAULT_PORT}`;
  }

  return `http://localhost:${DEFAULT_PORT}`;
}

export function getWebSocketUrl(baseUrl: string, token: string): string {
  const clean = baseUrl.replace(/\/+$/, '');
  const wsBase = clean.replace(/^http/i, 'ws');
  return `${wsBase}/ws?token=${encodeURIComponent(token)}`;
}

