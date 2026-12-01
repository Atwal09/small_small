export type VerificationDecisionState =
  | 'INITIALIZING'
  | 'FACE_DETECTION'
  | 'ACTIVE_CHALLENGE'
  | 'PASSIVE_LIVENESS'
  | 'RESULT_PENDING'
  | 'VERIFIED'
  | 'FAILED'
  | 'RETRY_REQUIRED'
  | 'MANUAL_REVIEW';

export type ChallengeType =
  | 'BLINK_BOTH_EYES'
  | 'TURN_HEAD_LEFT'
  | 'TURN_HEAD_RIGHT'
  | 'RETURN_CENTER'
  | 'LOOK_UP'
  | 'LOOK_DOWN'
  | 'HOLD_NATURAL';

export type FaceFramingStatus =
  | 'MODEL_LOADING'
  | 'NO_FACE'
  | 'ONE_FACE_OK'
  | 'MULTIPLE_FACES'
  | 'OUTSIDE_FRAME'
  | 'TOO_CLOSE'
  | 'TOO_FAR'
  | 'PARTIALLY_OBSCURED';

export interface BiometricFrameTelemetry {
  timestampMs: number;
  modelReady: boolean;
  faceCount: number;
  framingStatus: FaceFramingStatus;
  landmarkCount?: number;
  blendshapeCount?: number;
  boxArea?: number;
  noseX?: number;
  noseY?: number;
  noseZ?: number;
  eyeBlinkLeft?: number;
  eyeBlinkRight?: number;
  yawDeg?: number;
  pitchDeg?: number;
  rollDeg?: number;
  sharpnessScore?: number;
  lumaStd?: number;
  specularRatio?: number;
}

export interface ServerChallengeItem {
  id: string;
  type: ChallengeType;
  label: string;
  holdMs: number;
}

export interface VerificationSessionInfo {
  verificationId: string;
  nonce: string;
  expiresAt: number;
  challenges: ServerChallengeItem[];
  retryCount: number;
  maxRetries: number;
}

export interface ChallengeExecutionResult {
  challengeId: string;
  type: ChallengeType;
  completed: boolean;
  confirmingFrames: number;
  durationMs: number;
  peakMetric: number;
}

export interface PadEvaluationResult {
  padModelLoaded: boolean;
  padModelName: string;
  padModelLicense: string;
  padCertifiedStandard: string;
  spoofProbability: number;
  liveConfidence: number;
  opticalScore: number;
  temporalDepthScore: number;
  suspiciousIndicators: string[];
  inferenceLatencyMs: number;
}

export interface VerificationEvidencePayload {
  verificationId: string;
  nonce: string;
  consentAcceptedAt: number;
  declaredAgeConfirmed18Plus: boolean;
  faceDetectionConfidence: number;
  trackingConsistency: number;
  temporalConsistency: number;
  challengeResults: ChallengeExecutionResult[];
  padResult: PadEvaluationResult;
  interruptionEvents: string[];
  suspiciousIndicators: string[];
}
