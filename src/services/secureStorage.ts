import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const SESSION_KEY = 'affordating_auth_session_v1';

/**
 * Persists sensitive session credentials using Android Keystore / iOS Keychain
 * via expo-secure-store, with a web-only fallback for browser previews.
 */
export const secureStorage = {
  async saveSession(serialized: string): Promise<void> {
    if (Platform.OS === 'web') {
      try {
        window.localStorage.setItem(SESSION_KEY, serialized);
      } catch {
        // Ignore storage errors in restricted web contexts
      }
      return;
    }
    await SecureStore.setItemAsync(SESSION_KEY, serialized);
  },

  async getSession(): Promise<string | null> {
    if (Platform.OS === 'web') {
      try {
        return window.localStorage.getItem(SESSION_KEY);
      } catch {
        return null;
      }
    }
    return SecureStore.getItemAsync(SESSION_KEY);
  },

  async clearSession(): Promise<void> {
    if (Platform.OS === 'web') {
      try {
        window.localStorage.removeItem(SESSION_KEY);
      } catch {
        // Ignore
      }
      return;
    }
    await SecureStore.deleteItemAsync(SESSION_KEY);
  },
};

