import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const SESSION_KEY = 'affordating_auth_session_v1';
const API_URL_KEY = 'affordating_api_base_url_v1';
const TUTORIAL_SEEN_PREFIX = 'affordating_discover_tutorial_v1_';

async function setItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Ignore storage errors in restricted web contexts
    }
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

async function getItem(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(key);
}

async function removeItem(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Ignore
    }
    return;
  }
  await SecureStore.deleteItemAsync(key);
}

/**
 * Persists sensitive session credentials, server URL, and per-user UI state
 * using Android Keystore / iOS Keychain via expo-secure-store.
 */
export const secureStorage = {
  saveSession: (serialized: string) => setItem(SESSION_KEY, serialized),
  getSession: () => getItem(SESSION_KEY),
  clearSession: () => removeItem(SESSION_KEY),
  saveApiUrl: (url: string) => setItem(API_URL_KEY, url),
  getApiUrl: () => getItem(API_URL_KEY),
  clearApiUrl: () => removeItem(API_URL_KEY),
  getDiscoverTutorialSeen: async (userId: string) =>
    (await getItem(`${TUTORIAL_SEEN_PREFIX}${userId}`)) === 'true',
  setDiscoverTutorialSeen: (userId: string, seen: boolean) =>
    seen
      ? setItem(`${TUTORIAL_SEEN_PREFIX}${userId}`, 'true')
      : removeItem(`${TUTORIAL_SEEN_PREFIX}${userId}`),
};
