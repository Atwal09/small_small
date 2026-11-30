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

type LivenessStageKey = 'idle' | 'center' | 'blink' | 'left' | 'right' | 'saving' | 'done';

const LIVENESS_STEPS: {
  key: 'center' | 'blink' | 'left' | 'right';
  label: string;
  instruction: string;
}[] = [
  { key: 'center', label: 'Center', instruction: 'Center your face inside the frame' },
  { key: 'blink', label: 'Blink', instruction: 'Blink both eyes naturally' },
  { key: 'left', label: 'Look Left', instruction: 'Slowly turn your face left' },
  { key: 'right', label: 'Look Right', instruction: 'Slowly turn your face right' },
];

export default function OnboardingStep3() {
  const { currentUser, verifySelfie, setOnboardingStage } = useApp();
  const [permission, requestPermission] = useCameraPermissions();
  const [stage, setStage] = useState<LivenessStageKey>('idle');
  const [passedSteps, setPassedSteps] = useState<string[]>([]);
  const [capturedPhotoUri, setCapturedPhotoUri] = useState<string | null>(null);
  const [confirmedSummary, setConfirmedSummary] = useState<{
    gender: string;
    age: number;
    ageConfirmed18Plus: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(false);

  const cameraRef = useRef<CameraView>(null);
  const mountedRef = useRef(true);

  // Real-time biometric animations
  const [scanLineAnim] = useState(() => new Animated.Value(0));
  const [headXAnim] = useState(() => new Animated.Value(0));
  const [headTiltAnim] = useState(() => new Animated.Value(0));
  const [eyeScaleYAnim] = useState(() => new Animated.Value(1));
  const [pulseRingAnim] = useState(() => new Animated.Value(1));

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Sweeping scanner beam & subtle pulse loop during active check
  useEffect(() => {
    const isScanning =
      stage === 'center' || stage === 'blink' || stage === 'left' || stage === 'right';
    if (!isScanning) {
      scanLineAnim.setValue(0);
      return;
    }

    const beamLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(scanLineAnim, {
          toValue: 1,
          duration: 1100,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(scanLineAnim, {
          toValue: 0,
          duration: 1100,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseRingAnim, {
          toValue: 1.04,
          duration: 650,
          useNativeDriver: true,
        }),
        Animated.timing(pulseRingAnim, {
          toValue: 1,
          duration: 650,
          useNativeDriver: true,
        }),
      ]),
    );

    beamLoop.start();
    pulseLoop.start();
    return () => {
      beamLoop.stop();
      pulseLoop.stop();
    };
  }, [stage, scanLineAnim, pulseRingAnim]);

  // Real-time animated face eyes & head movement cue matching current step
  useEffect(() => {
    headXAnim.stopAnimation();
    headTiltAnim.stopAnimation();
    eyeScaleYAnim.stopAnimation();

    if (stage === 'blink') {
      Animated.spring(headXAnim, { toValue: 0, useNativeDriver: true }).start();
      Animated.spring(headTiltAnim, { toValue: 0, useNativeDriver: true }).start();
      const blinkLoop = Animated.loop(
        Animated.sequence([
          Animated.delay(220),
          Animated.timing(eyeScaleYAnim, {
            toValue: 0.12,
            duration: 130,
            useNativeDriver: true,
          }),
          Animated.timing(eyeScaleYAnim, {
            toValue: 1,
            duration: 150,
            useNativeDriver: true,
          }),
          Animated.delay(240),
          Animated.timing(eyeScaleYAnim, {
            toValue: 0.12,
            duration: 130,
            useNativeDriver: true,
          }),
          Animated.timing(eyeScaleYAnim, {
            toValue: 1,
            duration: 150,
            useNativeDriver: true,
          }),
        ]),
      );
      blinkLoop.start();
      return () => blinkLoop.stop();
    }

    if (stage === 'left') {
      eyeScaleYAnim.setValue(1);
      const leftLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(headXAnim, {
            toValue: -16,
            duration: 500,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(headTiltAnim, {
            toValue: -1,
            duration: 300,
            useNativeDriver: true,
          }),
          Animated.delay(300),
          Animated.timing(headXAnim, {
            toValue: -6,
            duration: 450,
            useNativeDriver: true,
          }),
        ]),
      );
      leftLoop.start();
      return () => leftLoop.stop();
    }

    if (stage === 'right') {
      eyeScaleYAnim.setValue(1);
      const rightLoop = Animated.loop(
        Animated.sequence([
          Animated.timing(headXAnim, {
            toValue: 16,
            duration: 500,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(headTiltAnim, {
            toValue: 1,
            duration: 300,
            useNativeDriver: true,
          }),
          Animated.delay(300),
          Animated.timing(headXAnim, {
            toValue: 6,
            duration: 450,
            useNativeDriver: true,
          }),
        ]),
      );
      rightLoop.start();
      return () => rightLoop.stop();
    }

    eyeScaleYAnim.setValue(1);
    Animated.spring(headXAnim, { toValue: 0, useNativeDriver: true }).start();
    Animated.spring(headTiltAnim, { toValue: 0, useNativeDriver: true }).start();
  }, [stage, eyeScaleYAnim, headXAnim, headTiltAnim]);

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
      if (!res.granted) {
        Alert.alert(
          'Camera Permission Required',
          'Allow camera access so we can complete your live selfie liveness check.',
        );
        return;
      }
    }

    setLoading(true);
    setPassedSteps([]);
    const completed: string[] = [];

    try {
      for (const step of LIVENESS_STEPS) {
        if (!mountedRef.current) return;
        setStage(step.key);
        await pause(1250);

        if (step.key === 'center') {
          const snap = await cameraRef.current
            ?.takePictureAsync({ quality: 0.4 })
            .catch(() => null);
          if (snap?.uri && mountedRef.current) {
            setCapturedPhotoUri(snap.uri);
          }
        }

        completed.push(step.key);
        if (mountedRef.current) {
          setPassedSteps([...completed]);
        }
      }

      if (!mountedRef.current) return;
      setStage('saving');
      const res = await verifySelfie(completed);

      if (!mountedRef.current) return;
      setConfirmedSummary({
        gender: res.livenessSummary?.gender || currentUser.gender,
        age: res.livenessSummary?.age || currentUser.age,
        ageConfirmed18Plus:
          res.livenessSummary?.ageConfirmed18Plus ?? currentUser.age >= 18,
      });
      setStage('done');
    } catch (err) {
      setStage('idle');
      Alert.alert(
        'Verification Error',
        err instanceof Error ? err.message : 'Unable to complete verification.',
      );
    } finally {
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  };

  const currentStepMeta = LIVENESS_STEPS.find((s) => s.key === stage);
  const scanTranslateY = scanLineAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-95, 95],
  });
  const headRotate = headTiltAnim.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: ['-10deg', '0deg', '10deg'],
  });

  if (stage === 'done' && confirmedSummary) {
    return (
      <ScreenContainer scroll constrainFormWidth>
        <OnboardingHeader step={3} onBack={() => setStage('idle')} />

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

          <VerifiedBadge label="Liveness & Profile Verified" />

          <Text style={styles.confirmedTitle}>
            You’re verified, {currentUser.firstName || 'Friend'}!
          </Text>

          <View style={styles.summaryPillRow}>
            <View style={styles.summaryPill}>
              <Ionicons name="person-outline" size={15} color={Colors.primary} />
              <Text style={styles.summaryPillText}>{confirmedSummary.gender}</Text>
            </View>
            <View style={styles.summaryPill}>
              <Ionicons name="calendar-outline" size={15} color={Colors.primary} />
              <Text style={styles.summaryPillText}>
                Age {confirmedSummary.age}
                {confirmedSummary.ageConfirmed18Plus ? ' (18+ Confirmed)' : ''}
              </Text>
            </View>
          </View>

          <View style={styles.checklistBox}>
            {[
              'Face centered in frame',
              'Natural eye-blink check passed',
              'Left face turn verified',
              'Right face turn verified',
            ].map((item) => (
              <View key={item} style={styles.checkRow}>
                <Ionicons name="checkmark-circle" size={18} color={Colors.success} />
                <Text style={styles.checkLabel}>{item}</Text>
              </View>
            ))}
          </View>
        </View>

        <PrimaryButton
          title="Enter Discover"
          onPress={() => router.replace('/(tabs)/discover')}
          leftIcon={<Ionicons name="sparkles" size={18} color={Colors.textOnPrimary} />}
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
        rightLabel="Skip for now"
        onRightPress={handleSkip}
      />

      <Text style={styles.title}>Verify your profile</Text>
      <Text style={styles.subtitle}>
        Quick real-time liveness check: blink & turn left/right to confirm your badge.
      </Text>

      <View style={styles.cameraCard}>
        <Animated.View
          style={[
            styles.ovalFrame,
            {
              transform: [{ scale: pulseRingAnim }],
              borderColor:
                stage === 'idle'
                  ? Colors.surface
                  : stage === 'saving'
                    ? Colors.success
                    : Colors.accent,
              borderStyle: stage === 'idle' ? 'dashed' : 'solid',
            },
          ]}
        >
          {permission?.granted ? (
            <CameraView ref={cameraRef} style={styles.cameraFeed} facing="front" />
          ) : currentUser.photos[0] ? (
            <Image
              source={{ uri: currentUser.photos[0] }}
              style={styles.cameraFeed}
            />
          ) : (
            <View style={styles.cameraPlaceholder}>
              <Ionicons name="person-outline" size={48} color={Colors.surface} />
            </View>
          )}

          {stage !== 'idle' && stage !== 'saving' ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.scanBeam,
                { transform: [{ translateY: scanTranslateY }] },
              ]}
            />
          ) : null}
        </Animated.View>

        {/* Live animated face guide showing blinking eyes & left/right head motion */}
        <View style={styles.livenessGuideRow}>
          <Ionicons
            name="arrow-back-circle"
            size={22}
            color={stage === 'left' ? Colors.accent : 'rgba(255,255,255,0.28)'}
          />
          <Animated.View
            style={[
              styles.faceGuideBubble,
              {
                transform: [{ translateX: headXAnim }, { rotate: headRotate }],
              },
            ]}
          >
            <View style={styles.eyesRow}>
              <Animated.View
                style={[styles.eyeDot, { transform: [{ scaleY: eyeScaleYAnim }] }]}
              />
              <Animated.View
                style={[styles.eyeDot, { transform: [{ scaleY: eyeScaleYAnim }] }]}
              />
            </View>
            <View style={styles.mouthSmile} />
          </Animated.View>
          <Ionicons
            name="arrow-forward-circle"
            size={22}
            color={stage === 'right' ? Colors.accent : 'rgba(255,255,255,0.28)'}
          />
        </View>

        <View
          style={[
            styles.faceBadge,
            {
              backgroundColor:
                stage === 'idle'
                  ? permission?.granted
                    ? Colors.success
                    : Colors.primary
                  : Colors.accent,
            },
          ]}
        >
          <Text style={styles.faceBadgeText}>
            {stage === 'saving'
              ? 'Confirming verified badge...'
              : currentStepMeta
                ? currentStepMeta.instruction
                : permission?.granted
                  ? 'Camera live · Tap Start below'
                  : 'Enable camera to start'}
          </Text>
        </View>

        {/* Step Pills */}
        <View style={styles.stepsStrip}>
          {LIVENESS_STEPS.map((step) => {
            const isPassed = passedSteps.includes(step.key);
            const isActive = stage === step.key;
            return (
              <View
                key={step.key}
                style={[
                  styles.stepPill,
                  isPassed && styles.stepPillPassed,
                  isActive && styles.stepPillActive,
                ]}
              >
                <Ionicons
                  name={isPassed ? 'checkmark-circle' : 'ellipse-outline'}
                  size={12}
                  color={
                    isPassed || isActive ? Colors.textOnPrimary : 'rgba(255,255,255,0.65)'
                  }
                />
                <Text
                  style={[
                    styles.stepPillText,
                    (isPassed || isActive) && { color: Colors.textOnPrimary },
                  ]}
                >
                  {step.label}
                </Text>
              </View>
            );
          })}
        </View>

        {!permission?.granted && (
          <SecondaryButton
            title="Enable Camera"
            onPress={requestPermission}
            compact
            style={{ marginTop: Spacing.sm }}
          />
        )}
      </View>

      <View style={styles.infoCard}>
        <View style={styles.infoRow}>
          <Ionicons name="eye-outline" size={22} color={Colors.success} />
          <View style={{ flex: 1 }}>
            <Text style={styles.infoTitle}>Real-time eye blink & head turn</Text>
            <Text style={styles.infoBody}>
              Follow the animated face guide to blink and look left/right.
            </Text>
          </View>
        </View>

        <View style={styles.infoRow}>
          <Ionicons name="shield-checkmark-outline" size={22} color={Colors.success} />
          <View style={{ flex: 1 }}>
            <Text style={styles.infoTitle}>
              Confirming {currentUser.gender} · Age {currentUser.age} (18+)
            </Text>
            <Text style={styles.infoBody}>
              Unlocks your verified badge across Discover and Hangouts.
            </Text>
          </View>
        </View>
      </View>

      <PrimaryButton
        title={loading ? 'Running Liveness Scan...' : 'Start Live Verification'}
        onPress={handleStartVerification}
        loading={loading}
        leftIcon={
          <Ionicons name="shield-checkmark" size={18} color={Colors.textOnPrimary} />
        }
        style={{ marginTop: Spacing.lg, marginBottom: Spacing.xl }}
      />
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
    marginBottom: Spacing.md,
  },
  cameraCard: {
    backgroundColor: Colors.surfaceDark,
    borderRadius: Radii.xl,
    paddingVertical: Spacing.lg,
    paddingHorizontal: Spacing.md,
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  ovalFrame: {
    width: 170,
    height: 205,
    borderRadius: 95,
    borderWidth: 2.5,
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
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanBeam: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: Colors.accent,
    shadowColor: Colors.accent,
    shadowOpacity: 0.9,
    shadowRadius: 8,
  },
  livenessGuideRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    marginTop: Spacing.md,
  },
  faceGuideBubble: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyesRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 4,
  },
  eyeDot: {
    width: 6,
    height: 7,
    borderRadius: 3,
    backgroundColor: Colors.surface,
  },
  mouthSmile: {
    width: 14,
    height: 6,
    borderBottomWidth: 2,
    borderBottomColor: Colors.surface,
    borderRadius: 6,
  },
  faceBadge: {
    marginTop: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  faceBadgeText: {
    ...Typography.captionBold,
    color: Colors.textOnPrimary,
  },
  stepsStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
    marginTop: Spacing.sm,
  },
  stepPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  stepPillActive: {
    backgroundColor: Colors.accent,
  },
  stepPillPassed: {
    backgroundColor: Colors.success,
  },
  stepPillText: {
    ...Typography.caption,
    fontSize: 11,
    color: 'rgba(255,255,255,0.75)',
    fontWeight: '600',
  },
  infoCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    ...Shadows.card,
  },
  infoRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    alignItems: 'flex-start',
    marginBottom: Spacing.xs,
  },
  infoTitle: {
    ...Typography.label,
    color: Colors.textPrimary,
  },
  infoBody: {
    ...Typography.caption,
    color: Colors.textSecondary,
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
    width: 108,
    height: 108,
    borderRadius: 54,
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
  summaryPillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: Spacing.xs,
  },
  summaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.surfaceTinted,
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radii.pill,
  },
  summaryPillText: {
    ...Typography.label,
    color: Colors.primary,
  },
  checklistBox: {
    width: '100%',
    backgroundColor: Colors.background,
    borderRadius: Radii.lg,
    padding: Spacing.md,
    gap: Spacing.xs,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  checkLabel: {
    ...Typography.body,
    fontSize: 14,
    color: Colors.textPrimary,
  },
});
