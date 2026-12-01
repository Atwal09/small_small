import { Platform } from 'react-native';
import Constants from 'expo-constants';
import {
  AndroidImportance,
  getDevicePushTokenAsync,
  getExpoPushTokenAsync,
  getPermissionsAsync,
  requestPermissionsAsync,
  scheduleNotificationAsync,
  setNotificationChannelAsync,
  setNotificationHandler,
} from 'expo-notifications';

let handlerConfigured = false;

export function ensureNotificationHandler() {
  if (handlerConfigured || Platform.OS === 'web') return;
  handlerConfigured = true;
  setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
}

export async function registerForPushNotificationsAsync(): Promise<{
  token: string | null;
  platform: string;
}> {
  if (Platform.OS === 'web') {
    return { token: null, platform: 'web' };
  }

  ensureNotificationHandler();

  if (Platform.OS === 'android') {
    await setNotificationChannelAsync('default', {
      name: 'Affordating Alerts',
      importance: AndroidImportance.MAX,
      vibrationPattern: [0, 220, 120, 220],
      lightColor: '#FF5459',
    }).catch(() => {});
  }

  const existing = await getPermissionsAsync();
  let finalStatus = existing.status;
  if (existing.status !== 'granted') {
    const req = await requestPermissionsAsync();
    finalStatus = req.status;
  }

  if (finalStatus !== 'granted') {
    return { token: null, platform: Platform.OS };
  }

  // Prefer native FCM device token when Firebase is configured, fallback to Expo Push Token
  try {
    const deviceToken = await getDevicePushTokenAsync();
    if (typeof deviceToken?.data === 'string' && deviceToken.data.trim()) {
      return { token: deviceToken.data.trim(), platform: Platform.OS };
    }
  } catch {
    // Fallback to Expo Push Token if native FCM isn't initialized yet
  }

  try {
    const projectId =
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId;
    if (projectId) {
      const expoToken = await getExpoPushTokenAsync({ projectId });
      if (expoToken?.data) {
        return { token: expoToken.data.trim(), platform: Platform.OS };
      }
    }
  } catch {
    // Ignore when running without push credentials
  }

  return { token: null, platform: Platform.OS };
}

export async function showLocalNotification(payload: {
  title: string;
  body: string;
  data?: Record<string, string | undefined>;
}): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    ensureNotificationHandler();
    const perms = await getPermissionsAsync();
    if (perms.status !== 'granted') return;
    await scheduleNotificationAsync({
      content: {
        title: payload.title,
        body: payload.body,
        sound: 'default',
        data: payload.data || {},
      },
      trigger: null,
    });
  } catch {
    // Ignore local notification failures on unsupported environments
  }
}
