const CAPTURE_WARNING_EXPLANATIONS = {
  REPEATED_FACE_DISAPPEARED:
    'Face tracking was repeatedly interrupted or lost during active liveness challenges. Verify evidence frames carefully or request retry if positioning was unstable.',
  MULTIPLE_FACES_DETECTED:
    'More than one face entered the camera frame during verification.',
  LOW_TRACKING_CONSISTENCY:
    'Sustained face framing consistency fell below the optimal threshold across challenge frames.',
  STATIC_OR_FROZEN_FRAME:
    'Facial motion variance across frames was unusually static, consistent with a still photograph or frozen frame.',
  POSSIBLE_SCREEN_REPLAY:
    'Detected high specular glare or low luminance dynamic range typical of recapturing a screen.',
  FLAT_2D_SURFACE_SUSPECTED:
    'Measured 3D depth parallax during head motion was consistent with a flat 2D surface.',
};

function clamp01(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function round3(v) {
  return Math.round(v * 1000) / 1000;
}

/**
 * Counts transition interruptions cleanly and computes capture quality warnings.
 */
function computeCaptureQualityWarnings({
  telemetrySummary = {},
  interruptionEvents = [],
  suspiciousIndicators = [],
  trackingConsistency = 1,
}) {
  const events = Array.isArray(interruptionEvents) ? interruptionEvents : [];
  const rawDisappeared = Number(
    telemetrySummary?.faceDisappearedCount ??
      events.filter((e) => e === 'FACE_DISAPPEARED').length,
  );
  const rawMultiple = Number(
    telemetrySummary?.multipleFacesCount ??
      events.filter((e) => e === 'MULTIPLE_FACES_INTERRUPTION').length,
  );
  const trackCons = clamp01(trackingConsistency ?? telemetrySummary?.trackingConsistency ?? 1);

  const warnings = [];
  if (rawDisappeared >= 3) {
    warnings.push({
      code: 'REPEATED_FACE_DISAPPEARED',
      count: rawDisappeared,
      explanation: `${CAPTURE_WARNING_EXPLANATIONS.REPEATED_FACE_DISAPPEARED} (${rawDisappeared} events recorded).`,
    });
  }
  if (rawMultiple >= 1) {
    warnings.push({
      code: 'MULTIPLE_FACES_DETECTED',
      count: rawMultiple,
      explanation: `${CAPTURE_WARNING_EXPLANATIONS.MULTIPLE_FACES_DETECTED} (${rawMultiple} events recorded).`,
    });
  }
  if (trackCons < 0.7) {
    warnings.push({
      code: 'LOW_TRACKING_CONSISTENCY',
      value: round3(trackCons),
      explanation: `${CAPTURE_WARNING_EXPLANATIONS.LOW_TRACKING_CONSISTENCY} (${Math.round(trackCons * 100)}% consistent).`,
    });
  }
  if (suspiciousIndicators.includes('STATIC_OR_FROZEN_FRAME_PRESENTATION')) {
    warnings.push({
      code: 'STATIC_OR_FROZEN_FRAME',
      explanation: CAPTURE_WARNING_EXPLANATIONS.STATIC_OR_FROZEN_FRAME,
    });
  }
  if (suspiciousIndicators.includes('HIGH_SCREEN_GLARE_SPECULAR')) {
    warnings.push({
      code: 'POSSIBLE_SCREEN_REPLAY',
      explanation: CAPTURE_WARNING_EXPLANATIONS.POSSIBLE_SCREEN_REPLAY,
    });
  }
  if (suspiciousIndicators.includes('LOW_3D_DEPTH_PARALLAX')) {
    warnings.push({
      code: 'FLAT_2D_SURFACE_SUSPECTED',
      explanation: CAPTURE_WARNING_EXPLANATIONS.FLAT_2D_SURFACE_SUSPECTED,
    });
  }

  return {
    warnings,
    faceDisappearedCount: rawDisappeared,
    multipleFacesCount: rawMultiple,
  };
}

/**
 * Separates unexplained legacy/tracking confidence from actual passive PAD model output.
 */
function computeConfidenceBreakdown({
  faceDetectionConfidence = 0,
  trackingConsistency = 0,
  challengePassRate = 0,
  temporalConsistency = 0,
  padExecuted = false,
  padLiveConfidence = null,
}) {
  const face = clamp01(faceDetectionConfidence);
  const track = clamp01(trackingConsistency);
  const chall = clamp01(challengePassRate);
  const temp = clamp01(temporalConsistency);

  const activeTrackingScore = round3(0.35 * face + 0.3 * track + 0.35 * chall);

  if (padExecuted && typeof padLiveConfidence === 'number') {
    const padScore = clamp01(padLiveConfidence);
    const combined = round3(
      0.2 * face + 0.2 * track + 0.25 * chall + 0.25 * padScore + 0.1 * temp,
    );
    return {
      activeTrackingScore,
      confidenceScore: combined,
      confidenceBreakdown: {
        mode: 'COMBINED_LIVENESS_AND_PAD',
        activeTrackingScore,
        padLiveConfidence: padScore,
        combinedScore: combined,
        weights: {
          faceDetection: 0.2,
          trackingConsistency: 0.2,
          activeChallenges: 0.25,
          padModel: 0.25,
          temporalConsistency: 0.1,
        },
        inputs: {
          faceDetectionConfidence: round3(face),
          trackingConsistency: round3(track),
          challengeCompletionRate: round3(chall),
          temporalConsistency: round3(temp),
          padLiveConfidence: padScore,
        },
        note: 'Combined weighted score incorporating calibrated passive PAD inference.',
      },
    };
  }

  return {
    activeTrackingScore,
    confidenceScore: null,
    confidenceBreakdown: {
      mode: 'ACTIVE_TRACKING_ONLY',
      activeTrackingScore,
      padLiveConfidence: null,
      combinedScore: null,
      weights: {
        faceDetection: 0.35,
        trackingConsistency: 0.3,
        activeChallenges: 0.35,
        padModel: 0,
      },
      inputs: {
        faceDetectionConfidence: round3(face),
        trackingConsistency: round3(track),
        challengeCompletionRate: round3(chall),
        temporalConsistency: round3(temp),
        padLiveConfidence: null,
      },
      note: 'Measures active camera tracking & challenge execution ONLY (0.35*face + 0.30*tracking + 0.35*challenges). Does NOT represent passive anti-spoofing (PAD did not run).',
    },
  };
}

/**
 * Computes strictly orthogonal verification statuses from a session record & user,
 * guaranteeing that PAD NEVER shows PASSED unless genuine inference ran and passed,
 * and preserving audit integrity for historical sessions.
 */
function deriveVerificationStatuses(session, user = null) {
  const pad = session?.padResult || {};
  const padExecStatus =
    pad.padStatus || (pad.padModelLoaded ? 'MODEL_AVAILABLE' : 'MODEL_UNAVAILABLE');
  const padActuallyRan =
    padExecStatus === 'MODEL_AVAILABLE' &&
    Boolean(pad.padModelLoaded) &&
    typeof pad.liveConfidence === 'number';

  let passivePadStatus;
  if (!padActuallyRan) {
    if (padExecStatus === 'INFERENCE_FAILED') passivePadStatus = 'INFERENCE_FAILED';
    else if (padExecStatus === 'NOT_RUN') passivePadStatus = 'NOT_RUN';
    else passivePadStatus = 'MODEL_UNAVAILABLE';
  } else if (pad.liveConfidence < 0.45) {
    passivePadStatus = 'FAILED';
  } else if (
    pad.liveConfidence >= 0.78 &&
    !(session?.riskIndicators || []).includes('PAD_SCORE_LOW') &&
    !(session?.riskIndicators || []).includes('STATIC_OR_FROZEN_FRAME')
  ) {
    passivePadStatus = 'PASSED';
  } else {
    passivePadStatus = 'BORDERLINE';
  }

  const challengeResults = Array.isArray(session?.activeChallengeResults)
    ? session.activeChallengeResults
    : [];
  const challengesTotal = Array.isArray(session?.challenges) ? session.challenges.length : 0;
  const completedAll =
    challengesTotal > 0 &&
    challengeResults.length >= challengesTotal &&
    challengeResults.every((c) => c.completed && Number(c.confirmingFrames || 0) >= 2);
  const severeDropouts =
    Number(session?.telemetrySummary?.faceDisappearedCount || 0) >= 8 ||
    Number(session?.telemetrySummary?.multipleFacesCount || 0) >= 3;

  let activeLivenessStatus = session?.activeLivenessStatus;
  if (!activeLivenessStatus) {
    if (challengeResults.length === 0) activeLivenessStatus = 'NOT_STARTED';
    else if (completedAll && !severeDropouts) activeLivenessStatus = 'PASSED';
    else activeLivenessStatus = 'INCOMPLETE_OR_INTERRUPTED';
  }

  const mrs = session?.manualReviewStatus || 'none';
  let adminDecisionStatus = session?.adminDecisionStatus;
  let decisionSource = session?.decisionSource;
  if (!adminDecisionStatus || !decisionSource) {
    if (mrs === 'approved' || session?.decidedBy) {
      if (session?.status === 'VERIFIED' || mrs === 'approved') {
        adminDecisionStatus = 'MANUALLY_APPROVED';
        decisionSource = 'HUMAN_ADMIN';
      } else if (mrs === 'rejected' || session?.status === 'FAILED') {
        adminDecisionStatus = 'MANUALLY_REJECTED';
        decisionSource = 'HUMAN_ADMIN';
      } else if (mrs === 'reverification_requested' || session?.status === 'RETRY_REQUIRED') {
        adminDecisionStatus = 'REVERIFICATION_REQUESTED';
        decisionSource = 'HUMAN_ADMIN';
      } else {
        adminDecisionStatus = 'PENDING_REVIEW';
        decisionSource = 'NONE';
      }
    } else if (mrs === 'auto_approved') {
      adminDecisionStatus = 'AUTO_APPROVED';
      decisionSource = 'AUTOMATED_PIPELINE';
    } else if (mrs === 'pending' || session?.status === 'MANUAL_REVIEW') {
      adminDecisionStatus = 'PENDING_REVIEW';
      decisionSource = 'NONE';
    } else if (mrs === 'rejected') {
      adminDecisionStatus = 'MANUALLY_REJECTED';
      decisionSource = session?.decidedBy ? 'HUMAN_ADMIN' : 'AUTOMATED_PIPELINE';
    } else if (mrs === 'reverification_requested') {
      adminDecisionStatus = 'REVERIFICATION_REQUESTED';
      decisionSource = session?.decidedBy ? 'HUMAN_ADMIN' : 'NONE';
    } else {
      adminDecisionStatus = 'NONE';
      decisionSource = 'NONE';
    }
  }

  let accountVerificationStatus = session?.accountVerificationStatus;
  if (!accountVerificationStatus) {
    if (adminDecisionStatus === 'MANUALLY_APPROVED' || adminDecisionStatus === 'AUTO_APPROVED' || session?.status === 'VERIFIED') {
      accountVerificationStatus = 'VERIFIED';
    } else if (adminDecisionStatus === 'MANUALLY_REJECTED' || session?.status === 'FAILED') {
      accountVerificationStatus = 'REJECTED';
    } else if (adminDecisionStatus === 'REVERIFICATION_REQUESTED' || session?.status === 'RETRY_REQUIRED') {
      accountVerificationStatus = 'REVERIFICATION_REQUIRED';
    } else if (session?.status === 'MANUAL_REVIEW' || adminDecisionStatus === 'PENDING_REVIEW') {
      accountVerificationStatus = 'PENDING_REVIEW';
    } else {
      accountVerificationStatus = 'UNVERIFIED';
    }
  }

  return {
    accountVerificationStatus,
    activeLivenessStatus,
    passivePadStatus,
    adminDecisionStatus,
    decisionSource,
    userIsVerified: user ? Boolean(user.isVerified) : accountVerificationStatus === 'VERIFIED',
  };
}

function buildEvidenceCounts(session, framesMeta = []) {
  const sessionFrames = Array.isArray(session?.evidenceFrames) ? session.evidenceFrames : [];
  const metaMap = new Map(framesMeta.map((f) => [f.id, f]));

  const merged = sessionFrames.map((sf) => {
    const live = metaMap.get(sf.id);
    if (live) {
      return {
        ...sf,
        ...live,
        available: !live.deletedAt && !live.expired,
      };
    }
    return {
      ...sf,
      available: false,
    };
  });

  const capturedCount = merged.length;
  const retainedAvailableCount = merged.filter((f) => f.available).length;
  const retainedInvestigationCount = merged.filter((f) => f.available && f.retained).length;
  const deletedCount = merged.filter((f) => Boolean(f.deletedAt)).length;

  let lifecycleState = 'NONE';
  if (capturedCount > 0) {
    if (retainedInvestigationCount > 0) lifecycleState = 'RETAINED_FOR_INVESTIGATION';
    else if (retainedAvailableCount > 0) lifecycleState = 'TEMP_PENDING';
    else lifecycleState = 'DELETED';
  }

  return {
    evidenceFrames: merged,
    capturedEvidenceCount: capturedCount,
    retainedEvidenceCount: retainedAvailableCount,
    deletedEvidenceCount: deletedCount,
    evidenceLifecycleState: lifecycleState,
  };
}

function computeHonestRiskClassification(session) {
  const realRisks = (session.riskIndicators || []).filter(
    (ri) => ri !== 'PAD_WEIGHTS_NOT_DEPLOYED_ON_DEVICE',
  );
  const padStatus =
    session.padResult?.padStatus ||
    (session.padResult?.padModelLoaded ? 'MODEL_AVAILABLE' : 'MODEL_UNAVAILABLE');
  const padExecuted =
    padStatus === 'MODEL_AVAILABLE' &&
    Boolean(session.padResult?.padModelLoaded) &&
    typeof session.padResult?.liveConfidence === 'number';

  let riskLevel = session.padResult?.riskLevel;
  if (!riskLevel) {
    if (
      realRisks.includes('STATIC_OR_FROZEN_FRAME') ||
      realRisks.includes('DECLARED_AGE_BELOW_18') ||
      (padExecuted && realRisks.includes('PAD_SCORE_LOW'))
    ) {
      riskLevel = 'HIGH_RISK';
    } else if (
      realRisks.includes('POSSIBLE_SCREEN_REPLAY') ||
      realRisks.includes('FLAT_2D_SURFACE_SUSPECTED') ||
      realRisks.includes('LOW_TRACKING_CONSISTENCY') ||
      realRisks.includes('REPEATED_FACE_DISAPPEARED') ||
      realRisks.includes('MULTIPLE_FACES_DETECTED')
    ) {
      riskLevel = 'MEDIUM_RISK';
    } else if (!padExecuted) {
      riskLevel = padStatus === 'INFERENCE_FAILED' ? 'MANUAL_REVIEW_REQUIRED' : padStatus;
    } else if (session.padResult.liveConfidence >= 0.78 && realRisks.length === 0) {
      riskLevel = 'LOW_RISK';
    } else {
      riskLevel = 'MANUAL_REVIEW_REQUIRED';
    }
  }

  // Reconstruct score breakdown cleanly for legacy/historical records without overwriting DB
  let confidenceBreakdown = session.confidenceBreakdown || null;
  let activeTrackingScore =
    session.activeTrackingScore !== undefined && session.activeTrackingScore !== null
      ? Number(session.activeTrackingScore)
      : null;

  if (!confidenceBreakdown) {
    const face = Number(session.telemetrySummary?.faceDetectionConfidence || 0);
    const track = Number(session.telemetrySummary?.trackingConsistency || 0);
    const totalChg = Array.isArray(session.challenges) ? session.challenges.length : 0;
    const passChg = Array.isArray(session.activeChallengeResults)
      ? session.activeChallengeResults.filter((c) => c.completed).length
      : 0;
    const challRate = totalChg > 0 ? passChg / totalChg : 0;
    const computed = computeConfidenceBreakdown({
      faceDetectionConfidence: face,
      trackingConsistency: track,
      challengePassRate: challRate,
      temporalConsistency: Number(session.telemetrySummary?.temporalConsistency || 0),
      padExecuted,
      padLiveConfidence: padExecuted ? Number(session.padResult.liveConfidence) : null,
    });
    confidenceBreakdown = computed.confidenceBreakdown;
    activeTrackingScore = computed.activeTrackingScore;
  }

  return {
    riskLevel,
    padStatus,
    padExecuted,
    activeTrackingScore,
    confidenceBreakdown,
    riskReasons:
      Array.isArray(session.padResult?.riskReasons) && session.padResult.riskReasons.length > 0
        ? session.padResult.riskReasons
        : realRisks.map((code) => ({
            code,
            explanation: CAPTURE_WARNING_EXPLANATIONS[code] || code,
          })),
  };
}

module.exports = {
  CAPTURE_WARNING_EXPLANATIONS,
  computeCaptureQualityWarnings,
  computeConfidenceBreakdown,
  deriveVerificationStatuses,
  buildEvidenceCounts,
  computeHonestRiskClassification,
};
