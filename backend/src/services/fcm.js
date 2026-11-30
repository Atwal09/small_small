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

async function sendPushToUser(userId, { title, body, data = {} }) {
  const store = getStore();
  const tokens = await store.getDeviceTokensForUser(userId);
  if (!tokens || tokens.length === 0) return { sent: 0 };

  const app = initFcm();
  if (!app) {
    console.log(`[FCM Dev] Would send to ${userId} (${tokens.length} device(s)): ${title} — ${body}`);
    return { sent: 0, devLogged: true };
  }

  const messaging = admin.messaging(app);
  let sent = 0;

  for (const entry of tokens) {
    try {
      await messaging.send({
        token: entry.token,
        notification: { title, body },
        data: Object.fromEntries(
          Object.entries(data).map(([k, v]) => [k, String(v)]),
        ),
        android: {
          priority: 'high',
          notification: { channelId: 'default' },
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

  return { sent };
}

module.exports = {
  isFcmConfigured,
  sendPushToUser,
};

