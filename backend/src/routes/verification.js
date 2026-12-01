const crypto = require('node:crypto');
const express = require('express');
const { getStore } = require('../db');
const { requireAuth } = require('../auth');
const { checkRateLimit } = require('../services/redis');
const { toPublicUser } = require('../serializers');
const { emitToUser } = require('../realtime');
const { asyncHandler } = require('../asyncHandler');

const router = express.Router();

const SESSION_TTL_MS = 5 * 60 * 1000;
const MAX_RETRIES = 5;

const DEFAULT_FACE_LANDMARKER_URL =
  process.env.MEDIAPIPE_FACE_LANDMARKER_URL ||
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

const CHALLENGE_POOL = [
  { type: 'BLINK_BOTH_EYES', label: 'Blink both eyes naturally twice', holdMs: 800 },
  { type: 'TURN_HEAD_LEFT', label: 'Slowly turn your head left', holdMs: 900 },
  { type: 'TURN_HEAD_RIGHT', label: 'Slowly turn your head right', holdMs: 900 },
  { type: 'LOOK_UP', label: 'Tilt your chin slightly up', holdMs: 800 },
  { type: 'LOOK_DOWN', label: 'Look slightly downward', holdMs: 800 },
  { type: 'HOLD_NATURAL', label: 'Hold steady facing straight ahead', holdMs: 1200 },
];

function generateRandomizedChallenges() {
  const shuffled = [...CHALLENGE_POOL];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const picked = shuffled.slice(0, 3);
  const seq = [
    ...picked,
    { type: 'RETURN_CENTER', label: 'Return your face to center', holdMs: 700 },
  ];
  return seq.map((item, idx) => ({
    id: `chg_${idx + 1}_${crypto.randomBytes(4).toString('hex')}`,
    ...item,
  }));
}

async function audit(store, { verificationId, userId, action, reason = '', metadata = {} }) {
  await store.appendVerificationAuditLog({
    id: `audit_${crypto.randomUUID().slice(0, 10)}`,
    verificationId,
    userId,
    actorId: userId,
    actorRole: 'user',
    action,
    reason,
    metadata,
    createdAt: Date.now(),
  });
}

router.get(
  '/config',
  requireAuth,
  (_req, res) => {
    res.json({
      faceLandmarkerModelUrl: DEFAULT_FACE_LANDMARKER_URL,
      padModelUrl: process.env.PAD_TFLITE_MODEL_URL || null,
      sessionTtlMs: SESSION_TTL_MS,
      maxRetries: MAX_RETRIES,
      privacyDisclosure: {
        onDeviceOnly: true,
        continuousFootageUploaded: false,
        rawBiometricsStored: false,
        adminMetadataShared:
          'Administrators see verification status, passive PAD confidence, risk indicators, challenge completion metadata, retry count, and timestamps—never continuous video or biometric templates.',
      },
    });
  },
);

router.post(
  '/sessions',
  requireAuth,
  asyncHandler(async (req, res) => {
    const rate = await checkRateLimit(`verif_create:${req.user.id}`, 15, 3600);
    if (!rate.allowed) {
      return res.status(429).json({
        error: 'Too many verification attempts. Please wait before trying again.',
      });
    }

    const now = Date.now();
    const verificationId = `verif_${crypto.randomUUID().slice(0, 12)}`;
    const nonce = crypto.randomBytes(24).toString('hex');
    const challenges = generateRandomizedChallenges();

    const sessionRecord = {
      id: verificationId,
      userId: req.user.id,
      nonce,
      status: 'FACE_DETECTION',
      challenges,
      activeChallengeResults: [],
      padResult: null,
      confidenceScore: 0,
      riskIndicators: [],
      suspiciousIndicators: [],
      failedReason: null,
      retryCount: 0,
      manualReviewStatus: 'none',
      nonceConsumed: false,
      expiresAt: now + SESSION_TTL_MS,
      createdAt: now,
      updatedAt: now,
    };

    const store = getStore();
    await store.saveVerificationSession(sessionRecord);
    await audit(store, {
      verificationId,
      userId: req.user.id,
      action: 'SESSION_CREATED',
      metadata: {
        challengeTypes: challenges.map((c) => c.type),
        expiresAt: sessionRecord.expiresAt,
      },
    });

    res.status(201).json({
      verificationId,
      nonce,
      expiresAt: sessionRecord.expiresAt,
      challenges,
      retryCount: 0,
      maxRetries: MAX_RETRIES,
    });
  }),
);

router.post(
  '/sessions/:id/retry',
  requireAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const record = await store.getVerificationSession(req.params.id);
    if (!record || record.userId !== req.user.id) {
      return res.status(404).json({ error: 'Verification session not found.' });
    }
    if (record.retryCount >= MAX_RETRIES) {
      return res.status(429).json({
        error: 'Maximum retries reached for this session. Submitted for manual review.',
      });
    }

    const nextRetry = record.retryCount + 1;
    const nextNonce = crypto.randomBytes(24).toString('hex');
    const challenges = generateRandomizedChallenges();
    const now = Date.now();

    const updated = await store.saveVerificationSession({
      ...record,
      nonce: nextNonce,
      nonceConsumed: false,
      status: 'FACE_DETECTION',
      challenges,
      retryCount: nextRetry,
      failedReason: null,
      expiresAt: now + SESSION_TTL_MS,
      updatedAt: now,
    });

    await audit(store, {
      verificationId: updated.id,
      userId: req.user.id,
      action: 'SESSION_RETRY_ISSUED',
      metadata: { retryCount: nextRetry },
    });

    res.json({
      verificationId: updated.id,
      nonce: updated.nonce,
      expiresAt: updated.expiresAt,
      challenges: updated.challenges,
      retryCount: updated.retryCount,
      maxRetries: MAX_RETRIES,
    });
  }),
);

router.post(
  '/sessions/:id/submit',
  requireAuth,
  asyncHandler(async (req, res) => {
    const rate = await checkRateLimit(`verif_submit:${req.user.id}`, 25, 3600);
    if (!rate.allowed) {
      return res.status(429).json({ error: 'Verification submission rate limit exceeded.' });
    }

    const store = getStore();
    const record = await store.getVerificationSession(req.params.id);
    if (!record || record.userId !== req.user.id) {
      return res.status(404).json({ error: 'Verification session not found.' });
    }

    const body = req.body || {};
    const now = Date.now();

    if (record.expiresAt < now) {
      await audit(store, {
        verificationId: record.id,
        userId: req.user.id,
        action: 'SESSION_EXPIRED_REJECTED',
      });
      return res.status(400).json({
        error: 'Verification session expired. Start a fresh check.',
        status: 'RETRY_REQUIRED',
      });
    }

    if (record.nonceConsumed) {
      const updatedReplay = await store.saveVerificationSession({
        ...record,
        status: 'FAILED',
        failedReason: 'Replay attack suspected: verification nonce already consumed.',
        suspiciousIndicators: [
          ...(record.suspiciousIndicators || []),
          'REPLAY_NONCE_CONSUMED',
        ],
        updatedAt: now,
      });
      await audit(store, {
        verificationId: record.id,
        userId: req.user.id,
        action: 'REPLAY_ATTACK_BLOCKED',
      });
      return res.status(409).json({
        error: updatedReplay.failedReason,
        status: updatedReplay.status,
      });
    }

    if (
      !body.nonce ||
      typeof body.nonce !== 'string' ||
      body.nonce.length !== record.nonce.length ||
      !crypto.timingSafeEqual(Buffer.from(body.nonce), Buffer.from(record.nonce))
    ) {
      await audit(store, {
        verificationId: record.id,
        userId: req.user.id,
        action: 'INVALID_NONCE_REJECTED',
      });
      return res.status(403).json({
        error: 'Invalid verification nonce.',
        status: 'FAILED',
      });
    }

    if (!body.consentAcceptedAt) {
      return res.status(400).json({
        error: 'Explicit camera verification consent is required.',
      });
    }

    const declaredAge = Number(req.user.age || 0);
    const challengeResults = Array.isArray(body.challengeResults)
      ? body.challengeResults
      : [];
    const padResult = body.padResult && typeof body.padResult === 'object'
      ? body.padResult
      : { padModelLoaded: false, liveConfidence: 0, spoofProbability: 1, suspiciousIndicators: ['MISSING_PAD'] };

    const suspiciousIndicators = new Set([
      ...(Array.isArray(body.suspiciousIndicators) ? body.suspiciousIndicators : []),
      ...(Array.isArray(padResult.suspiciousIndicators) ? padResult.suspiciousIndicators : []),
    ]);
    const riskIndicators = [];

    // Validate every server-issued challenge was actually completed with multi-frame evidence
    let completedCount = 0;
    for (const expected of record.challenges) {
      const submitted = challengeResults.find(
        (c) => c.challengeId === expected.id && c.type === expected.type,
      );
      if (submitted && submitted.completed && Number(submitted.confirmingFrames || 0) >= 2) {
        completedCount += 1;
      }
    }

    const allChallengesPassed = completedCount === record.challenges.length;
    const faceConf = Number(body.faceDetectionConfidence || 0);
    const trackCons = Number(body.trackingConsistency || 0);
    const tempCons = Number(body.temporalConsistency || 0);
    const liveConfidence = Number(padResult.liveConfidence || 0);
    const padModelLoaded = Boolean(padResult.padModelLoaded);

    if (suspiciousIndicators.has('STATIC_OR_FROZEN_FRAME_PRESENTATION')) {
      riskIndicators.push('STATIC_OR_FROZEN_FRAME');
    }
    if (suspiciousIndicators.has('HIGH_SCREEN_GLARE_SPECULAR')) {
      riskIndicators.push('POSSIBLE_SCREEN_REPLAY');
    }
    if (suspiciousIndicators.has('LOW_3D_DEPTH_PARALLAX')) {
      riskIndicators.push('FLAT_2D_SURFACE_SUSPECTED');
    }
    if (!padModelLoaded) {
      riskIndicators.push('PAD_WEIGHTS_NOT_DEPLOYED_ON_DEVICE');
    }
    if (declaredAge < 18) {
      riskIndicators.push('DECLARED_AGE_BELOW_18');
    }

    const combinedConfidence = Math.round(
      (0.2 * faceConf +
        0.2 * trackCons +
        0.25 * (allChallengesPassed ? 1 : completedCount / Math.max(1, record.challenges.length)) +
        0.25 * liveConfidence +
        0.1 * tempCons) *
        1000,
    ) / 1000;

    let finalStatus = 'MANUAL_REVIEW';
    let manualReviewStatus = 'pending';
    let failedReason = null;

    if (declaredAge < 18) {
      finalStatus = 'FAILED';
      manualReviewStatus = 'rejected';
      failedReason = 'Eligibility requires declared age of 18 or older.';
    } else if (!allChallengesPassed || faceConf < 0.6 || tempCons < 0.45) {
      finalStatus = 'RETRY_REQUIRED';
      manualReviewStatus = 'none';
      failedReason =
        'Active liveness challenges were incomplete or tracking was interrupted.';
    } else if (
      riskIndicators.includes('STATIC_OR_FROZEN_FRAME') ||
      (padModelLoaded && liveConfidence < 0.45)
    ) {
      finalStatus = 'FAILED';
      manualReviewStatus = 'pending';
      failedReason = 'Presentation attack suspected during liveness verification.';
    } else if (padModelLoaded && liveConfidence >= 0.78 && riskIndicators.length === 0) {
      finalStatus = 'VERIFIED';
      manualReviewStatus = 'auto_approved';
    } else {
      finalStatus = 'MANUAL_REVIEW';
      manualReviewStatus = 'pending';
      failedReason = padModelLoaded
        ? 'Borderline passive liveness confidence queued for review.'
        : 'Queued for verification review (calibrated on-device TFLite PAD model artifact not active).';
    }

    const updatedRecord = await store.saveVerificationSession({
      ...record,
      nonceConsumed: true,
      status: finalStatus,
      activeChallengeResults: challengeResults,
      padResult,
      confidenceScore: combinedConfidence,
      riskIndicators,
      suspiciousIndicators: Array.from(suspiciousIndicators),
      failedReason,
      manualReviewStatus,
      updatedAt: now,
    });

    let updatedUser = req.user;
    if (finalStatus === 'VERIFIED') {
      const nextStage = req.user.onboardingStage === 3 ? 'complete' : req.user.onboardingStage;
      updatedUser = await store.updateUser(req.user.id, {
        isVerified: true,
        onboardingStage: nextStage,
      });
    }

    await audit(store, {
      verificationId: updatedRecord.id,
      userId: req.user.id,
      action: `DECISION_${finalStatus}`,
      reason: failedReason || 'Multi-layer verification evaluated',
      metadata: {
        confidenceScore: combinedConfidence,
        padModelLoaded,
        liveConfidence,
        riskIndicators,
      },
    });

    emitToUser(req.user.id, 'verification:updated', {
      verificationId: updatedRecord.id,
      status: finalStatus,
      manualReviewStatus,
    });

    res.json({
      verificationId: updatedRecord.id,
      status: finalStatus,
      manualReviewStatus,
      failedReason,
      confidenceScore: combinedConfidence,
      retryCount: updatedRecord.retryCount,
      maxRetries: MAX_RETRIES,
      user: toPublicUser(updatedUser, updatedUser.id, req),
      onboardingStage: updatedUser.onboardingStage,
    });
  }),
);

router.get(
  '/sessions/:id/status',
  requireAuth,
  asyncHandler(async (req, res) => {
    const store = getStore();
    const record = await store.getVerificationSession(req.params.id);
    if (!record || record.userId !== req.user.id) {
      return res.status(404).json({ error: 'Verification session not found.' });
    }
    res.json({
      verificationId: record.id,
      status: record.status,
      manualReviewStatus: record.manualReviewStatus,
      failedReason: record.failedReason,
      retryCount: record.retryCount,
      maxRetries: MAX_RETRIES,
      expiresAt: record.expiresAt,
      isVerified: Boolean(req.user.isVerified),
    });
  }),
);

module.exports = router;
