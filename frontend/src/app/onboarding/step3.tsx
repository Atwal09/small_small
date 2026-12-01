import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  BackHandler,
  Easing,
  NativeModules,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  useFrameProcessor,
  VisionCameraProxy,
} from 'react-native-vision-camera';
import { Worklets } from 'react-native-worklets-core';
import { ScreenContainer } from '../../components/ScreenContainer';
import { OnboardingHeader } from '../../components/OnboardingHeader';
import { PrimaryButton, SecondaryButton } from '../../components/Buttons';
import { VerifiedBadge } from '../../components/VerifiedBadge';
import { useApp } from '../../store/AppContext';
import { Colors, Radii, Shadows, Spacing, Typography } from '../../theme/tokens';
import {
  ActiveChallengeTracker,
  createChallengeTracker,
  describeFramingStatus,
  finalizeChallengeResult,
  stepChallengeTracker,
} from '../../verification/livenessEngine';
import {
  evaluatePassivePad,
  loadPadTfliteModel,
  PAD_MODEL_CARD,
  releasePadTfliteModel,
} from '../../verification/padEvaluator';
import {
  BiometricFrameTelemetry,
  ChallengeExecutionResult,
  FaceFramingStatus,
  VerificationDecisionState,
  VerificationSessionInfo,
} from '../../verification/types';

const { AffordatingBiometric } = NativeModules as {
  AffordatingBiometric?: {
    ensureModelDownloaded: (url: string, filename: string) => Promise<string>;
    releaseResources: () => void;
  };
};

const facePlugin = (() => {
  try {
    return VisionCameraProxy.initFrameProcessorPlugin('analyzeFaceBiometrics', {});
  } catch {
    return undefined;
  }
})();

let activeFrameHandler: ((t: BiometricFrameTelemetry) => void) | null = null;
function dispatchBiometricTelemetry(t: BiometricFrameTelemetry) {
  activeFrameHandler?.(t);
}
const reportBiometricToJs = Worklets.createRunOnJS(dispatchBiometricTelemetry);

export default function OnboardingStep3() {
  const {
    currentUser,
    getVerificationConfig,
    createVerificationSession,
    retryVerificationSession,
    submitVerificationEvidence,
    getVerificationStatus,
  } = useApp();

  const { hasPermission, requestPermission } = useCameraPermission();
  const frontDevice = useCameraDevice('front');

  const [consentAcceptedAt, setConsentAcceptedAt] = useState<number | null>(null);
  const [decisionState, setDecisionState] =
    useState<VerificationDecisionState>('INITIALIZING');
  const [sessionInfo, setSessionInfo] = useState<VerificationSessionInfo | null>(null);
  const [framingStatus, setFramingStatus] =
    useState<FaceFramingStatus>('MODEL_LOADING');
  const [statusMessage, setStatusMessage] = useState(
    'Review privacy disclosure to begin face verification.',
  );
  const [challengeIndex, setChallengeIndex] = useState(0);
  const [modelReady, setModelReady] = useState(false);
  const [nativeMissing, setNativeMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reviewReason, setReviewReason] = useState<string | null>(null);
  const [isAppActive, setIsAppActive] = useState(AppState.currentState === 'active');

  const mountedRef = useRef(true);
  const stableFramesRef = useRef(0);
  const passiveFramesRef = useRef<BiometricFrameTelemetry[]>([]);
  const trackerRef = useRef<ActiveChallengeTracker | null>(null);
  const completedChallengesRef = useRef<ChallengeExecutionResult[]>([]);
  const interruptionsRef = useRef<string[]>([]);
  const totalFramesRef = useRef(0);
  const validTrackingFramesRef = useRef(0);
  const submittingRef = useRef(false);

  const [arrowAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    mountedRef.current = true;
    const appStateSub = AppState.addEventListener('change', (nextState) => {
      if (mountedRef.current) {
        setIsAppActive(nextState === 'active');
      }
    });
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      router.replace('/onboarding/step2');
      return true;
    });
    return () => {
      mountedRef.current = false;
      appStateSub.remove();
      sub.remove();
      AffordatingBiometric?.releaseResources();
      releasePadTfliteModel();
    };
  }, []);

  const currentChallenge = useMemo(() => {
    if (!sessionInfo || !sessionInfo.challenges[challengeIndex]) return null;
    return sessionInfo.challenges[challengeIndex];
  }, [sessionInfo, challengeIndex]);

  useEffect(() => {
    arrowAnim.stopAnimation();
    if (!currentChallenge || decisionState !== 'ACTIVE_CHALLENGE') {
      arrowAnim.setValue(0);
      return;
    }
    if (
      currentChallenge.type === 'TURN_HEAD_LEFT' ||
      currentChallenge.type === 'TURN_HEAD_RIGHT'
    ) {
      const target = currentChallenge.type === 'TURN_HEAD_LEFT' ? -24 : 24;
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(arrowAnim, {
            toValue: target,
            duration: 600,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(arrowAnim, {
            toValue: 0,
            duration: 350,
            useNativeDriver: true,
          }),
        ]),
      );
      loop.start();
      return () => loop.stop();
    }
  }, [currentChallenge, decisionState, arrowAnim]);

  const initializeBiometricRun = useCallback(
    async (retryTargetId?: string) => {
      setBusy(true);
      setReviewReason(null);
      setDecisionState('INITIALIZING');
      stableFramesRef.current = 0;
      passiveFramesRef.current = [];
      completedChallengesRef.current = [];
      interruptionsRef.current = [];
      totalFramesRef.current = 0;
      validTrackingFramesRef.current = 0;
      submittingRef.current = false;
      setChallengeIndex(0);

      try {
        if (!hasPermission) {
          const granted = await requestPermission();
          if (!granted) {
            setDecisionState('RETRY_REQUIRED');
            setStatusMessage('Camera permission is required for live verification.');
            return;
          }
        }

        if (Platform.OS === 'android' && (!AffordatingBiometric || !facePlugin)) {
          setNativeMissing(true);
          setDecisionState('FAILED');
          setStatusMessage(
            'Native Vision Camera + MediaPipe bridge requires a custom dev/release APK build (not Expo Go).',
          );
          return;
        }

        setStatusMessage('Starting camera & face verification...');
        const cfg = await getVerificationConfig();

        if (AffordatingBiometric) {
          await AffordatingBiometric.ensureModelDownloaded(
            cfg.faceLandmarkerModelUrl,
            'face_landmarker.task',
          );
        }
        // Load optional PAD TFLite weights in background so camera starts immediately
        void loadPadTfliteModel(cfg.padModelUrl);

        if (!mountedRef.current) return;
        setModelReady(true);

        const nextSession = retryTargetId
          ? await retryVerificationSession(retryTargetId)
          : await createVerificationSession();

        if (!mountedRef.current) return;
        setSessionInfo(nextSession);
        trackerRef.current = nextSession.challenges[0]
          ? createChallengeTracker(nextSession.challenges[0])
          : null;
        setDecisionState('FACE_DETECTION');
        setStatusMessage('Center your face inside the oval to begin.');
      } catch (err) {
        if (!mountedRef.current) return;
        setDecisionState('RETRY_REQUIRED');
        setStatusMessage(
          err instanceof Error
            ? err.message
            : 'Unable to initialize verification session.',
        );
      } finally {
        if (mountedRef.current) setBusy(false);
      }
    },
    [
      hasPermission,
      requestPermission,
      getVerificationConfig,
      createVerificationSession,
      retryVerificationSession,
    ],
  );

  const handleConsentAndStart = () => {
    const ts = Date.now();
    setConsentAcceptedAt(ts);
    void initializeBiometricRun();
  };

  const submitFinalEvidence = useCallback(async () => {
    if (submittingRef.current || !sessionInfo || !consentAcceptedAt) return;
    submittingRef.current = true;
    setDecisionState('PASSIVE_LIVENESS');
    setStatusMessage('Running on-device Presentation Attack Detection...');

    try {
      const padResult = evaluatePassivePad(passiveFramesRef.current);
      setDecisionState('RESULT_PENDING');
      setStatusMessage('Validating evidence & nonce with server...');

      const total = Math.max(1, totalFramesRef.current);
      const trackingConsistency = Math.min(1, validTrackingFramesRef.current / total);
      const faceDetectionConfidence = trackingConsistency;
      const temporalConsistency =
        passiveFramesRef.current.length >= 12 ? 0.92 : passiveFramesRef.current.length / 13;

      const res = await submitVerificationEvidence({
        verificationId: sessionInfo.verificationId,
        nonce: sessionInfo.nonce,
        consentAcceptedAt,
        declaredAgeConfirmed18Plus: Number(currentUser.age || 0) >= 18,
        faceDetectionConfidence,
        trackingConsistency,
        temporalConsistency,
        challengeResults: completedChallengesRef.current,
        padResult,
        interruptionEvents: interruptionsRef.current,
        suspiciousIndicators: padResult.suspiciousIndicators,
      });

      if (!mountedRef.current) return;
      AffordatingBiometric?.releaseResources();
      releasePadTfliteModel();
      setDecisionState(res.status);
      setReviewReason(res.failedReason);
      setStatusMessage(
        res.status === 'VERIFIED'
          ? 'Verification complete!'
          : res.failedReason || `Status: ${res.status}`,
      );
    } catch (err) {
      if (!mountedRef.current) return;
      setDecisionState('RETRY_REQUIRED');
      setStatusMessage(
        err instanceof Error ? err.message : 'Verification submission failed.',
      );
    }
  }, [sessionInfo, consentAcceptedAt, currentUser.age, submitVerificationEvidence]);

  const onBiometricFrame = useCallback(
    (telemetry: BiometricFrameTelemetry) => {
      if (!mountedRef.current || submittingRef.current) return;
      if (
        decisionState !== 'FACE_DETECTION' &&
        decisionState !== 'ACTIVE_CHALLENGE'
      ) {
        return;
      }

      totalFramesRef.current += 1;
      setFramingStatus(telemetry.framingStatus);

      if (telemetry.framingStatus !== 'ONE_FACE_OK') {
        if (telemetry.framingStatus === 'MULTIPLE_FACES') {
          interruptionsRef.current.push('MULTIPLE_FACES_INTERRUPTION');
        } else if (telemetry.framingStatus === 'NO_FACE') {
          interruptionsRef.current.push('FACE_DISAPPEARED');
        }
        stableFramesRef.current = 0;
        setStatusMessage(describeFramingStatus(telemetry.framingStatus));
        return;
      }

      validTrackingFramesRef.current += 1;
      if (passiveFramesRef.current.length < 40) {
        passiveFramesRef.current.push(telemetry);
      }

      if (decisionState === 'FACE_DETECTION') {
        stableFramesRef.current += 1;
        setStatusMessage(
          `Hold steady (${Math.min(2, stableFramesRef.current)}/2)...`,
        );
        if (stableFramesRef.current >= 2 && sessionInfo?.challenges.length) {
          trackerRef.current = createChallengeTracker(sessionInfo.challenges[0]);
          setChallengeIndex(0);
          setDecisionState('ACTIVE_CHALLENGE');
          setStatusMessage(sessionInfo.challenges[0].label);
        }
        return;
      }

      if (decisionState === 'ACTIVE_CHALLENGE' && trackerRef.current && sessionInfo) {
        const activeChallenge = sessionInfo.challenges[challengeIndex];
        if (activeChallenge) {
          setStatusMessage(activeChallenge.label);
        }
        const nextTracker = stepChallengeTracker(trackerRef.current, telemetry);
        trackerRef.current = nextTracker;

        if (nextTracker.completed) {
          completedChallengesRef.current.push(finalizeChallengeResult(nextTracker));
          const nextIdx = challengeIndex + 1;
          if (nextIdx < sessionInfo.challenges.length) {
            trackerRef.current = createChallengeTracker(
              sessionInfo.challenges[nextIdx],
            );
            setChallengeIndex(nextIdx);
            setStatusMessage(sessionInfo.challenges[nextIdx].label);
          } else {
            void submitFinalEvidence();
          }
        }
      }
    },
    [decisionState, sessionInfo, challengeIndex, submitFinalEvidence],
  );

  useEffect(() => {
    activeFrameHandler = onBiometricFrame;
    return () => {
      if (activeFrameHandler === onBiometricFrame) {
        activeFrameHandler = null;
      }
    };
  }, [onBiometricFrame]);

  const frameProcessor = useFrameProcessor(
    (frame) => {
      'worklet';
      if (!facePlugin) return;
      try {
        const out = facePlugin.call(frame) as BiometricFrameTelemetry | null | undefined;
        if (out) {
          reportBiometricToJs(out);
        }
      } catch {
        // Prevent native/worklet errors from crashing the camera thread
      }
    },
    [],
  );

  const handlePollReviewStatus = async () => {
    if (!sessionInfo) return;
    setBusy(true);
    try {
      const res = await getVerificationStatus(sessionInfo.verificationId);
      setDecisionState(res.status);
      setReviewReason(res.failedReason);
      if (res.status === 'VERIFIED' || res.isVerified) {
        router.replace('/(tabs)/discover');
      }
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : 'Unable to check status.',
      );
    } finally {
      setBusy(false);
    }
  };

  if (decisionState === 'VERIFIED') {
    return (
      <ScreenContainer scroll constrainFormWidth>
        <OnboardingHeader step={3} onBack={() => router.replace('/onboarding/step2')} />
        <View style={styles.resultCard}>
          <VerifiedBadge label="Biometric Verification Complete" />
          <Text style={styles.resultTitle}>
            Identity verified, {currentUser.firstName || 'you'}
          </Text>
          <Text style={styles.resultSub}>
            On-device active liveness, presentation attack checks, and server nonce
            validation succeeded. Your declared profile details remain authoritative.
          </Text>
          <PrimaryButton
            title="Continue to Discover"
            onPress={() => router.replace('/(tabs)/discover')}
            style={{ width: '100%', marginTop: Spacing.md }}
          />
        </View>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scroll constrainFormWidth>
      <OnboardingHeader step={3} onBack={() => router.replace('/onboarding/step2')} />

      <Text style={styles.title}>Identity & Liveness Check</Text>
      <Text style={styles.subtitle}>
        Mandatory on-device verification to protect the community against fake or
        replayed profiles.
      </Text>

      {!consentAcceptedAt ? (
        <View style={styles.consentCard}>
          <View style={styles.consentHeader}>
            <Ionicons name="shield-checkmark" size={24} color={Colors.primary} />
            <Text style={styles.consentHeading}>Privacy & Camera Consent</Text>
          </View>
          <Text style={styles.consentItem}>
            • All facial landmarks (478 points & 52 blendshapes) and anti-spoofing checks
            run locally on your device.
          </Text>
          <Text style={styles.consentItem}>
            • Continuous camera video is never uploaded, and raw facial templates are not
            stored.
          </Text>
          <Text style={styles.consentItem}>
            • Only verification status, challenge results, confidence score, and risk flags
            are sent to our server and authorized reviewers if manual review is needed.
          </Text>
          <Text style={styles.consentItem}>
            • We never infer gender or verify age from facial appearance — eligibility
            follows your declared date of birth (18+).
          </Text>
          <Text style={styles.padNote}>
            PAD Engine: {PAD_MODEL_CARD.name} ({PAD_MODEL_CARD.license}).
          </Text>
          <PrimaryButton
            title="I Agree & Enable Camera"
            onPress={handleConsentAndStart}
            style={{ marginTop: Spacing.md }}
          />
        </View>
      ) : (
        <>
          <View style={styles.cameraCard}>
            {nativeMissing ? (
              <View style={styles.centerBox}>
                <Ionicons name="hardware-chip-outline" size={40} color={Colors.accent} />
                <Text style={styles.overlayTitle}>Native ML Build Required</Text>
                <Text style={styles.overlaySub}>{statusMessage}</Text>
              </View>
            ) : hasPermission && frontDevice ? (
              <>
                <View style={styles.ovalWrapper}>
                  <View style={styles.ovalMask}>
                    <Camera
                      style={styles.cameraFeed}
                      device={frontDevice}
                      androidPreviewViewType="texture-view"
                      resizeMode="cover"
                      isActive={
                        isAppActive &&
                        modelReady &&
                        (decisionState === 'FACE_DETECTION' ||
                          decisionState === 'ACTIVE_CHALLENGE')
                      }
                      frameProcessor={frameProcessor}
                      pixelFormat="yuv"
                    />
                  </View>
                  <View
                    pointerEvents="none"
                    style={[
                      styles.ovalRing,
                      {
                        borderColor:
                          framingStatus === 'ONE_FACE_OK'
                            ? Colors.success
                            : framingStatus === 'MULTIPLE_FACES'
                              ? Colors.error
                              : Colors.accent,
                      },
                    ]}
                  />
                </View>

                <View style={styles.stateBadge}>
                  <Text style={styles.stateBadgeText}>
                    {decisionState === 'FACE_DETECTION'
                      ? 'STEP 1 · POSITION YOUR FACE'
                      : decisionState === 'ACTIVE_CHALLENGE'
                        ? `STEP 2 · CHALLENGE ${challengeIndex + 1} OF ${sessionInfo?.challenges.length ?? 2}`
                        : decisionState === 'PASSIVE_LIVENESS' || decisionState === 'RESULT_PENDING'
                          ? 'VERIFYING...'
                          : decisionState.replace(/_/g, ' ')}
                  </Text>
                </View>

                {(currentChallenge?.type === 'TURN_HEAD_LEFT' ||
                  currentChallenge?.type === 'TURN_HEAD_RIGHT') &&
                decisionState === 'ACTIVE_CHALLENGE' ? (
                  <Animated.View style={{ transform: [{ translateX: arrowAnim }] }}>
                    <Ionicons
                      name={
                        currentChallenge.type === 'TURN_HEAD_LEFT'
                          ? 'arrow-back'
                          : 'arrow-forward'
                      }
                      size={28}
                      color={Colors.accent}
                    />
                  </Animated.View>
                ) : null}

                <Text style={styles.promptText}>{statusMessage}</Text>
                {decisionState === 'FACE_DETECTION' ? (
                  <Text style={styles.helperHint}>
                    Look straight at the front camera in good lighting. Challenges start automatically.
                  </Text>
                ) : null}

                {busy || decisionState === 'PASSIVE_LIVENESS' || decisionState === 'RESULT_PENDING' ? (
                  <ActivityIndicator color={Colors.surface} style={{ marginTop: Spacing.xs }} />
                ) : null}
              </>
            ) : (
              <View style={styles.centerBox}>
                <ActivityIndicator color={Colors.surface} />
                <Text style={styles.overlaySub}>Preparing camera...</Text>
              </View>
            )}
          </View>

          {decisionState === 'MANUAL_REVIEW' ? (
            <View style={styles.reviewBox}>
              <Text style={styles.reviewTitle}>Pending Verification Review</Text>
              <Text style={styles.reviewSub}>
                {reviewReason ||
                  'Your verification evidence has been submitted for safety review.'}
              </Text>
              <View style={styles.reviewActions}>
                <SecondaryButton
                  title="Check Status"
                  onPress={handlePollReviewStatus}
                  disabled={busy}
                  compact
                  style={{ flex: 1 }}
                />
                <PrimaryButton
                  title="Retry Check"
                  onPress={() => void initializeBiometricRun(sessionInfo?.verificationId)}
                  loading={busy}
                  compact
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          ) : decisionState === 'RETRY_REQUIRED' || decisionState === 'FAILED' ? (
            <PrimaryButton
              title="Retry Verification"
              onPress={() => void initializeBiometricRun(sessionInfo?.verificationId)}
              loading={busy}
              style={{ marginTop: Spacing.md, marginBottom: Spacing.xl }}
            />
          ) : null}
        </>
      )}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  title: {
    ...Typography.h1,
    color: Colors.textPrimary,
    marginBottom: Spacing.xxs,
  },
  subtitle: {
    ...Typography.body,
    color: Colors.textSecondary,
    marginBottom: Spacing.lg,
  },
  consentCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.lg,
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    ...Shadows.card,
  },
  consentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  consentHeading: {
    ...Typography.h3,
    color: Colors.textPrimary,
  },
  consentItem: {
    ...Typography.body,
    color: Colors.textSecondary,
  },
  padNote: {
    ...Typography.caption,
    color: Colors.textMuted,
    marginTop: Spacing.xs,
  },
  cameraCard: {
    backgroundColor: Colors.surfaceDark,
    borderRadius: Radii.xl,
    paddingVertical: Spacing.xl,
    paddingHorizontal: Spacing.lg,
    alignItems: 'center',
    minHeight: 360,
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  ovalWrapper: {
    width: 224,
    height: 274,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  ovalMask: {
    width: 220,
    height: 270,
    borderRadius: 135,
    overflow: 'hidden',
    backgroundColor: '#1E1615',
  },
  ovalRing: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 137,
    borderWidth: 4,
  },
  cameraFeed: {
    position: 'absolute',
    top: -3,
    left: -3,
    right: -3,
    bottom: -3,
  },
  stateBadge: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  stateBadgeText: {
    ...Typography.captionBold,
    color: Colors.surface,
  },
  stepProgress: {
    ...Typography.captionBold,
    color: Colors.accent,
  },
  promptText: {
    ...Typography.h3,
    color: Colors.textOnPrimary,
    textAlign: 'center',
  },
  helperHint: {
    ...Typography.caption,
    color: 'rgba(255,255,255,0.72)',
    textAlign: 'center',
    paddingHorizontal: Spacing.sm,
  },
  centerBox: {
    alignItems: 'center',
    gap: Spacing.xs,
  },
  overlayTitle: {
    ...Typography.h3,
    color: Colors.surface,
    textAlign: 'center',
  },
  overlaySub: {
    ...Typography.body,
    color: Colors.border,
    textAlign: 'center',
  },
  reviewBox: {
    marginTop: Spacing.md,
    backgroundColor: Colors.warningSurface,
    padding: Spacing.md,
    borderRadius: Radii.lg,
    gap: Spacing.xs,
    marginBottom: Spacing.xl,
  },
  reviewTitle: {
    ...Typography.h3,
    color: Colors.textPrimary,
  },
  reviewSub: {
    ...Typography.body,
    color: Colors.textSecondary,
  },
  reviewActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  resultCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.lg,
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    ...Shadows.card,
  },
  resultTitle: {
    ...Typography.h1,
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  resultSub: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
});
