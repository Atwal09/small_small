import {
  BiometricFrameTelemetry,
  ChallengeExecutionResult,
  ChallengeType,
  FaceFramingStatus,
  ServerChallengeItem,
} from './types';

export interface ActiveChallengeTracker {
  challenge: ServerChallengeItem;
  startedAtMs: number;
  confirmingFrames: number;
  blinkSawClosed: boolean;
  peakMetric: number;
  completed: boolean;
}

export function createChallengeTracker(
  challenge: ServerChallengeItem,
): ActiveChallengeTracker {
  return {
    challenge,
    startedAtMs: Date.now(),
    confirmingFrames: 0,
    blinkSawClosed: false,
    peakMetric: 0,
    completed: false,
  };
}

export function describeFramingStatus(status: FaceFramingStatus): string {
  switch (status) {
    case 'MODEL_LOADING':
      return 'Preparing face landmarker...';
    case 'NO_FACE':
      return 'No face detected. Position your face inside the oval.';
    case 'MULTIPLE_FACES':
      return 'Multiple faces detected. Only one person may verify.';
    case 'OUTSIDE_FRAME':
      return 'Keep your entire face centered inside the oval.';
    case 'TOO_CLOSE':
      return 'Face too close. Move your phone back slightly.';
    case 'TOO_FAR':
      return 'Face too far. Hold your phone a bit closer.';
    case 'PARTIALLY_OBSCURED':
      return 'Face partially covered. Remove obstructions.';
    case 'ONE_FACE_OK':
      return 'Face aligned';
  }
}

/**
 * Evaluates a single MediaPipe Face Landmarker telemetry frame against the active challenge.
 * Requires consecutive confirming frames (and eye open -> closed -> open edge transition for blink)
 * so static photos cannot trigger completion.
 */
export function stepChallengeTracker(
  tracker: ActiveChallengeTracker,
  frame: BiometricFrameTelemetry,
): ActiveChallengeTracker {
  if (tracker.completed || frame.framingStatus !== 'ONE_FACE_OK') {
    return tracker;
  }

  const next = { ...tracker };
  const blinkAvg =
    ((frame.eyeBlinkLeft ?? 0) + (frame.eyeBlinkRight ?? 0)) / 2;
  const yaw = frame.yawDeg ?? 0;
  const pitch = frame.pitchDeg ?? 0;

  switch (tracker.challenge.type as ChallengeType) {
    case 'BLINK_BOTH_EYES': {
      next.peakMetric = Math.max(next.peakMetric, blinkAvg);
      if (blinkAvg >= 0.35) {
        next.blinkSawClosed = true;
        next.confirmingFrames += 1;
      } else if (next.blinkSawClosed && blinkAvg <= 0.25) {
        next.completed = true;
      }
      break;
    }

    case 'TURN_HEAD_LEFT': {
      const absYaw = Math.abs(yaw);
      next.peakMetric = Math.max(next.peakMetric, absYaw);
      if (yaw <= -10 || absYaw >= 11) {
        next.confirmingFrames += 1;
      } else {
        next.confirmingFrames = Math.max(0, next.confirmingFrames - 1);
      }
      if (next.confirmingFrames >= 2) next.completed = true;
      break;
    }

    case 'TURN_HEAD_RIGHT': {
      const absYaw = Math.abs(yaw);
      next.peakMetric = Math.max(next.peakMetric, absYaw);
      if (yaw >= 10 || absYaw >= 11) {
        next.confirmingFrames += 1;
      } else {
        next.confirmingFrames = Math.max(0, next.confirmingFrames - 1);
      }
      if (next.confirmingFrames >= 2) next.completed = true;
      break;
    }

    case 'RETURN_CENTER': {
      next.peakMetric = Math.max(next.peakMetric, 1 - Math.abs(yaw) / 30);
      if (Math.abs(yaw) <= 10 && Math.abs(pitch) <= 12) {
        next.confirmingFrames += 1;
      } else {
        next.confirmingFrames = 0;
      }
      if (next.confirmingFrames >= 2) next.completed = true;
      break;
    }

    case 'LOOK_UP': {
      // ML Kit headEulerAngleX is positive when tilting chin up
      next.peakMetric = Math.max(next.peakMetric, Math.abs(pitch));
      if (pitch >= 7) {
        next.confirmingFrames += 1;
      } else {
        next.confirmingFrames = Math.max(0, next.confirmingFrames - 1);
      }
      if (next.confirmingFrames >= 2) next.completed = true;
      break;
    }

    case 'LOOK_DOWN': {
      // ML Kit headEulerAngleX is negative when looking down
      next.peakMetric = Math.max(next.peakMetric, Math.abs(pitch));
      if (pitch <= -7) {
        next.confirmingFrames += 1;
      } else {
        next.confirmingFrames = Math.max(0, next.confirmingFrames - 1);
      }
      if (next.confirmingFrames >= 2) next.completed = true;
      break;
    }

    case 'HOLD_NATURAL': {
      const centered = Math.abs(yaw) <= 12 && Math.abs(pitch) <= 14;
      if (centered) {
        next.confirmingFrames += 1;
        next.peakMetric = next.confirmingFrames;
      }
      if (
        next.confirmingFrames >= 3 &&
        Date.now() - next.startedAtMs >= Math.min(700, tracker.challenge.holdMs)
      ) {
        next.completed = true;
      }
      break;
    }
  }

  return next;
}

export function finalizeChallengeResult(
  tracker: ActiveChallengeTracker,
): ChallengeExecutionResult {
  return {
    challengeId: tracker.challenge.id,
    type: tracker.challenge.type,
    completed: tracker.completed,
    confirmingFrames: tracker.confirmingFrames,
    durationMs: Date.now() - tracker.startedAtMs,
    peakMetric: Math.round(tracker.peakMetric * 1000) / 1000,
  };
}
