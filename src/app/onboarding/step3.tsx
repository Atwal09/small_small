import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Easing,
  Image,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { ScreenContainer } from '../../components/ScreenContainer';
import { OnboardingHeader } from '../../components/OnboardingHeader';
import { PrimaryButton, SecondaryButton } from '../../components/Buttons';
import { VerifiedBadge } from '../../components/VerifiedBadge';
import { useApp } from '../../store/AppContext';
import { Colors, Radii, Shadows, Spacing, Typography } from '../../theme/tokens';

type ScanPhase = 'idle' | 'center' | 'left' | 'right' | 'retry' | 'saving' | 'done';

export default function OnboardingStep3() {
  const { currentUser, checkLivenessFrame, verifySelfie, setOnboardingStage } =
    useApp();
  const [permission, requestPermission] = useCameraPermissions();

  const [phase, setPhase] = useState<ScanPhase>('idle');
  const [statusLabel, setStatusLabel] = useState('Look straight at the camera');
  const [retryMessage, setRetryMessage] = useState<string | null>(null);
  const [faceDetectedState, setFaceDetectedState] = useState<boolean | null>(null);
  const [mlEstimate, setMlEstimate] = useState<{
    gender: string;
    age: number;
  } | null>(null);
  const [capturedPhotoUri, setCapturedPhotoUri] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const cameraRef = useRef<CameraView>(null);
  const mountedRef = useRef(true);

  const [arrowAnim] = useState(() => new Animated.Value(0));
  const [scanLineAnim] = useState(() => new Animated.Value(0));
  const [ringPulseAnim] = useState(() => new Animated.Value(1));

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Industry-grade directional arrow & scanner sweep animation
  useEffect(() => {
    arrowAnim.stopAnimation();
    scanLineAnim.stopAnimation();
    ringPulseAnim.stopAnimation();

    if (phase === 'left') {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(arrowAnim, {
            toValue: -28,
            duration: 650,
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

    if (phase === 'right') {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(arrowAnim, {
            toValue: 28,
            duration: 650,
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

    if (phase === 'center') {
      const scanLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(scanLineAnim, {
            toValue: 1,
            duration: 950,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
          Animated.timing(scanLineAnim, {
            toValue: 0,
            duration: 950,
            easing: Easing.inOut(Easing.sin),
            useNativeDriver: true,
          }),
        ]),
      );
      const pulseLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(ringPulseAnim, {
            toValue: 1.04,
            duration: 600,
            useNativeDriver: true,
          }),
          Animated.timing(ringPulseAnim, {
            toValue: 1,
            duration: 600,
            useNativeDriver: true,
          }),
        ]),
      );
      scanLoop.start();
      pulseLoop.start();
      return () => {
        scanLoop.stop();
        pulseLoop.stop();
      };
    }

    arrowAnim.setValue(0);
    scanLineAnim.setValue(0);
    ringPulseAnim.setValue(1);
  }, [phase, arrowAnim, scanLineAnim, ringPulseAnim]);

  const handleSkip = async () => {
    setLoading(true);
    try {
      await setOnboardingStage('complete');
      router.replace('/(tabs)/discover');
    } catch (err) {
      Alert.alert(
        'Connection Error',
        err instanceof Error ? err.message : 'Unable to continue.',
      );
    } finally {
      setLoading(false);
    }
  };

  const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

  const handleStartVerification = async () => {
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) return;
    }

    setLoading(true);
    setRetryMessage(null);
    setFaceDetectedState(null);

    try {
      // 1. Center Face & ML Estimation
      setPhase('center');
      setStatusLabel('Look straight at the camera');
      await pause(1100);
      const centerSnap = await cameraRef.current
        ?.takePictureAsync({ quality: 0.25, base64: true })
        .catch(() => null);

      if (!mountedRef.current) return;
      if (!centerSnap?.base64) {
        setFaceDetectedState(false);
        setRetryMessage('Camera frame unavailable. Try again in clear lighting.');
        setPhase('retry');
        return;
      }

      setCapturedPhotoUri(centerSnap.uri);
      const centerCheck = await checkLivenessFrame({
        step: 'center',
        frameBase64: centerSnap.base64,
      });

      if (!mountedRef.current) return;
      if (!centerCheck.faceDetected || centerCheck.retry) {
        setFaceDetectedState(false);
        setRetryMessage(centerCheck.message);
        setPhase('retry');
        return;
      }

      setFaceDetectedState(true);
      setMlEstimate({
        gender: centerCheck.estimatedGender || currentUser.gender,
        age: centerCheck.estimatedAge || currentUser.age,
      });

      // 2. Smooth Left Turn Check
      setPhase('left');
      setStatusLabel('Slowly turn your face to the left');
      await pause(1500);
      const leftSnap = await cameraRef.current
        ?.takePictureAsync({ quality: 0.25, base64: true })
        .catch(() => null);

      if (!mountedRef.current) return;
      if (!leftSnap?.base64) {
        setFaceDetectedState(false);
        setRetryMessage('Could not capture left pose. Try again.');
        setPhase('retry');
        return;
      }

      const leftCheck = await checkLivenessFrame({
        step: 'left',
        frameBase64: leftSnap.base64,
        prevFrameBase64: centerSnap.base64,
      });
      if (!mountedRef.current) return;
      if (!leftCheck.faceDetected || leftCheck.retry) {
        setFaceDetectedState(false);
        setRetryMessage(leftCheck.message);
        setPhase('retry');
        return;
      }

      // 3. Smooth Right Turn Check
      setPhase('right');
      setStatusLabel('Now slowly turn your face to the right');
      await pause(1500);
      const rightSnap = await cameraRef.current
        ?.takePictureAsync({ quality: 0.25, base64: true })
        .catch(() => null);

      if (!mountedRef.current) return;
      if (!rightSnap?.base64) {
        setFaceDetectedState(false);
        setRetryMessage('Could not capture right pose. Try again.');
        setPhase('retry');
        return;
      }

      const rightCheck = await checkLivenessFrame({
        step: 'right',
        frameBase64: rightSnap.base64,
        prevFrameBase64: centerSnap.base64,
      });
      if (!mountedRef.current) return;
      if (!rightCheck.faceDetected || rightCheck.retry) {
        setFaceDetectedState(false);
        setRetryMessage(rightCheck.message);
        setPhase('retry');
        return;
      }

      // 4. Persist Verification
      setPhase('saving');
      setStatusLabel('Confirming verification...');
      const res = await verifySelfie(['center', 'blink', 'left', 'right']);
      if (!mountedRef.current) return;

      setMlEstimate({
        gender: res.livenessSummary?.gender || mlEstimate?.gender || currentUser.gender,
        age: res.livenessSummary?.age || mlEstimate?.age || currentUser.age,
      });
      setPhase('done');
    } catch (err) {
      if (!mountedRef.current) return;
      setPhase('retry');
      setRetryMessage(
        err instanceof Error ? err.message : 'Verification failed. Try again.',
      );
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  };

  const scanY = scanLineAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-95, 95],
  });

  if (phase === 'done') {
    return (
      <ScreenContainer scroll constrainFormWidth>
        <OnboardingHeader step={3} onBack={() => setPhase('idle')} />

        <View style={styles.confirmedCard}>
          <View style={styles.confirmedAvatarWrap}>
            {capturedPhotoUri || currentUser.photos[0] ? (
              <Image
                source={{ uri: capturedPhotoUri || currentUser.photos[0] }}
                style={styles.confirmedAvatar}
              />
            ) : (
              <View style={[styles.confirmedAvatar, styles.cameraPlaceholder]}>
                <Ionicons name="person" size={44} color={Colors.primary} />
              </View>
            )}
            <View style={styles.confirmedCheckBadge}>
              <Ionicons name="checkmark" size={18} color={Colors.textOnPrimary} />
            </View>
          </View>

          <VerifiedBadge label="Face & Identity Verified" />

          <Text style={styles.confirmedTitle}>
            Verified, {currentUser.firstName || 'you'}!
          </Text>

          {mlEstimate ? (
            <View style={styles.mlRow}>
              <View style={styles.mlPill}>
                <Ionicons name="scan-outline" size={14} color={Colors.primary} />
                <Text style={styles.mlText}>
                  {mlEstimate.gender} · Est. Age {mlEstimate.age}
                </Text>
              </View>
            </View>
          ) : null}

          <Text style={styles.confirmedSub}>
            Live face movement & age check completed. Your verified badge is now active.
          </Text>
        </View>

        <PrimaryButton
          title="Continue to Discover"
          onPress={() => router.replace('/(tabs)/discover')}
          style={{ marginTop: Spacing.lg, marginBottom: Spacing.xl }}
        />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer scroll constrainFormWidth>
      <OnboardingHeader
        step={3}
        onBack={() => router.back()}
        rightLabel="Skip"
        onRightPress={handleSkip}
      />

      <Text style={styles.title}>Selfie verification</Text>
      <Text style={styles.subtitle}>
        Quick face check to confirm your profile and earn a verified badge.
      </Text>

      <View style={styles.cameraCard}>
        {!permission?.granted ? (
          <View style={styles.permissionBox}>
            <View style={styles.permissionIcon}>
              <Ionicons name="camera-outline" size={38} color={Colors.surface} />
            </View>
            <Text style={styles.permissionTitle}>Camera access needed</Text>
            <Text style={styles.permissionBody}>
              Enable your front camera to run the quick face verification check.
            </Text>
            <SecondaryButton
              title="Enable Camera"
              onPress={requestPermission}
              compact
              style={{ marginTop: Spacing.sm }}
            />
          </View>
        ) : (
          <>
            <Animated.View
              style={[
                styles.ovalFrame,
                {
                  transform: [{ scale: ringPulseAnim }],
                  borderColor:
                    phase === 'retry'
                      ? Colors.error
                      : faceDetectedState
                        ? Colors.success
                        : Colors.accent,
                },
              ]}
            >
              <CameraView ref={cameraRef} style={styles.cameraFeed} facing="front" />
              {phase === 'center' ? (
                <Animated.View
                  pointerEvents="none"
                  style={[styles.scanBeam, { transform: [{ translateY: scanY }] }]}
                />
              ) : null}
            </Animated.View>

            {/* Live Status Pill: Face detected / No face detected / ML Guess */}
            <View style={styles.statusGroup}>
              <View
                style={[
                  styles.statusBadge,
                  phase === 'retry'
                    ? { backgroundColor: Colors.error }
                    : faceDetectedState
                      ? { backgroundColor: Colors.success }
                      : { backgroundColor: 'rgba(255,255,255,0.16)' },
                ]}
              >
                <Ionicons
                  name={
                    phase === 'retry'
                      ? 'alert-circle'
                      : faceDetectedState
                        ? 'checkmark-circle'
                        : 'scan-outline'
                  }
                  size={15}
                  color={Colors.textOnPrimary}
                />
                <Text style={styles.statusBadgeText}>
                  {phase === 'retry'
                    ? 'No face / Turn not detected'
                    : faceDetectedState
                      ? `Face detected${
                          mlEstimate
                            ? ` · ${mlEstimate.gender}, ~${mlEstimate.age}`
                            : ''
                        }`
                      : 'Camera ready'}
                </Text>
              </View>

              {/* Smooth Directional Arrow Prompt */}
              {phase === 'left' || phase === 'right' ? (
                <Animated.View
                  style={[
                    styles.arrowBanner,
                    { transform: [{ translateX: arrowAnim }] },
                  ]}
                >
                  <Ionicons
                    name={phase === 'left' ? 'arrow-back' : 'arrow-forward'}
                    size={26}
                    color={Colors.accent}
                  />
                </Animated.View>
              ) : null}

              <Text style={styles.promptText}>
                {retryMessage || statusLabel}
              </Text>
            </View>
          </>
        )}
      </View>

      {permission?.granted ? (
        <PrimaryButton
          title={
            loading
              ? 'Verifying...'
              : phase === 'retry'
                ? 'Try Again'
                : 'Start Verification'
          }
          onPress={handleStartVerification}
          loading={loading}
          style={{ marginTop: Spacing.md, marginBottom: Spacing.xl }}
        />
      ) : null}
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
  cameraCard: {
    backgroundColor: Colors.surfaceDark,
    borderRadius: Radii.xl,
    paddingVertical: Spacing.xl,
    paddingHorizontal: Spacing.lg,
    alignItems: 'center',
    minHeight: 350,
    justifyContent: 'center',
  },
  permissionBox: {
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.md,
  },
  permissionIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xs,
  },
  permissionTitle: {
    ...Typography.h3,
    color: Colors.surface,
  },
  permissionBody: {
    ...Typography.caption,
    color: 'rgba(255,255,255,0.75)',
    textAlign: 'center',
  },
  ovalFrame: {
    width: 196,
    height: 236,
    borderRadius: 118,
    borderWidth: 3,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  cameraFeed: {
    width: '100%',
    height: '100%',
  },
  cameraPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surfaceTinted,
  },
  scanBeam: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: Colors.accent,
  },
  statusGroup: {
    alignItems: 'center',
    marginTop: Spacing.md,
    gap: Spacing.xs,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  statusBadgeText: {
    ...Typography.captionBold,
    color: Colors.textOnPrimary,
  },
  arrowBanner: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  promptText: {
    ...Typography.bodyMedium,
    color: Colors.surface,
    textAlign: 'center',
    marginTop: 2,
  },
  confirmedCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    gap: Spacing.md,
    marginTop: Spacing.md,
    ...Shadows.elevated,
  },
  confirmedAvatarWrap: {
    position: 'relative',
  },
  confirmedAvatar: {
    width: 112,
    height: 112,
    borderRadius: 56,
    borderWidth: 3,
    borderColor: Colors.success,
  },
  confirmedCheckBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.success,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Colors.surface,
  },
  confirmedTitle: {
    ...Typography.h1,
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  mlRow: {
    flexDirection: 'row',
    justifyContent: 'center',
  },
  mlPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.surfaceTinted,
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radii.pill,
  },
  mlText: {
    ...Typography.label,
    color: Colors.primary,
  },
  confirmedSub: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
});
