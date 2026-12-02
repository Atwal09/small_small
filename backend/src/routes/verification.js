const crypto = require('node:crypto');
const express = require('express');
const { getStore } = require('../db');
const { requireAuth } = require('../auth');
const { toPublicUser } = require('../serializers');
const { emitToUser, emitToAdmins } = require('../realtime');
const { checkRateLimit } = require('../services/redis');
const { storeEncryptedFrame } = require('../services/evidenceVault');
const { asyncHandler } = require('../asyncHandler');

const router = express.Router();

const SESSION_TTL_MS = 5 * 60 * 1000;
const MAX_RETRIES = 5;

const DEFAULT_FACE_LANDMARKER_URL =
  process.env.MEDIAPIPE_FACE_LANDMARKER_URL ||
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

const CHALLENGE_POOL = [
  { type: 'BLINK_BOTH_EYES', label: 'Blink both eyes naturally', holdMs: 600 },
  { type: 'TURN_HEAD_LEFT', label: 'Slowly turn your head left', holdMs: 700 },
  { type: 'TURN_HEAD_RIGHT', label: 'Slowly turn your head right', holdMs: 700 },
  { type: 'LOOK_UP', label: 'Tilt your chin slightly up', holdMs: 650 },
  { type: 'LOOK_DOWN', label: 'Look slightly downward', holdMs: 650 },
  { type: 'HOLD_NATURAL', label: 'Hold steady facing straight ahead', holdMs: 800 },
];

const RISK_EXPLANATIONS = {
  STATIC_OR_FROZEN_FRAME:
    'Facial motion variance across frames was unusually static, consistent with a still photograph or frozen frame.',
  POSSIBLE_SCREEN_REPLAY:
    'Detected high specular glare or low luminance dynamic range typical of recapturing a screen.',
  FLAT_2D_SURFACE_SUSPECTED:
    'Measured 3D depth parallax during head motion was consistent with a flat 2D print or surface.',
  DECLARED_AGE_BELOW_18:
    'Account declared date of birth does not meet the mandatory 18+ eligibility requirement.',
  PAD_SCORE_LOW:
    'Calibrated passive anti-spoofing model scored the presentation below the live-person threshold.',
  PAD_INFERENCE_FAILED:
    'On-device passive anti-spoofing model failed to execute cleanly; queued for manual verification review.',
  LOW_TRACKING_CONSISTENCY:
    'Face tracking was interrupted repeatedly or obscured across challenge stages.',
};

function generateRandomizedChallenges() {
  const shuffled = [...CHALLENGE_POOL];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const picked = shuffled.slice(0, 3);
  const seq = [
    ...picked,
    { type: 'RETURN_CENTER', label: 'Return your face to center', holdMs: 600 },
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
      evidenceFrameCount: 3,
      privacyDisclosure: {
        onDeviceOnly: true,
        continuousFootageUploaded: false,
        rawBiometricsStored: false,
        temporaryEvidenceFrames: 3,
        encryptedAtRest: true,
        autoDeletedOnApproval: true,
        retentionOnRejection:
          'Upon rejection, an authorized safety reviewer either deletes all 3 frames immediately or retains them in encrypted private storage for a time-limited safety investigation.',
        adminMetadataShared:
          'Authorized reviewers see active challenge results, passive PAD status, calibrated risk classification, telemetry summary, timestamps, and 3 temporary encrypted evidence frames (automatically purged upon approval).',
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
      padResult: {
        padStatus: 'NOT_RUN',
        padModelLoaded: false,
        liveConfidence: null,
        spoofProbability: null,
        suspiciousIndicators: [],
        riskLevel: 'MANUAL_REVIEW_REQUIRED',
      },
      confidenceScore: 0,
      riskIndicators: [],
      suspiciousIndicators: [],
      evidenceFrames: [],
      telemetrySummary: null,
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

    const rawPad = body.padResult && typeof body.padResult === 'object' ? body.padResult : {};
    const validStatuses = ['MODEL_AVAILABLE', 'MODEL_UNAVAILABLE', 'NOT_RUN', 'INFERENCE_FAILED'];
    const inferredPadStatus = validStatuses.includes(rawPad.padStatus)
      ? rawPad.padStatus
      : rawPad.padModelLoaded
        ? 'MODEL_AVAILABLE'
        : 'MODEL_UNAVAILABLE';
    const padModelExecuted =
      inferredPadStatus === 'MODEL_AVAILABLE' && Boolean(rawPad.padModelLoaded);

    // Strictly never store or compute fake live/spoof scores if the PAD model wasn't loaded & executed
    const padLiveConfidence =
      padModelExecuted && typeof rawPad.liveConfidence === 'number'
        ? Math.max(0, Math.min(1, Number(rawPad.liveConfidence)))
        : null;
    const padSpoofProbability =
      padModelExecuted && typeof rawPad.spoofProbability === 'number'
        ? Math.max(0, Math.min(1, Number(rawPad.spoofProbability)))
        : null;

    const suspiciousIndicators = new Set([
      ...(Array.isArray(body.suspiciousIndicators) ? body.suspiciousIndicators : []),
      ...(Array.isArray(rawPad.suspiciousIndicators) ? rawPad.suspiciousIndicators : []),
    ]);

    let completedCount = 0;
    for (const expected of record.challenges) {
      const submitted = challengeResults.find(
        (c) => c.challengeId === expected.id && c.type === expected.type,
      );
      if (submitted && submitted.completed && Number(submitted.confirmingFrames || 0) >= 2) {
        completedCount += 1;
      }
    }

    const allChallengesPassed =
      record.challenges.length > 0 && completedCount === record.challenges.length;
    const faceConf = Math.max(0, Math.min(1, Number(body.faceDetectionConfidence || 0)));
    const trackCons = Math.max(0, Math.min(1, Number(body.trackingConsistency || 0)));
    const tempCons = Math.max(0, Math.min(1, Number(body.temporalConsistency || 0)));

    const riskIndicators = [];
    if (suspiciousIndicators.has('STATIC_OR_FROZEN_FRAME_PRESENTATION')) {
      riskIndicators.push('STATIC_OR_FROZEN_FRAME');
    }
    if (suspiciousIndicators.has('HIGH_SCREEN_GLARE_SPECULAR')) {
      riskIndicators.push('POSSIBLE_SCREEN_REPLAY');
    }
    if (suspiciousIndicators.has('LOW_3D_DEPTH_PARALLAX')) {
      riskIndicators.push('FLAT_2D_SURFACE_SUSPECTED');
    }
    if (padModelExecuted && padLiveConfidence !== null && padLiveConfidence < 0.45) {
      riskIndicators.push('PAD_SCORE_LOW');
    }
    if (declaredAge < 18) {
      riskIndicators.push('DECLARED_AGE_BELOW_18');
    }

    // Store up to 3 encrypted temporary evidence frames
    const rawFrames = Array.isArray(body.evidenceFrames) ? body.evidenceFrames.slice(0, 3) : [];
    const storedFrameMeta = [];
    for (const frame of rawFrames) {
      if (!frame || typeof frame.base64 !== 'string') continue;
      try {
        const meta = await storeEncryptedFrame({
          verificationId: record.id,
          userId: req.user.id,
          challengeStage: frame.challengeStage || 'ACTIVE_CHALLENGE',
          capturedAt: frame.capturedAt || now,
          base64: frame.base64,
          qualityScore: frame.qualityScore || faceConf,
        });
        storedFrameMeta.push(meta);
      } catch (err) {
        console.warn('[Verification] Skipping malformed evidence frame:', err.message);
      }
    }

    if (storedFrameMeta.length > 0) {
      await audit(store, {
        verificationId: record.id,
        userId: req.user.id,
        action: 'EVIDENCE_FRAMES_CAPTURED',
        reason: `Captured ${storedFrameMeta.length} encrypted temporary evidence frames.`,
        metadata: {
          frameIds: storedFrameMeta.map((f) => f.id),
          stages: storedFrameMeta.map((f) => f.challengeStage),
        },
      });
    }

    // Classify understandable risk level without conflating missing PAD weights or mild lighting with fraud
    let riskLevel = 'MANUAL_REVIEW_REQUIRED';
    if (
      declaredAge < 18 ||
      riskIndicators.includes('STATIC_OR_FROZEN_FRAME') ||
      riskIndicators.includes('PAD_SCORE_LOW')
    ) {
      riskLevel = 'HIGH_RISK';
    } else if (riskIndicators.includes('POSSIBLE_SCREEN_REPLAY') || riskIndicators.includes('FLAT_2D_SURFACE_SUSPECTED')) {
      riskLevel = 'MEDIUM_RISK';
    } else if (!padModelExecuted) {
      riskLevel = inferredPadStatus === 'INFERENCE_FAILED' ? 'MANUAL_REVIEW_REQUIRED' : 'MODEL_UNAVAILABLE';
    } else if (padLiveConfidence !== null && padLiveConfidence >= 0.78 && riskIndicators.length === 0) {
      riskLevel = 'LOW_RISK';
    }

    const riskReasons = riskIndicators.map((code) => ({
      code,
      explanation: RISK_EXPLANATIONS[code] || code,
    }));

    const padResultToStore = {
      padStatus: inferredPadStatus,
      padModelLoaded: padModelExecuted,
      padModelName: rawPad.padModelName || null,
      padModelLicense: rawPad.padModelLicense || null,
      padCertifiedStandard: rawPad.padCertifiedStandard || null,
      liveConfidence: padLiveConfidence,
      spoofProbability: padSpoofProbability,
      opticalScore: typeof rawPad.opticalScore === 'number' ? rawPad.opticalScore : null,
      temporalDepthScore:
        typeof rawPad.temporalDepthScore === 'number' ? rawPad.temporalDepthScore : null,
      inferenceLatencyMs:
        typeof rawPad.inferenceLatencyMs === 'number' ? rawPad.inferenceLatencyMs : null,
      suspiciousIndicators: Array.from(suspiciousIndicators),
      riskLevel,
      riskReasons,
    };

    const telemetrySummary = {
      engine: body.engine === 'mediapipe' ? 'mediapipe' : 'mlkit',
      faceDetectionConfidence: faceConf,
      trackingConsistency: trackCons,
      temporalConsistency: tempCons,
      interruptionEvents: Array.isArray(body.interruptionEvents)
        ? body.interruptionEvents.slice(0, 20)
        : [],
      consentAcceptedAt: Number(body.consentAcceptedAt),
      evidenceFrameCount: storedFrameMeta.length,
    };

    // Confidence score reflects only executed models (no fake PAD confidence mixed in when PAD unavailable)
    const combinedConfidence = padModelExecuted && padLiveConfidence !== null
      ? Math.round(
          (0.2 * faceConf +
            0.2 * trackCons +
            0.25 * (allChallengesPassed ? 1 : completedCount / Math.max(1, record.challenges.length)) +
            0.25 * padLiveConfidence +
            0.1 * tempCons) *
            1000,
        ) / 1000
      : Math.round(
          (0.35 * faceConf +
            0.3 * trackCons +
            0.35 * (allChallengesPassed ? 1 : completedCount / Math.max(1, record.challenges.length))) *
            1000,
        ) / 1000;

    let finalStatus = 'MANUAL_REVIEW';
    let manualReviewStatus = 'pending';
    let failedReason = null;

    if (declaredAge < 18) {
      finalStatus = 'FAILED';
      manualReviewStatus = 'rejected';
      failedReason = 'Eligibility requires declared age of 18 or older.';
    } else if (!allChallengesPassed || faceConf < 0.55 || tempCons < 0.4) {
      finalStatus = 'RETRY_REQUIRED';
      manualReviewStatus = 'none';
      failedReason =
        'Active liveness challenges were incomplete or tracking was interrupted.';
    } else if (
      riskIndicators.includes('STATIC_OR_FROZEN_FRAME') ||
      (padModelExecuted && padLiveConfidence !== null && padLiveConfidence < 0.45)
    ) {
      finalStatus = 'FAILED';
      manualReviewStatus = 'pending';
      failedReason = 'Presentation attack suspected during liveness verification.';
    } else if (padModelExecuted && padLiveConfidence !== null && padLiveConfidence >= 0.78 && riskIndicators.length === 0) {
      finalStatus = 'VERIFIED';
      manualReviewStatus = 'auto_approved';
    } else {
      finalStatus = 'MANUAL_REVIEW';
      manualReviewStatus = 'pending';
      failedReason =
        inferredPadStatus === 'MODEL_AVAILABLE'
          ? 'Borderline passive anti-spoofing score queued for verification review.'
          : 'Your ID verification passed active liveness and is queued for reviewer check.';
    }

    const updatedRecord = await store.saveVerificationSession({
      ...record,
      nonceConsumed: true,
      status: finalStatus,
      activeChallengeResults: challengeResults,
      padResult: padResultToStore,
      confidenceScore: combinedConfidence,
      riskIndicators,
      suspiciousIndicators: Array.from(suspiciousIndicators),
      evidenceFrames: storedFrameMeta,
      telemetrySummary,
      failedReason,
      manualReviewStatus,
      updatedAt: now,
    });

    // Advance user onboarding to 'complete' on VERIFIED or MANUAL_REVIEW (user can use app while check runs; isVerified stays false until approved!)
    let updatedUser = req.user;
    if (finalStatus === 'VERIFIED') {
      const nextStage =
        req.user.onboardingStage === 3 || req.user.onboardingStage === 1
          ? 'complete'
          : req.user.onboardingStage;
      updatedUser = await store.updateUser(req.user.id, {
        isVerified: true,
        onboardingStage: nextStage,
      });
    } else if (finalStatus === 'MANUAL_REVIEW') {
      updatedUser = await store.updateUser(req.user.id, {
        isVerified: false,
        onboardingStage: 'complete',
      });
    }

    await audit(store, {
      verificationId: updatedRecord.id,
      userId: req.user.id,
      action: `DECISION_${finalStatus}`,
      reason: failedReason || 'Multi-layer verification evaluated',
      metadata: {
        confidenceScore: combinedConfidence,
        padStatus: inferredPadStatus,
        padModelLoaded: padModelExecuted,
        liveConfidence: padLiveConfidence,
        riskLevel,
        riskIndicators,
        evidenceFrameCount: storedFrameMeta.length,
      },
    });

    emitToUser(req.user.id, 'verification:updated', {
      verificationId: updatedRecord.id,
      status: finalStatus,
      manualReviewStatus,
    });
    emitToAdmins('admin:verifications:updated', {
      verificationId: updatedRecord.id,
      userId: req.user.id,
      status: finalStatus,
    });
    emitToAdmins('admin:badges:updated', { reason: 'verification_submitted' });

    res.json({
      verificationId: updatedRecord.id,
      status: finalStatus,
      manualReviewStatus,
      failedReason,
      riskLevel,
      padStatus: inferredPadStatus,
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
      riskLevel: record.padResult?.riskLevel || 'MANUAL_REVIEW_REQUIRED',
      padStatus: record.padResult?.padStatus || 'NOT_RUN',
      retryCount: record.retryCount,
      maxRetries: MAX_RETRIES,
      expiresAt: record.expiresAt,
      isVerified: Boolean(req.user.isVerified),
    });
  }),
);

module.exports = router;
