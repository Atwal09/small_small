import React, { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { ScreenContainer } from '../../components/ScreenContainer';
import { OnboardingHeader } from '../../components/OnboardingHeader';
import { PrimaryButton, SecondaryButton } from '../../components/Buttons';
import { useApp } from '../../store/AppContext';
import { mockApi } from '../../services/api';
import { Colors, Radii, Shadows, Spacing, Typography } from '../../theme/tokens';

export default function OnboardingStep3() {
  const { currentUser, updateCurrentUser, setOnboardingStage } = useApp();
  const [permission, requestPermission] = useCameraPermissions();
  const [loading, setLoading] = useState(false);

  const finishOnboarding = async (verified: boolean) => {
    updateCurrentUser({ isVerified: verified });
    await setOnboardingStage('complete');
    router.replace('/(tabs)/discover');
  };

  const handleCompleteVerification = async () => {
    if (!permission?.granted) {
      const res = await requestPermission();
      if (!res.granted) return;
    }
    setLoading(true);
    try {
      const result = await mockApi.submitVerificationSelfie();
      await finishOnboarding(result.verified);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScreenContainer scroll constrainFormWidth>
      <OnboardingHeader
        step={3}
        onBack={() => router.back()}
        rightLabel="Skip for now"
        onRightPress={() => finishOnboarding(false)}
      />

      <Text style={styles.title}>Verify your profile</Text>
      <Text style={styles.subtitle}>
        Quick selfie check to earn your verified badge and build trust.
      </Text>

      <View style={styles.cameraCard}>
        <View style={styles.ovalFrame}>
          {permission?.granted ? (
            <CameraView style={styles.cameraFeed} facing="front" />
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
        </View>

        <View style={styles.faceBadge}>
          <Text style={styles.faceBadgeText}>
            {permission?.granted ? 'Face centered' : 'Camera preview ready'}
          </Text>
        </View>

        <Text style={styles.cameraHint}>Look straight ahead in good lighting</Text>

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
          <Ionicons name="happy-outline" size={22} color={Colors.success} />
          <View style={{ flex: 1 }}>
            <Text style={styles.infoTitle}>Selfie & liveness check</Text>
            <Text style={styles.infoBody}>
              Confirms your photos match a real, live person.
            </Text>
          </View>
        </View>

        <View style={styles.infoRow}>
          <Ionicons name="shield-checkmark-outline" size={22} color={Colors.success} />
          <View style={{ flex: 1 }}>
            <Text style={styles.infoTitle}>18+ Age confirmation</Text>
            <Text style={styles.infoBody}>
              Helps keep Affordating welcoming and age-appropriate.
            </Text>
          </View>
        </View>

        <View style={styles.divider} />

        <Text style={styles.disclaimer}>
          Verification improves community trust, though it does not guarantee a person’s identity or conduct. Always meet in public places.
        </Text>
      </View>

      <PrimaryButton
        title="Complete Verification"
        onPress={handleCompleteVerification}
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
    paddingVertical: Spacing.xl,
    paddingHorizontal: Spacing.md,
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  ovalFrame: {
    width: 170,
    height: 210,
    borderRadius: 95,
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: Colors.surface,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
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
  faceBadge: {
    marginTop: -Spacing.sm,
    backgroundColor: Colors.success,
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  faceBadgeText: {
    ...Typography.captionBold,
    color: Colors.textOnPrimary,
  },
  cameraHint: {
    ...Typography.captionBold,
    color: Colors.surface,
    marginTop: Spacing.xs,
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
    marginBottom: Spacing.sm,
  },
  infoTitle: {
    ...Typography.label,
    color: Colors.textPrimary,
  },
  infoBody: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.borderSubtle,
    marginVertical: Spacing.xs,
  },
  disclaimer: {
    ...Typography.caption,
    color: Colors.textSecondary,
    lineHeight: 17,
  },
});

