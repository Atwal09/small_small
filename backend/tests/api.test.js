const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
let createClientSocket;
try {
  ({ io: createClientSocket } = require('socket.io-client'));
} catch {
  try {
    ({ io: createClientSocket } = require('../../frontend/node_modules/socket.io-client'));
  } catch {
    ({ io: createClientSocket } = require('../../node_modules/socket.io-client'));
  }
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'affordating-test-'));
process.env.DB_FILE = path.join(tmpDir, 'db.json');
process.env.ALLOW_DEV_OTP = 'true';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || '';

const { resetDbForTests, getStore } = require('../src/db');
const { startServer } = require('../src/server');
const { PgStore } = require('../src/stores/pgStore');

let baseUrl = '';
let serverHandle = null;

test.before(async () => {
  assert.equal(typeof PgStore, 'function');
  serverHandle = await startServer(0);
  await resetDbForTests();
  baseUrl = `http://127.0.0.1:${serverHandle.port}`;
});

test.after(async () => {
  if (serverHandle?.closeAll) {
    await serverHandle.closeAll();
  }
  await getStore().close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function api(route, options = {}) {
  const { method = 'GET', token, body } = options;
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json();
  return { status: res.status, data };
}

test('health endpoint returns ok and stack status', async () => {
  const { status, data } = await api('/health');
  assert.equal(status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.stack.realtime, 'socket.io');
});

test('OTP registration, onboarding validation, and selfie verification', async () => {
  const otpReq = await api('/api/auth/request-otp', {
    method: 'POST',
    body: { provider: 'phone', contact: '+91 90000 11111' },
  });
  assert.equal(otpReq.status, 200);
  assert.equal(otpReq.data.success, true);
  assert.equal(otpReq.data.devOtp.length, 6);

  const otpVerify = await api('/api/auth/verify-otp', {
    method: 'POST',
    body: {
      provider: 'phone',
      contact: '+91 90000 11111',
      code: otpReq.data.devOtp,
      isSignIn: false,
    },
  });
  assert.equal(otpVerify.status, 200);
  assert.equal(otpVerify.data.session.onboardingStage, 1);

  const token = otpVerify.data.session.token;

  // Rejects < 2 photos when moving past step 1
  const badStep = await api('/api/profile/me', {
    method: 'PATCH',
    token,
    body: { photos: ['https://example.com/1.jpg'], onboardingStage: 2 },
  });
  assert.equal(badStep.status, 400);

  // Accepts >= 2 photos & profile fields
  const goodStep = await api('/api/profile/me', {
    method: 'PATCH',
    token,
    body: {
      photos: ['https://example.com/1.jpg', 'https://example.com/2.jpg'],
      firstName: 'Riya',
      username: 'riya_test',
      dateOfBirth: '05/15/1999',
      city: 'Chandigarh',
      gender: 'Woman',
      onboardingStage: 2,
    },
  });
  assert.equal(goodStep.status, 200);
  assert.equal(goodStep.data.user.firstName, 'Riya');

  const verifyLegacyBlocked = await api('/api/profile/verify', {
    method: 'POST',
    token,
    body: { livenessChecks: ['center', 'blink', 'left', 'right'] },
  });
  assert.equal(verifyLegacyBlocked.status, 410);

  // Full nonce-bound verification session flow
  const sessionRes = await api('/api/verification/sessions', {
    method: 'POST',
    token,
  });
  assert.equal(sessionRes.status, 201);
  assert.ok(sessionRes.data.nonce);

  const challengeResults = sessionRes.data.challenges.map((ch) => ({
    challengeId: ch.id,
    type: ch.type,
    completed: true,
    confirmingFrames: 3,
    durationMs: 750,
    peakMetric: 12,
  }));

  const submitVerif = await api(`/api/verification/sessions/${sessionRes.data.verificationId}/submit`, {
    method: 'POST',
    token,
    body: {
      nonce: sessionRes.data.nonce,
      engine: 'mediapipe',
      consentAcceptedAt: Date.now(),
      declaredAgeConfirmed18Plus: true,
      faceDetectionConfidence: 0.96,
      trackingConsistency: 0.95,
      temporalConsistency: 0.92,
      challengeResults,
      padResult: {
        padStatus: 'MODEL_UNAVAILABLE',
        padModelLoaded: false,
        liveConfidence: null,
        spoofProbability: null,
        suspiciousIndicators: [],
      },
    },
  });
  assert.equal(submitVerif.status, 200);
  assert.equal(submitVerif.data.status, 'MANUAL_REVIEW');
  assert.equal(submitVerif.data.onboardingStage, 'complete');
  assert.equal(submitVerif.data.user.isVerified, false);
});

test('Enforces 7 free messages per user per non-matched conversation, then unlocks on mutual match + WebSocket push', async () => {
  await resetDbForTests();

  // Sign in as Ananya & Kabir
  const otpA = await api('/api/auth/request-otp', {
    method: 'POST',
    body: { provider: 'email', contact: 'ananya.sharma@gmail.com' },
  });
  const loginA = await api('/api/auth/verify-otp', {
    method: 'POST',
    body: {
      provider: 'email',
      contact: 'ananya.sharma@gmail.com',
      code: otpA.data.devOtp,
      isSignIn: true,
    },
  });
  const tokenAnanya = loginA.data.session.token;

  const otpR = await api('/api/auth/request-otp', {
    method: 'POST',
    body: { provider: 'email', contact: 'rohan@affordating.app' },
  });
  const loginR = await api('/api/auth/verify-otp', {
    method: 'POST',
    body: {
      provider: 'email',
      contact: 'rohan@affordating.app',
      code: otpR.data.devOtp,
      isSignIn: true,
    },
  });
  const tokenRohan = loginR.data.session.token;

  // Connect Socket.IO client for Rohan
  const socketEvents = [];
  const socket = createClientSocket(baseUrl, {
    auth: { token: tokenRohan },
    transports: ['websocket'],
  });
  try {
    await new Promise((resolve, reject) => {
      socket.on('connect', resolve);
      socket.on('connect_error', reject);
    });
    socket.on('message:created', (payload) =>
      socketEvents.push({ event: 'message:created', payload }),
    );

    // conv_rohan_req starts as non-matched with 0 messages sent by Ananya
    for (let i = 1; i <= 7; i++) {
      const res = await api('/api/messages/conversations/conv_rohan_req/messages', {
        method: 'POST',
        token: tokenAnanya,
        body: { text: `Message ${i}` },
      });
      assert.equal(res.status, 201);
      assert.equal(res.data.conversation.freeMessagesSentByMe, i);
    }

    // 8th message must be rejected by server business rule
    const blocked8 = await api('/api/messages/conversations/conv_rohan_req/messages', {
      method: 'POST',
      token: tokenAnanya,
      body: { text: 'Message 8 should fail' },
    });
    assert.equal(blocked8.status, 403);
    assert.equal(blocked8.data.code, 'FREE_MESSAGE_LIMIT_REACHED');

    // Verify Rohan received Socket.IO message:created events
    await new Promise((r) => setTimeout(r, 120));
    assert.ok(socketEvents.some((e) => e.event === 'message:created'));
  } finally {
    socket.disconnect();
  }

  // Accept Rohan's like -> turns into mutual match -> 8th message now succeeds!
  const matchRes = await api('/api/connections/u_rohan/respond', {
    method: 'POST',
    token: tokenAnanya,
    body: { accept: true },
  });
  assert.equal(matchRes.status, 200);
  assert.equal(matchRes.data.matched, true);

  const msg8AfterMatch = await api('/api/messages/conversations/conv_rohan_req/messages', {
    method: 'POST',
    token: tokenAnanya,
    body: { text: 'Message 8 unlocked after mutual match!' },
  });
  assert.equal(msg8AfterMatch.status, 201);
});

test('Discover pass + rewind, hangouts create/join/approve, uploads, and block/unblock', async () => {
  await resetDbForTests();

  // Test 3 log in with OTP and verify closed Google email-only bypass + fake JPEG magic-byte block
  const otpA = await api('/api/auth/request-otp', {
    method: 'POST',
    body: { provider: 'email', contact: 'ananya.sharma@gmail.com' },
  });
  const loginA = await api('/api/auth/verify-otp', {
    method: 'POST',
    body: {
      provider: 'email',
      contact: 'ananya.sharma@gmail.com',
      code: otpA.data.devOtp,
      isSignIn: true,
    },
  });
  const tokenAnanya = loginA.data.session.token;

  const otpK = await api('/api/auth/request-otp', {
    method: 'POST',
    body: { provider: 'email', contact: 'kabir@affordating.app' },
  });
  const loginK = await api('/api/auth/verify-otp', {
    method: 'POST',
    body: {
      provider: 'email',
      contact: 'kabir@affordating.app',
      code: otpK.data.devOtp,
      isSignIn: true,
    },
  });
  const tokenKabir = loginK.data.session.token;

  const forgedGoogle = await api('/api/auth/google', {
    method: 'POST',
    body: { email: 'ananya.sharma@gmail.com', isSignIn: true },
  });
  assert.ok(forgedGoogle.status >= 400);

  // Pass Meera then rewind
  await api('/api/discover/pass', {
    method: 'POST',
    token: tokenAnanya,
    body: { targetUserId: 'u_meera' },
  });
  const afterPass = await api('/api/discover', { token: tokenAnanya });
  assert.ok(!afterPass.data.profiles.some((p) => p.id === 'u_meera'));
  assert.equal(afterPass.data.canRewind, true);

  const rewindRes = await api('/api/discover/rewind', {
    method: 'POST',
    token: tokenAnanya,
  });
  assert.equal(rewindRes.status, 200);
  assert.equal(rewindRes.data.restoredProfile.id, 'u_meera');

  // Create hangout as Ananya, request join as Kabir, approve as Ananya
  const createH = await api('/api/explore/hangouts', {
    method: 'POST',
    token: tokenAnanya,
    body: {
      title: 'Sunset Walk',
      description: 'Brisk 4 km walk at Sukhna Lake',
      location: 'Sukhna Lake',
      dateLabel: 'Today',
      timeLabel: '5:30 PM',
      category: 'Walks & Outdoors',
      maxPeople: 4,
    },
  });
  assert.equal(createH.status, 201);
  const hangoutId = createH.data.hangout.id;

  const joinReq = await api(`/api/explore/hangouts/${hangoutId}/join`, {
    method: 'POST',
    token: tokenKabir,
  });
  assert.equal(joinReq.status, 200);
  assert.equal(joinReq.data.hangout.hasRequestedJoin, true);

  const approveReq = await api(
    `/api/explore/hangouts/${hangoutId}/requests/u_kabir/decision`,
    {
      method: 'POST',
      token: tokenAnanya,
      body: { decision: 'approved' },
    },
  );
  assert.equal(approveReq.status, 200);
  assert.equal(approveReq.data.hangout.joinRequests[0].status, 'approved');

  // Reject spoofed non-image bytes, then accept real JPEG magic-byte header
  const badUpload = await api('/api/uploads', {
    method: 'POST',
    token: tokenAnanya,
    body: {
      base64: Buffer.from('not-an-image-script').toString('base64'),
      mimeType: 'image/jpeg',
    },
  });
  assert.equal(badUpload.status, 400);

  const validJpegBytes = Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
    Buffer.alloc(48, 0xaa),
  ]);
  const uploadRes = await api('/api/uploads', {
    method: 'POST',
    token: tokenAnanya,
    body: {
      base64: validJpegBytes.toString('base64'),
      mimeType: 'image/jpeg',
    },
  });
  assert.equal(uploadRes.status, 201);
  assert.ok(uploadRes.data.relativeUrl.startsWith('/uploads/'));
  const fetchImg = await fetch(`${baseUrl}${uploadRes.data.relativeUrl}`);
  assert.equal(fetchImg.status, 200);
  assert.equal(fetchImg.headers.get('content-type'), 'image/jpeg');

  // Register FCM device token
  const pushReg = await api('/api/notifications/register', {
    method: 'POST',
    token: tokenAnanya,
    body: { token: 'fcm_test_device_token_123', platform: 'android' },
  });
  assert.equal(pushReg.status, 200);
  assert.equal(pushReg.data.ok, true);

  // Block & unblock Kabir
  const blockRes = await api('/api/safety/block', {
    method: 'POST',
    token: tokenAnanya,
    body: { targetUserId: 'u_kabir' },
  });
  assert.equal(blockRes.status, 200);

  const blockedList = await api('/api/safety/blocked', { token: tokenAnanya });
  assert.equal(blockedList.data.blocked.length, 1);

  const unblockRes = await api('/api/safety/unblock', {
    method: 'POST',
    token: tokenAnanya,
    body: { targetUserId: 'u_kabir' },
  });
  assert.equal(unblockRes.status, 200);
});

