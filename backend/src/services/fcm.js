const admin = require('firebase-admin');
const { getStore } = require('../db');

let fcmApp = null;

function initFcm() {
  if (fcmApp) return fcmApp;
  const rawJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (rawJson) {
    try {
      const cred = JSON.parse(rawJson);
      fcmApp = admin.initializeApp({
        credential: admin.credential.cert(cred),
      });
      return fcmApp;
    } catch (err) {
      console.warn('[FCM] Invalid FIREBASE_SERVICE_ACCOUNT_JSON:', err.message);
    }
  } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    fcmApp = admin.initializeApp({
      credential: admin.credential.applicationDefault(),
    });
    return fcmApp;
  }
  return null;
}

function isFcmConfigured() {
  return Boolean(
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS,
  );
}

function isExpoPushToken(token) {
  return typeof token === 'string' && /^Expo(nent)?PushToken\[.+\]$/.test(token.trim());
}

async function sendViaExpoPush(expoTokens, { title, body, data }) {
  if (!expoTokens.length) return 0;
  try {
    const messages = expoTokens.map((entry) => ({
      to: entry.token,
      sound: 'default',
      title,
      body,
      data,
      priority: 'high',
      channelId: 'default',
    }));
    const res = await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(messages),
    });
    if (!res.ok) return 0;
    const json = await res.json().catch(() => null);
    const results = Array.isArray(json?.data) ? json.data : [];
    const store = getStore();
    let sent = 0;
    for (let i = 0; i < results.length; i++) {
      if (results[i]?.status === 'ok') {
        sent += 1;
      } else if (results[i]?.details?.error === 'DeviceNotRegistered') {
        await store.removeDeviceToken(expoTokens[i].token);
      }
    }
    return sent;
  } catch (err) {
    console.warn('[Expo Push] Delivery warning:', err.message);
    return 0;
  }
}

async function sendPushToUser(userId, { title, body, data = {} }) {
  const store = getStore();
  const tokens = await store.getDeviceTokensForUser(userId);
  if (!tokens || tokens.length === 0) return { sent: 0 };

  const expoTokens = tokens.filter((t) => isExpoPushToken(t.token));
  const fcmTokens = tokens.filter((t) => !isExpoPushToken(t.token));

  let sent = 0;

  if (expoTokens.length > 0) {
    sent += await sendViaExpoPush(expoTokens, { title, body, data });
  }

  if (fcmTokens.length > 0) {
    const app = initFcm();
    if (!app) {
      console.log(
        `[FCM Dev] Would send to ${userId} (${fcmTokens.length} FCM device(s)): ${title} — ${body}`,
      );
      return { sent, devLogged: true };
    }

    const messaging = admin.messaging(app);
    for (const entry of fcmTokens) {
      try {
        await messaging.send({
          token: entry.token,
          notification: { title, body },
          data: Object.fromEntries(
            Object.entries(data).map(([k, v]) => [k, String(v)]),
          ),
          android: {
            priority: 'high',
            notification: { channelId: 'default', sound: 'default' },
          },
        });
        sent += 1;
      } catch (err) {
        const code = err?.errorInfo?.code || '';
        if (
          code === 'messaging/registration-token-not-registered' ||
          code === 'messaging/invalid-registration-token'
        ) {
          await store.removeDeviceToken(entry.token);
        }
      }
    }
  }

  return { sent };
}

module.exports = {
  isFcmConfigured,
  sendPushToUser,
};
