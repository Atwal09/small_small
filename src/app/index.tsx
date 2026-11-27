import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { ScreenContainer } from '../components/ScreenContainer';
import { BrandLogo } from '../components/BrandLogo';
import { useApp } from '../store/AppContext';
import { Colors, Radii, Spacing, Typography } from '../theme/tokens';

export default function SplashScreen() {
  const { isHydrating, session } = useApp();

  useEffect(() => {
    if (isHydrating) return;
    const timer = setTimeout(() => {
      if (!session) {
        router.replace('/welcome');
      } else if (session.onboardingStage === 1) {
        router.replace('/onboarding/step1');
      } else if (session.onboardingStage === 2) {
        router.replace('/onboarding/step2');
      } else if (session.onboardingStage === 3) {
        router.replace('/onboarding/step3');
      } else {
        router.replace('/(tabs)/discover');
      }
    }, 900);

    return () => clearTimeout(timer);
  }, [isHydrating, session]);

  return (
    <ScreenContainer>
      <View style={styles.center}>
        <BrandLogo size="lg" showWordmark={false} />
        <Text style={styles.title}>Affordating</Text>
        <Text style={styles.subtitle}>Real people. Real plans nearby.</Text>
      </View>

      <View style={styles.footer}>
        <View style={styles.progressTrack}>
          <View style={styles.progressActive} />
        </View>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...Typography.display,
    color: Colors.textPrimary,
    marginTop: Spacing.lg,
  },
  subtitle: {
    ...Typography.body,
    color: Colors.textSecondary,
    marginTop: Spacing.xs,
  },
  footer: {
    alignItems: 'center',
    paddingBottom: Spacing.xl,
  },
  progressTrack: {
    width: 72,
    height: 4,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surfaceTinted,
    overflow: 'hidden',
  },
  progressActive: {
    width: '52%',
    height: '100%',
    backgroundColor: Colors.accent,
    borderRadius: Radii.pill,
  },
});

