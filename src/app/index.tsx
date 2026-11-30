import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { ScreenContainer } from '../components/ScreenContainer';
import { BrandLogo } from '../components/BrandLogo';
import { useApp } from '../store/AppContext';
import { Colors, Radii, Spacing, Typography } from '../theme/tokens';

export default function SplashScreen() {
  const { isHydrating, bootProgress, bootStatus, session } = useApp();
  const [progressAnim] = useState(() => new Animated.Value(0.08));
  const [logoScale] = useState(() => new Animated.Value(0.92));
  const navigatedRef = useRef(false);

  useEffect(() => {
    Animated.spring(logoScale, {
      toValue: 1,
      friction: 6,
      tension: 65,
      useNativeDriver: true,
    }).start();
  }, [logoScale]);

  useEffect(() => {
    Animated.timing(progressAnim, {
      toValue: Math.max(0.08, Math.min(1, bootProgress)),
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [bootProgress, progressAnim]);

  useEffect(() => {
    if (isHydrating || navigatedRef.current) return;
    navigatedRef.current = true;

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
    }, 180);

    return () => clearTimeout(timer);
  }, [isHydrating, session]);

  const widthInterpolated = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['8%', '100%'],
  });

  const pct = Math.round(bootProgress * 100);

  return (
    <ScreenContainer>
      <View style={styles.center}>
        <Animated.View style={{ transform: [{ scale: logoScale }] }}>
          <BrandLogo size="lg" showWordmark={false} />
        </Animated.View>
        <Text style={styles.title}>Affordating</Text>
        <Text style={styles.subtitle}>Real people. Real plans nearby.</Text>
      </View>

      <View style={styles.footer}>
        <View style={styles.progressTrack}>
          <Animated.View
            style={[styles.progressActive, { width: widthInterpolated }]}
          />
        </View>
        <Text style={styles.statusText}>
          {bootStatus} · {pct}%
        </Text>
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
    gap: Spacing.xs,
  },
  progressTrack: {
    width: 180,
    height: 5,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surfaceTinted,
    overflow: 'hidden',
  },
  progressActive: {
    height: '100%',
    backgroundColor: Colors.accent,
    borderRadius: Radii.pill,
  },
  statusText: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
});
