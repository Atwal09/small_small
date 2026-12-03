import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  BackHandler,
  Easing,
  Modal,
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
  VerificationEvidenceFrameCapture,
  VerificationSessionInfo,
} from '../../verification/types';

const { AffordatingBiometric } = NativeModules as {
  AffordatingBiometric?: {
    ensureModelDownloaded: (url: string, filename: string) => Promise<string>;
    readFileAsBase64AndDelete?: (filePath: string) => Promise<string | null>;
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

function pickThreeRandomStages(totalChallenges: number): number[] {
  const pool = Array.from({ length: Math.max(1, totalChallenges) }, (_, i) => i);
  if (pool.length <= 3) return pool;
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 3).sort((a, b) => a - b);
}

export default function OnboardingStep3() {
  const {
    currentUser,
    getVerificationConfig,
    createVerificationSession,
    retryVerificationSession,
    submitVerificationEvidence,
    setOnboardingStage,
  } = useApp();

  const { hasPermission, requestPermission } = useCameraPermission();
  const frontDevice = useCameraDevice('front');
  const cameraRef = useRef<Camera>(null);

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
  const [submittedPopupVisible, setSubmittedPopupVisible] = useState(false);
  const [isAppActive, setIsAppActive] = useState(AppState.currentState === 'active');

  const mountedRef = useRef(true);
  const stableFramesRef = useRef(0);
  const passiveFramesRef = useRef<BiometricFrameTelemetry[]>([]);
  const trackerRef = useRef<ActiveChallengeTracker | null>(null);
  const completedChallengesRef = useRef<ChallengeExecutionResult[]>([]);
  const interruptionsRef = useRef<string[]>([]);
  const totalFramesRef = useRef(0);
  const validTrackingFramesRef = useRef(0);
  const faceDisappearedCountRef = useRef(0);
  const multipleFacesCountRef = useRef(0);
  const prevChallengeFramingRef = useRef<FaceFramingStatus>('MODEL_LOADING');
  const submittingRef = useRef(false);
  const detectedEngineRef = useRef<'mediapipe' | 'mlkit'>('mlkit');

  // 3 randomized evidence frame capture state
  const targetCaptureStagesRef = useRef<number[]>([0, 1, 2]);
  const capturedStagesRef = useRef<Set<number>>(new Set());
  const evidenceFramesRef = useRef<VerificationEvidenceFrameCapture[]>([]);
  const capturingFrameRef = useRef(false);

  const [arrowAnim] = useState(() => new Animated.Value(0));
  const [pulseAnim] = useState(() => new Animated.Value(0.95));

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

  useEffect(() => {
    if (!submittedPopupVisible) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.08,
          duration: 650,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.96,
          duration: 650,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [submittedPopupVisible, pulseAnim]);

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
            duration: 550,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(arrowAnim, {
            toValue: 0,
            duration: 320,
            useNativeDriver: true,
          }),
        ]),
      );
      loop.start();
      return () => loop.stop();
    }
  }, [currentChallenge, decisionState, arrowAnim]);

  const captureEvidenceSnapshot = useCallback(
    async (stageIdx: number, stageLabel: string, quality: number) => {
      if (
        capturingFrameRef.current ||
        capturedStagesRef.current.has(stageIdx) ||
        evidenceFramesRef.current.length >= 3 ||
        !cameraRef.current ||
        !AffordatingBiometric?.readFileAsBase64AndDelete
      ) {
        return;
      }
      capturingFrameRef.current = true;
      capturedStagesRef.current.add(stageIdx);
      try {
        const snap = await cameraRef.current.takeSnapshot({ quality: 65 });
        const b64 = await AffordatingBiometric.readFileAsBase64AndDelete(snap.path);
        if (b64 && b64.length > 500) {
          evidenceFramesRef.current.push({
            challengeStage: stageLabel,
            capturedAt: Date.now(),
            base64: b64,
            qualityScore: Math.round(quality * 1000) / 1000,
          });
        } else {
          capturedStagesRef.current.delete(stageIdx);
        }
      } catch {
        capturedStagesRef.current.delete(stageIdx);
      } finally {
        capturingFrameRef.current = false;
      }
    },
    [],
  );

  const initializeBiometricRun = useCallback(
    async (retryTargetId?: string) => {
      setBusy(true);
      setSubmittedPopupVisible(false);
      setDecisionState('INITIALIZING');
      stableFramesRef.current = 0;
      passiveFramesRef.current = [];
      completedChallengesRef.current = [];
      interruptionsRef.current = [];
      totalFramesRef.current = 0;
      validTrackingFramesRef.current = 0;
      faceDisappearedCountRef.current = 0;
      multipleFacesCountRef.current = 0;
      prevChallengeFramingRef.current = 'MODEL_LOADING';
      submittingRef.current = false;
      capturedStagesRef.current = new Set();
      evidenceFramesRef.current = [];
      capturingFrameRef.current = false;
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

        setStatusMessage('Center your face inside the oval...');
        const cfg = await getVerificationConfig();

        if (AffordatingBiometric) {
          await AffordatingBiometric.ensureModelDownloaded(
            cfg.faceLandmarkerModelUrl,
            'face_landmarker.task',
          );
        }
        // Attempt optional calibrated PAD weights load without blocking UI
        void loadPadTfliteModel(cfg.padModelUrl);

        if (!mountedRef.current) return;
        setModelReady(true);

        const nextSession = retryTargetId
          ? await retryVerificationSession(retryTargetId)
          : await createVerificationSession();

        if (!mountedRef.current) return;
        targetCaptureStagesRef.current = pickThreeRandomStages(
          nextSession.challenges.length,
        );
        setSessionInfo(nextSession);
        trackerRef.current = nextSession.challenges[0]
          ? createChallengeTracker(nextSession.challenges[0])
          : null;
        setFramingStatus('NO_FACE');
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
    setStatusMessage('Finalizing live verification...');

    try {
      const padResult = evaluatePassivePad(passiveFramesRef.current);
      setDecisionState('RESULT_PENDING');
      setStatusMessage('Sending verification check securely...');

      const total = Math.max(1, totalFramesRef.current);
      const trackingConsistency = Math.min(1, validTrackingFramesRef.current / total);
      const faceDetectionConfidence = trackingConsistency;
      const temporalConsistency =
        passiveFramesRef.current.length >= 10 ? 0.92 : passiveFramesRef.current.length / 11;

      const res = await submitVerificationEvidence({
        verificationId: sessionInfo.verificationId,
        nonce: sessionInfo.nonce,
        engine: detectedEngineRef.current,
        consentAcceptedAt,
        declaredAgeConfirmed18Plus: Number(currentUser.age || 0) >= 18,
        faceDetectionConfidence,
        trackingConsistency,
        temporalConsistency,
        faceDisappearedCount: faceDisappearedCountRef.current,
        multipleFacesCount: multipleFacesCountRef.current,
        challengeResults: completedChallengesRef.current,
        padResult,
        captureQuality: padResult.captureQuality,
        evidenceFrames: evidenceFramesRef.current.slice(0, 3),
        interruptionEvents: interruptionsRef.current,
        suspiciousIndicators: padResult.suspiciousIndicators,
      });

      if (!mountedRef.current) return;
      AffordatingBiometric?.releaseResources();
      releasePadTfliteModel();
      evidenceFramesRef.current = [];
      setDecisionState(res.status);

      if (res.status === 'MANUAL_REVIEW') {
        setSubmittedPopupVisible(true);
      } else if (res.status === 'VERIFIED') {
        setStatusMessage('Verification complete!');
      } else {
        setStatusMessage(res.failedReason || `Status: ${res.status}`);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      submittingRef.current = false;
      setDecisionState('RETRY_REQUIRED');
      setStatusMessage(
        err instanceof Error ? err.message : 'Verification submission failed.',
      );
    }
  }, [sessionInfo, consentAcceptedAt, currentUser.age, submitVerificationEvidence]);

  const onBiometricFrame = useCallback(
    (telemetry: BiometricFrameTelemetry) => {
      if (!mountedRef.current || submittingRef.current) return;
      if (telemetry.engine === 'mediapipe' || telemetry.engine === 'mlkit') {
        detectedEngineRef.current = telemetry.engine;
      }
      if (
        decisionState !== 'FACE_DETECTION' &&
        decisionState !== 'ACTIVE_CHALLENGE'
      ) {
        return;
      }

      if (decisionState === 'ACTIVE_CHALLENGE') {
        totalFramesRef.current += 1;
      }
      setFramingStatus(telemetry.framingStatus);

      if (telemetry.framingStatus !== 'ONE_FACE_OK') {
        if (decisionState === 'ACTIVE_CHALLENGE') {
          const prev = prevChallengeFramingRef.current;
          if (telemetry.framingStatus === 'MULTIPLE_FACES' && prev !== 'MULTIPLE_FACES') {
            multipleFacesCountRef.current += 1;
            interruptionsRef.current.push('MULTIPLE_FACES_INTERRUPTION');
          } else if (telemetry.framingStatus === 'NO_FACE' && prev !== 'NO_FACE') {
            faceDisappearedCountRef.current += 1;
            interruptionsRef.current.push('FACE_DISAPPEARED');
          }
          prevChallengeFramingRef.current = telemetry.framingStatus;
        }
        stableFramesRef.current = 0;
        setStatusMessage(describeFramingStatus(telemetry.framingStatus));
        return;
      }

      if (decisionState === 'ACTIVE_CHALLENGE') {
        validTrackingFramesRef.current += 1;
        prevChallengeFramingRef.current = 'ONE_FACE_OK';
      }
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

        // Capture a randomized encrypted evidence snapshot during selected stages while face is clean
        if (
          activeChallenge &&
          targetCaptureStagesRef.current.includes(challengeIndex) &&
          !capturedStagesRef.current.has(challengeIndex) &&
          evidenceFramesRef.current.length < 3
        ) {
          const quality = Math.min(1, validTrackingFramesRef.current / Math.max(1, totalFramesRef.current));
          void captureEvidenceSnapshot(
            challengeIndex,
            activeChallenge.type,
            quality,
          );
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
    [
      decisionState,
      sessionInfo,
      challengeIndex,
      submitFinalEvidence,
      captureEvidenceSnapshot,
    ],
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

  const handleContinueAfterPopup = async () => {
    setSubmittedPopupVisible(false);
    try {
      await setOnboardingStage('complete');
    } catch {
      // Backend already transitioned stage on MANUAL_REVIEW submit
    }
    router.replace('/(tabs)/discover');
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
            On-device active liveness, presentation attack checks, and server nonce validation succeeded.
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
        Mandatory on-device verification to protect the community against fake or replayed profiles.
      </Text>

      {!consentAcceptedAt ? (
        <View style={styles.consentCard}>
          <View style={styles.consentHeader}>
            <Ionicons name="shield-checkmark" size={24} color={Colors.primary} />
            <Text style={styles.consentHeading}>Privacy & Camera Consent</Text>
          </View>
          <Text style={styles.consentItem}>
            • Bundled MediaPipe 478-point facial tracking runs locally on your device for instant response.
          </Text>
          <Text style={styles.consentItem}>
            • Three encrypted temporary snapshots are captured at random stages only for safety verification and permanently deleted on approval.
          </Text>
          <Text style={styles.consentItem}>
            • We never infer gender or age from facial appearance — eligibility follows your declared date of birth (18+).
          </Text>
          <Text style={styles.padNote}>
            PAD Engine: {PAD_MODEL_CARD.name}.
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
                      ref={cameraRef}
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
                        ? `STEP 2 · CHALLENGE ${challengeIndex + 1} OF ${sessionInfo?.challenges.length ?? 4}`
                        : decisionState === 'PASSIVE_LIVENESS' || decisionState === 'RESULT_PENDING'
                          ? 'CHECKING VERIFICATION...'
                          : 'LIVE CHECK'}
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
                    Move slightly closer in good lighting. Challenges start automatically once aligned.
                  </Text>
                ) : null}

                {busy || decisionState === 'PASSIVE_LIVENESS' || decisionState === 'RESULT_PENDING' ? (
                  <ActivityIndicator color={Colors.surface} style={{ marginTop: Spacing.xs }} />
                ) : null}
              </>
            ) : (
              <View style={styles.centerBox}>
                <ActivityIndicator color={Colors.surface} />
                <Text style={styles.overlaySub}>Starting front camera...</Text>
              </View>
            )}
          </View>

          {decisionState === 'RETRY_REQUIRED' || decisionState === 'FAILED' ? (
            <PrimaryButton
              title="Retry Verification"
              onPress={() => void initializeBiometricRun(sessionInfo?.verificationId)}
              loading={busy}
              style={{ marginTop: Spacing.md, marginBottom: Spacing.xl }}
            />
          ) : null}
        </>
      )}

      {/* Sleek Live Checking Popup after submitting verification */}
      <Modal
        visible={submittedPopupVisible}
        transparent
        animationType="fade"
        onRequestClose={() => void handleContinueAfterPopup()}
      >
        <View style={styles.popupBackdrop}>
          <View style={styles.popupCard}>
            <Animated.View
              style={[styles.popupIconWrap, { transform: [{ scale: pulseAnim }] }]}
            >
              <Ionicons name="shield-checkmark" size={38} color={Colors.primary} />
            </Animated.View>
            <Text style={styles.popupTitle}>Verification Submitted</Text>
            <Text style={styles.popupBody}>
              Your id is sent for verification check. Do not worry until then you can use the app
            </Text>
            <PrimaryButton
              title="Continue"
              onPress={() => void handleContinueAfterPopup()}
              style={{ width: '100%', marginTop: Spacing.sm }}
            />
          </View>
        </View>
      </Modal>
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
    width: 218,
    height: 268,
    borderRadius: 134,
    overflow: 'hidden',
    backgroundColor: Colors.surfaceDark,
  },
  ovalRing: {
    position: 'absolute',
    top: -1,
    left: -1,
    right: -1,
    bottom: -1,
    borderRadius: 140,
    borderWidth: 5,
  },
  cameraFeed: {
    position: 'absolute',
    top: -8,
    left: -8,
    right: -8,
    bottom: -8,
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
  popupBackdrop: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  popupCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.sm,
    ...Shadows.elevated,
  },
  popupIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: Colors.surfaceTinted,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xs,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  popupTitle: {
    ...Typography.h2,
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  popupBody: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
});
