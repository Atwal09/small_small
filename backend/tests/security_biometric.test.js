const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'affordating-sec-'));
process.env.DB_FILE = path.join(tmpDir, 'db.json');
process.env.ALLOW_DEV_OTP = 'true';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || '';
process.env.ADMIN_DEFAULT_EMAIL = 'supertest@affordating.local';
process.env.ADMIN_DEFAULT_PASSWORD = 'Str0ng!TestPassword#2026';

const { resetDbForTests, getStore } = require('../src/db');
const { startServer } = require('../src/server');

let baseUrl = '';
let serverHandle = null;

function makeJpegBase64(seedByte = 0x11) {
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
    Buffer.alloc(64, seedByte),
  ]).toString('base64');
}

async function req(route, options = {}) {
  const { method = 'GET', token, body, raw = false } = options;
  const res = await fetch(`${baseUrl}${route}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (raw) {
    return { status: res.status, buffer: Buffer.from(await res.arrayBuffer()), headers: res.headers };
  }
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = text;
  }
  return { status: res.status, data, headers: res.headers };
}

test.before(async () => {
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

async function loginOtpUser(email, isSignIn = true) {
  const otp = await req('/api/auth/request-otp', {
    method: 'POST',
    body: { provider: 'email', contact: email },
  });
  assert.equal(otp.status, 200);
  const verify = await req('/api/auth/verify-otp', {
    method: 'POST',
    body: { provider: 'email', contact: email, code: otp.data.devOtp, isSignIn },
  });
  assert.equal(verify.status, 200);
  return verify.data;
}

async function loginAdmin() {
  const login = await req('/api/admin/auth/login', {
    method: 'POST',
    body: {
      email: process.env.ADMIN_DEFAULT_EMAIL,
      password: process.env.ADMIN_DEFAULT_PASSWORD,
    },
  });
  assert.equal(login.status, 200);
  assert.ok(login.data.accessToken);
  return login.data.accessToken;
}

test('Biometric 3-frame encrypted vault, honest PAD reporting, approval deletion, and reject retention workflow', async () => {
  await resetDbForTests();

  const userAuth = await loginOtpUser('biometric_user@example.com', false);
  const userToken = userAuth.session.token;
  const adminToken = await loginAdmin();

  // Complete profile step 1 & step 2 cleanly without prefilled gender
  assert.equal(userAuth.user.gender, '');
  const pPatch = await req('/api/profile/me', {
    method: 'PATCH',
    token: userToken,
    body: {
      photos: ['https://example.com/a.jpg', 'https://example.com/b.jpg'],
      firstName: 'Aarav',
      username: 'aarav_bio',
      dateOfBirth: '04/12/1998',
      city: 'Chandigarh',
      gender: 'Man',
      bio: 'Coffee walks and photography on weekends',
      openTo: ['Dating'],
      height: '5\'10"',
      onboardingStage: 3,
    },
  });
  assert.equal(pPatch.status, 200);

  // Create verification session and submit 3 randomized encrypted frames with honest MODEL_UNAVAILABLE PAD
  const sess = await req('/api/verification/sessions', { method: 'POST', token: userToken });
  assert.equal(sess.status, 201);
  const challenges = sess.data.challenges;
  assert.equal(challenges.length, 4);

  const jpeg1 = makeJpegBase64(0x21);
  const submit = await req(`/api/verification/sessions/${sess.data.verificationId}/submit`, {
    method: 'POST',
    token: userToken,
    body: {
      nonce: sess.data.nonce,
      engine: 'mediapipe',
      consentAcceptedAt: Date.now(),
      declaredAgeConfirmed18Plus: true,
      faceDetectionConfidence: 0.97,
      trackingConsistency: 0.95,
      temporalConsistency: 0.93,
      challengeResults: challenges.map((c) => ({
        challengeId: c.id,
        type: c.type,
        completed: true,
        confirmingFrames: 3,
        durationMs: 650,
        peakMetric: 14,
      })),
      padResult: {
        padStatus: 'MODEL_UNAVAILABLE',
        padModelLoaded: false,
        padModelName: 'MiniFASNetV2 INT8',
        liveConfidence: 0.99, // Verify backend ignores client-sent scores when model wasn't loaded!
        spoofProbability: 0.01,
        suspiciousIndicators: [],
      },
      evidenceFrames: [
        { challengeStage: challenges[0].type, capturedAt: Date.now() - 2000, base64: jpeg1, qualityScore: 0.91 },
        { challengeStage: challenges[1].type, capturedAt: Date.now() - 1000, base64: makeJpegBase64(0x22), qualityScore: 0.93 },
        { challengeStage: challenges[2].type, capturedAt: Date.now(), base64: makeJpegBase64(0x23), qualityScore: 0.94 },
      ],
    },
  });
  assert.equal(submit.status, 200);
  assert.equal(submit.data.status, 'MANUAL_REVIEW');
  assert.equal(submit.data.accountVerificationStatus, 'PENDING_REVIEW');
  assert.equal(submit.data.activeLivenessStatus, 'PASSED');
  assert.equal(submit.data.passivePadStatus, 'MODEL_UNAVAILABLE');
  assert.equal(submit.data.adminDecisionStatus, 'PENDING_REVIEW');
  assert.equal(submit.data.decisionSource, 'NONE');
  assert.equal(submit.data.confidenceScore, null);
  assert.equal(typeof submit.data.activeTrackingScore, 'number');
  assert.equal(submit.data.confidenceBreakdown?.mode, 'ACTIVE_TRACKING_ONLY');
  assert.equal(submit.data.onboardingStage, 'complete');
  assert.equal(submit.data.user.isVerified, false);

  // Ensure unauthenticated/non-admin user cannot inspect evidence frames
  const unauthInspect = await req(`/api/admin/verifications/${sess.data.verificationId}`, { token: userToken });
  assert.ok(unauthInspect.status === 401 || unauthInspect.status === 403);

  // Authorized Admin Verification Detail check
  const detail = await req(`/api/admin/verifications/${sess.data.verificationId}`, { token: adminToken });
  assert.equal(detail.status, 200);
  const v = detail.data.record;
  const frames = detail.data.evidenceFrames;
  assert.equal(v.padResult.padStatus, 'MODEL_UNAVAILABLE');
  assert.equal(v.padResult.padModelLoaded, false);
  assert.equal(v.padResult.liveConfidence, null);
  assert.equal(v.padResult.spoofProbability, null);
  assert.equal(v.padResult.opticalScore, null);
  assert.equal(v.padResult.temporalDepthScore, null);
  assert.equal(v.padResult.riskLevel, 'MODEL_UNAVAILABLE');
  assert.equal(detail.data.statusBreakdown.passivePadStatus, 'MODEL_UNAVAILABLE');
  assert.equal(detail.data.evidenceCounts.capturedCount, 3);
  assert.equal(detail.data.evidenceCounts.retainedCount, 3);
  assert.equal(detail.data.evidenceCounts.deletedCount, 0);
  assert.equal(frames.length, 3);

  // Fetch & decrypt first evidence frame as admin
  const frameId = frames[0].id;
  const imgFetch = await req(`/api/admin/verifications/${v.verificationId}/frames/${frameId}`, {
    token: adminToken,
    raw: true,
  });
  assert.equal(imgFetch.status, 200);
  assert.equal(imgFetch.buffer.toString('base64'), jpeg1);

  // Approve verification with notifyUser: false -> must permanently delete all 3 frames
  const approve = await req(`/api/admin/verifications/${v.verificationId}/decision`, {
    method: 'POST',
    token: adminToken,
    body: {
      decision: 'approve',
      reason: 'Three live evidence frames clearly match real user motion.',
      notifyUser: false,
    },
  });
  assert.equal(approve.status, 200);
  assert.equal(approve.data.user.isVerified, true);
  assert.equal(approve.data.evidenceLifecycle.action, 'deleted_on_approval');
  assert.equal(approve.data.evidenceLifecycle.deletedCount, 3);
  assert.equal(approve.data.decisionSummary.action, 'approve');

  // Evidence frame must now be permanently gone (404)
  const deletedFrame = await req(`/api/admin/verifications/${v.verificationId}/frames/${frameId}`, {
    token: adminToken,
    raw: true,
  });
  assert.equal(deletedFrame.status, 404);

  // Non-empty audit trail preserves metadata with deletedAt while purging image bytes and preserving honest PAD state
  const detailAfter = await req(`/api/admin/verifications/${v.verificationId}`, { token: adminToken });
  assert.equal(detailAfter.status, 200);
  assert.equal(detailAfter.data.statusBreakdown.accountVerificationStatus, 'VERIFIED');
  assert.equal(detailAfter.data.statusBreakdown.activeLivenessStatus, 'PASSED');
  assert.equal(detailAfter.data.statusBreakdown.passivePadStatus, 'MODEL_UNAVAILABLE');
  assert.equal(detailAfter.data.statusBreakdown.adminDecisionStatus, 'MANUALLY_APPROVED');
  assert.equal(detailAfter.data.statusBreakdown.decisionSource, 'HUMAN_ADMIN');
  assert.equal(detailAfter.data.evidenceCounts.capturedCount, 3);
  assert.equal(detailAfter.data.evidenceCounts.retainedCount, 0);
  assert.equal(detailAfter.data.evidenceCounts.deletedCount, 3);
  assert.equal(detailAfter.data.evidenceFrames.length, 3);
  assert.ok(detailAfter.data.evidenceFrames.every((f) => Boolean(f.deletedAt)));
  assert.ok(detailAfter.data.auditTrail.some((a) => a.action === 'EVIDENCE_FRAME_VIEWED'));
  assert.ok(detailAfter.data.auditTrail.some((a) => a.action === 'ADMIN_APPROVE'));

  // Reject workflow must require retention reason when retaining, and succeed cleanly
  const sess2 = await req('/api/verification/sessions', { method: 'POST', token: userToken });
  await req(`/api/verification/sessions/${sess2.data.verificationId}/submit`, {
    method: 'POST',
    token: userToken,
    body: {
      nonce: sess2.data.nonce,
      consentAcceptedAt: Date.now(),
      declaredAgeConfirmed18Plus: true,
      faceDetectionConfidence: 0.9,
      trackingConsistency: 0.9,
      temporalConsistency: 0.9,
      challengeResults: [],
      padResult: { padStatus: 'NOT_RUN', padModelLoaded: false },
      evidenceFrames: [{ challengeStage: 'BLINK_BOTH_EYES', capturedAt: Date.now(), base64: jpeg1 }],
    },
  });

  const missingReasonReject = await req(`/api/admin/verifications/${sess2.data.verificationId}/decision`, {
    method: 'POST',
    token: adminToken,
    body: {
      decision: 'reject',
      reason: 'Suspected replay',
      retentionAction: 'retain',
      retentionReason: '',
    },
  });
  assert.equal(missingReasonReject.status, 400);

  const retainReject = await req(`/api/admin/verifications/${sess2.data.verificationId}/decision`, {
    method: 'POST',
    token: adminToken,
    body: {
      decision: 'reject',
      reason: 'Suspected replay from secondary device',
      retentionAction: 'retain',
      retentionReason: 'Safety investigation case #104',
      retentionDays: 14,
      notifyUser: true,
    },
  });
  assert.equal(retainReject.status, 200);
  assert.equal(retainReject.data.evidenceLifecycle.action, 'retained_for_investigation');
  assert.equal(retainReject.data.decisionSummary.action, 'reject');
  assert.equal(retainReject.data.decisionSummary.comment, 'Suspected replay from secondary device');
});

test('3 free rewind limit, unread notifications clear, deleted user admin lookup, and RBAC hardening', async () => {
  await resetDbForTests();

  const auth = await loginOtpUser('ananya.sharma@gmail.com', true);
  const token = auth.session.token;
  const adminToken = await loginAdmin();

  // Pass & rewind 3 times -> 4th must return 402 FREE_REWIND_LIMIT_REACHED
  const disc = await req('/api/discover?maxDistanceKm=200&genderPreference=Everyone', { token });
  assert.equal(disc.status, 200);
  assert.ok(disc.data.profiles.length >= 1);
  const targetId = disc.data.profiles[0].id;

  for (let r = 0; r < 3; r++) {
    const pRes = await req('/api/discover/pass', {
      method: 'POST',
      token,
      body: { targetUserId: targetId },
    });
    assert.equal(pRes.status, 200);
    const rw = await req('/api/discover/rewind', { method: 'POST', token });
    assert.equal(rw.status, 200);
    assert.equal(rw.data.freeRewindsRemaining, 2 - r);
  }
  const pFinal = await req('/api/discover/pass', {
    method: 'POST',
    token,
    body: { targetUserId: targetId },
  });
  assert.equal(pFinal.status, 200);
  const rw4 = await req('/api/discover/rewind', { method: 'POST', token });
  assert.equal(rw4.status, 403);
  assert.equal(rw4.data.code, 'FREE_REWIND_LIMIT_REACHED');

  // Notifications mark-read resets unreadCount to 0
  const markRead = await req('/api/notifications/mark-read', { method: 'POST', token });
  assert.equal(markRead.status, 200);
  assert.equal(markRead.data.unreadCount, 0);
  const notifCheck = await req('/api/notifications', { token });
  assert.equal(notifCheck.status, 200);
  assert.equal(notifCheck.data.unreadCount, 0);

  // Admin badges & health respond quickly
  const [badges, health] = await Promise.all([
    req('/api/admin/badges', { token: adminToken }),
    req('/api/admin/health', { token: adminToken }),
  ]);
  assert.equal(badges.status, 200);
  assert.equal(typeof badges.data.pendingVerifications, 'number');
  assert.equal(typeof badges.data.openReports, 'number');
  assert.equal(health.status, 200);
  assert.ok(Array.isArray(health.data.checks));
  assert.ok(health.data.checks.some((c) => c.status === 'operational'));

  // User deletes their own account -> admin inspecting their profile sees clean deleted payload (never hangs/errors)
  const del = await req('/api/auth/account', { method: 'DELETE', token });
  assert.equal(del.status, 200);

  const deletedLookup = await req(`/api/admin/users/${auth.user.id}`, { token: adminToken });
  assert.equal(deletedLookup.status, 200);
  assert.equal(deletedLookup.data.deleted, true);

  // Deleted user's old JWT must no longer authenticate
  const staleMe = await req('/api/auth/me', { token });
  assert.equal(staleMe.status, 401);

  // Admin RBAC validates unknown roles
  const badRole = await req('/api/admin/roles', {
    method: 'POST',
    token: adminToken,
    body: {
      email: 'badrole@affordating.local',
      name: 'Invalid Role User',
      role: 'god_mode',
      password: 'Password!1234',
    },
  });
  assert.equal(badRole.status, 400);
});

test('Verification audit matrix: NOT_RUN, INFERENCE_FAILED, successful PAD, failed PAD, and FACE_DISAPPEARED warnings', async () => {
  await resetDbForTests();

  const userAuth = await loginOtpUser('pad_matrix_user@example.com', false);
  const userToken = userAuth.session.token;
  const adminToken = await loginAdmin();

  const makeChallengesDone = (challenges) =>
    challenges.map((c) => ({
      challengeId: c.id,
      type: c.type,
      completed: true,
      confirmingFrames: 3,
      durationMs: 520,
      peakMetric: 12,
    }));

  // 1. NOT_RUN: active challenges passed, PAD skipped -> never marked PASSED, confidenceScore stays null
  const sNotRun = await req('/api/verification/sessions', { method: 'POST', token: userToken });
  assert.equal(sNotRun.status, 201);
  const rNotRun = await req(`/api/verification/sessions/${sNotRun.data.verificationId}/submit`, {
    method: 'POST',
    token: userToken,
    body: {
      nonce: sNotRun.data.nonce,
      engine: 'mediapipe',
      consentAcceptedAt: Date.now(),
      declaredAgeConfirmed18Plus: true,
      faceDetectionConfidence: 0.96,
      trackingConsistency: 0.94,
      temporalConsistency: 0.91,
      challengeResults: makeChallengesDone(sNotRun.data.challenges),
      padResult: {
        padStatus: 'NOT_RUN',
        padModelLoaded: false,
        liveConfidence: 0.95, // must be stripped
      },
      evidenceFrames: [{ challengeStage: 'RETURN_TO_CENTER', capturedAt: Date.now(), base64: makeJpegBase64(0x31) }],
    },
  });
  assert.equal(rNotRun.status, 200);
  assert.equal(rNotRun.data.passivePadStatus, 'NOT_RUN');
  assert.equal(rNotRun.data.activeLivenessStatus, 'PASSED');
  assert.equal(rNotRun.data.accountVerificationStatus, 'PENDING_REVIEW');
  assert.equal(rNotRun.data.confidenceScore, null);
  assert.equal(typeof rNotRun.data.activeTrackingScore, 'number');

  // 2. INFERENCE_FAILED: model flag true but execution errored -> never marked PASSED, score stripped
  const sInfFail = await req('/api/verification/sessions', { method: 'POST', token: userToken });
  assert.equal(sInfFail.status, 201);
  const rInfFail = await req(`/api/verification/sessions/${sInfFail.data.verificationId}/submit`, {
    method: 'POST',
    token: userToken,
    body: {
      nonce: sInfFail.data.nonce,
      engine: 'mediapipe',
      consentAcceptedAt: Date.now(),
      declaredAgeConfirmed18Plus: true,
      faceDetectionConfidence: 0.92,
      trackingConsistency: 0.9,
      temporalConsistency: 0.89,
      challengeResults: makeChallengesDone(sInfFail.data.challenges),
      padResult: {
        padStatus: 'INFERENCE_FAILED',
        padModelLoaded: true,
        liveConfidence: 0.92,
      },
      evidenceFrames: [{ challengeStage: 'RETURN_TO_CENTER', capturedAt: Date.now(), base64: makeJpegBase64(0x32) }],
    },
  });
  assert.equal(rInfFail.status, 200);
  assert.equal(rInfFail.data.passivePadStatus, 'INFERENCE_FAILED');
  assert.equal(rInfFail.data.accountVerificationStatus, 'PENDING_REVIEW');
  assert.equal(rInfFail.data.confidenceScore, null);
  assert.equal(rInfFail.data.riskLevel, 'MANUAL_REVIEW_REQUIRED');

  // 3. Repeated FACE_DISAPPEARED (excessive >= 8) -> RETRY_REQUIRED + explicit captureQualityWarnings
  const sDrop = await req('/api/verification/sessions', { method: 'POST', token: userToken });
  assert.equal(sDrop.status, 201);
  const rDrop = await req(`/api/verification/sessions/${sDrop.data.verificationId}/submit`, {
    method: 'POST',
    token: userToken,
    body: {
      nonce: sDrop.data.nonce,
      engine: 'mediapipe',
      consentAcceptedAt: Date.now(),
      declaredAgeConfirmed18Plus: true,
      faceDetectionConfidence: 0.9,
      trackingConsistency: 0.65,
      temporalConsistency: 0.8,
      faceDisappearedCount: 9,
      interruptionEvents: ['FACE_DISAPPEARED', 'FACE_DISAPPEARED', 'FACE_DISAPPEARED'],
      challengeResults: makeChallengesDone(sDrop.data.challenges),
      padResult: { padStatus: 'MODEL_UNAVAILABLE', padModelLoaded: false },
      evidenceFrames: [],
    },
  });
  assert.equal(rDrop.status, 200);
  assert.equal(rDrop.data.status, 'RETRY_REQUIRED');
  assert.equal(rDrop.data.accountVerificationStatus, 'REVERIFICATION_REQUIRED');
  assert.equal(rDrop.data.activeLivenessStatus, 'INCOMPLETE_OR_INTERRUPTED');
  const dDrop = await req(`/api/admin/verifications/${sDrop.data.verificationId}`, { token: adminToken });
  assert.equal(dDrop.status, 200);
  assert.ok(
    dDrop.data.record.captureQualityWarnings.some(
      (w) => w.code === 'REPEATED_FACE_DISAPPEARED' && w.count === 9,
    ),
  );

  // Retry resets separated statuses back to UNVERIFIED / NOT_STARTED / NOT_RUN
  const rRetry = await req(`/api/verification/sessions/${sDrop.data.verificationId}/retry`, {
    method: 'POST',
    token: userToken,
  });
  assert.equal(rRetry.status, 200);
  const sRetryStatus = await req(`/api/verification/sessions/${sDrop.data.verificationId}/status`, {
    token: userToken,
  });
  assert.equal(sRetryStatus.status, 200);
  assert.equal(sRetryStatus.data.accountVerificationStatus, 'UNVERIFIED');
  assert.equal(sRetryStatus.data.activeLivenessStatus, 'NOT_STARTED');
  assert.equal(sRetryStatus.data.passivePadStatus, 'NOT_RUN');

  // 4. Failed PAD (MODEL_AVAILABLE, liveConfidence < 0.45) -> FAILED / REJECTED
  const sPadFail = await req('/api/verification/sessions', { method: 'POST', token: userToken });
  assert.equal(sPadFail.status, 201);
  const rPadFail = await req(`/api/verification/sessions/${sPadFail.data.verificationId}/submit`, {
    method: 'POST',
    token: userToken,
    body: {
      nonce: sPadFail.data.nonce,
      engine: 'mediapipe',
      consentAcceptedAt: Date.now(),
      declaredAgeConfirmed18Plus: true,
      faceDetectionConfidence: 0.94,
      trackingConsistency: 0.91,
      temporalConsistency: 0.9,
      challengeResults: makeChallengesDone(sPadFail.data.challenges),
      padResult: {
        padStatus: 'MODEL_AVAILABLE',
        padModelLoaded: true,
        padModelName: 'MiniFASNetV2 INT8',
        liveConfidence: 0.18,
        spoofProbability: 0.82,
        inferenceLatencyMs: 24,
        suspiciousIndicators: [],
      },
      evidenceFrames: [{ challengeStage: 'RETURN_TO_CENTER', capturedAt: Date.now(), base64: makeJpegBase64(0x33) }],
    },
  });
  assert.equal(rPadFail.status, 200);
  assert.equal(rPadFail.data.status, 'FAILED');
  assert.equal(rPadFail.data.accountVerificationStatus, 'REJECTED');
  assert.equal(rPadFail.data.passivePadStatus, 'FAILED');
  assert.equal(rPadFail.data.riskLevel, 'HIGH_RISK');
  assert.equal(rPadFail.data.user.isVerified, false);

  // 5. Successful PAD (MODEL_AVAILABLE, liveConfidence >= 0.78, zero risk indicators) -> PASSED & VERIFIED
  const sPadPass = await req('/api/verification/sessions', { method: 'POST', token: userToken });
  assert.equal(sPadPass.status, 201);
  const rPadPass = await req(`/api/verification/sessions/${sPadPass.data.verificationId}/submit`, {
    method: 'POST',
    token: userToken,
    body: {
      nonce: sPadPass.data.nonce,
      engine: 'mediapipe',
      consentAcceptedAt: Date.now(),
      declaredAgeConfirmed18Plus: true,
      faceDetectionConfidence: 0.97,
      trackingConsistency: 0.96,
      temporalConsistency: 0.95,
      challengeResults: makeChallengesDone(sPadPass.data.challenges),
      padResult: {
        padStatus: 'MODEL_AVAILABLE',
        padModelLoaded: true,
        padModelName: 'MiniFASNetV2 INT8',
        liveConfidence: 0.92,
        spoofProbability: 0.08,
        inferenceLatencyMs: 19,
        suspiciousIndicators: [],
      },
      evidenceFrames: [{ challengeStage: 'RETURN_TO_CENTER', capturedAt: Date.now(), base64: makeJpegBase64(0x34) }],
    },
  });
  assert.equal(rPadPass.status, 200);
  assert.equal(rPadPass.data.status, 'VERIFIED');
  assert.equal(rPadPass.data.accountVerificationStatus, 'VERIFIED');
  assert.equal(rPadPass.data.activeLivenessStatus, 'PASSED');
  assert.equal(rPadPass.data.passivePadStatus, 'PASSED');
  assert.equal(rPadPass.data.adminDecisionStatus, 'AUTO_APPROVED');
  assert.equal(rPadPass.data.decisionSource, 'AUTOMATED_PIPELINE');
  assert.equal(typeof rPadPass.data.confidenceScore, 'number');
  assert.equal(rPadPass.data.confidenceBreakdown?.mode, 'COMBINED_LIVENESS_AND_PAD');
  assert.equal(rPadPass.data.user.isVerified, true);
});

test('Unverified messaging gate, Discover gender filter, Hangout 1.5-month & host interest, and real-time seed data toggle', async () => {
  await resetDbForTests();

  const auth = await loginOtpUser('unverified_tester@example.com', false);
  const token = auth.session.token;
  const adminToken = await loginAdmin();

  // Complete step 1 & 2, submit step 3 -> onboardingStage becomes 'complete', isVerified stays false
  await req('/api/profile/me', {
    method: 'PATCH',
    token,
    body: {
      photos: ['https://example.com/1.jpg', 'https://example.com/2.jpg'],
      firstName: 'Riya',
      username: 'riya_unverif',
      dateOfBirth: '05/08/1999',
      city: 'Chandigarh',
      gender: 'Woman',
      bio: 'Testing verification gating',
      openTo: ['Dating'],
      height: '5\'5"',
      onboardingStage: 3,
    },
  });

  const sessUnverif = await req('/api/verification/sessions', { method: 'POST', token });
  await req(`/api/verification/sessions/${sessUnverif.data.verificationId}/submit`, {
    method: 'POST',
    token,
    body: {
      nonce: sessUnverif.data.nonce,
      engine: 'mediapipe',
      consentAcceptedAt: Date.now(),
      declaredAgeConfirmed18Plus: true,
      faceDetectionConfidence: 0.96,
      trackingConsistency: 0.94,
      temporalConsistency: 0.93,
      challengeResults: sessUnverif.data.challenges.map((c) => ({
        challengeId: c.id,
        type: c.type,
        completed: true,
        confirmingFrames: 3,
        durationMs: 550,
        peakMetric: 12,
      })),
      padResult: { padStatus: 'MODEL_UNAVAILABLE', padModelLoaded: false },
      evidenceFrames: [{ challengeStage: 'RETURN_TO_CENTER', capturedAt: Date.now(), base64: makeJpegBase64(0x41) }],
    },
  });

  // Returning user /auth/me must stay 'complete' (never loop back to step 1/2/3)
  const meCheck = await req('/api/auth/me', { token });
  assert.equal(meCheck.status, 200);
  assert.equal(meCheck.data.onboardingStage, 'complete');

  // Unverified user CAN browse Discover with case-insensitive filter ('women' / 'men') & like/pass/rewind
  const womenDisc = await req('/api/discover?maxDistanceKm=100&genderPreference=women', { token });
  assert.equal(womenDisc.status, 200);
  assert.ok(womenDisc.data.profiles.length >= 1);

  const menDisc = await req('/api/discover?maxDistanceKm=100&genderPreference=men', { token });
  assert.equal(menDisc.status, 200);
  assert.ok(menDisc.data.profiles.length >= 1);
  const targetUserId = menDisc.data.profiles[0].id;

  const passRes = await req('/api/discover/pass', { method: 'POST', token, body: { targetUserId } });
  assert.equal(passRes.status, 200);
  const rewindRes = await req('/api/discover/rewind', { method: 'POST', token });
  assert.equal(rewindRes.status, 200);
  const likeRes = await req('/api/discover/like', { method: 'POST', token, body: { targetUserId } });
  assert.equal(likeRes.status, 200);

  // Unverified user CANNOT open conversations or message anyone (403 VERIFICATION_REQUIRED)
  const openBlocked = await req('/api/messages/conversations/open', {
    method: 'POST',
    token,
    body: { targetUserId },
  });
  assert.equal(openBlocked.status, 403);
  assert.equal(openBlocked.data.code, 'VERIFICATION_REQUIRED');

  // Hangouts: host is NOT auto-interested, past or > 45 days rejected
  const pastRes = await req('/api/explore/hangouts', {
    method: 'POST',
    token,
    body: {
      title: 'Past Coffee',
      description: 'Should fail',
      location: 'Sector 17',
      dateLabel: '01/01/2020',
      timeLabel: '10:00 AM',
      eventTimestamp: Date.now() - 60000,
    },
  });
  assert.equal(pastRes.status, 400);

  const tooFarRes = await req('/api/explore/hangouts', {
    method: 'POST',
    token,
    body: {
      title: 'Too Far Coffee',
      description: 'Should fail',
      location: 'Sector 17',
      dateLabel: '01/01/2030',
      timeLabel: '10:00 AM',
      eventTimestamp: Date.now() + 60 * 24 * 3600 * 1000,
    },
  });
  assert.equal(tooFarRes.status, 400);

  const validHangout = await req('/api/explore/hangouts', {
    method: 'POST',
    token,
    body: {
      title: 'Sector 17 Walk',
      description: 'Evening walk',
      location: 'Sector 17',
      dateLabel: '12/15/2026',
      timeLabel: '06:00 PM',
      eventTimestamp: Date.now() + 2 * 24 * 3600 * 1000,
    },
  });
  assert.equal(validHangout.status, 201);
  assert.equal(validHangout.data.hangout.interestedCount, 0);
  assert.equal(validHangout.data.hangout.isInterested, false);

  const selfInterest = await req(`/api/explore/hangouts/${validHangout.data.hangout.id}/interest`, {
    method: 'POST',
    token,
  });
  assert.equal(selfInterest.status, 400);

  // Admin real-time seed data toggle hides seed profiles cleanly
  const hideSeed = await req('/api/admin/config', {
    method: 'PATCH',
    token: adminToken,
    body: { patch: { showSeedData: false }, reason: 'Hide demo seed profiles' },
  });
  assert.equal(hideSeed.status, 200);
  const afterHideDisc = await req('/api/discover?maxDistanceKm=100&genderPreference=Everyone', { token });
  assert.equal(afterHideDisc.status, 200);
  assert.equal(afterHideDisc.data.profiles.length, 0);
});
