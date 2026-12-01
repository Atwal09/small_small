import React, { useEffect } from 'react';
import { Image, Linking, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { ScreenContainer } from '../components/ScreenContainer';
import { BrandLogo } from '../components/BrandLogo';
import { PrimaryButton, SecondaryButton } from '../components/Buttons';
import { useApp } from '../store/AppContext';
import { Colors, Radii, Shadows, Spacing, Typography } from '../theme/tokens';
import { useResponsive } from '../utils/responsive';

const HERO_IMAGE =
  'https://images.unsplash.com/photo-1529156069898-49953e39b3ac?w=900&q=80';

export default function WelcomeScreen() {
  const { isHydrating, session } = useApp();
  const { isShortDisplay, isTablet } = useResponsive();
  const heroHeight = isShortDisplay ? 220 : isTablet ? 340 : 280;

  useEffect(() => {
    if (isHydrating || !session) return;
    if (session.onboardingStage === 'complete') {
      router.replace('/(tabs)/discover');
    } else if (session.onboardingStage === 2) {
      router.replace('/onboarding/step2');
    } else if (session.onboardingStage === 3) {
      router.replace('/onboarding/step3');
    } else {
      router.replace('/onboarding/step1');
    }
  }, [isHydrating, session]);

  return (
    <ScreenContainer scroll constrainFormWidth>
      <View style={styles.header}>
        <BrandLogo size="sm" wordmarkSize={20} />
      </View>

      <View style={[styles.heroCard, { height: heroHeight }]}>
        <Image source={{ uri: HERO_IMAGE }} style={styles.heroImage} resizeMode="cover" />
        <View style={styles.livePill}>
          <View style={styles.liveDot} />
          <Text style={styles.liveText} numberOfLines={1}>
            142 people & 18 hangouts active nearby
          </Text>
        </View>
      </View>

      <View style={styles.copyBlock}>
        <Text style={styles.headline}>Meet people. Make plans. Live more.</Text>
        <Text style={styles.subtitle}>
          Discover people nearby for dating or friendship, share spontaneous moments, and join real-life hangouts around your city.
        </Text>
      </View>

      <View style={styles.ctaStack}>
        <PrimaryButton
          title="Get Started"
          onPress={() => router.push({ pathname: '/auth', params: { mode: 'signup' } })}
        />
        <SecondaryButton
          title="Sign In"
          onPress={() => router.push({ pathname: '/auth', params: { mode: 'signin' } })}
        />
      </View>

      <Text style={styles.legal}>
        By continuing, you agree to Affordating’s{' '}
        <Text
          style={styles.legalLink}
          onPress={() => Linking.openURL('https://affordating.workforme.space/terms')}
        >
          Terms
        </Text>{' '}
        &{' '}
        <Text
          style={styles.legalLink}
          onPress={() => Linking.openURL('https://affordating.workforme.space/privacy')}
        >
          Privacy Policy
        </Text>
        .
      </Text>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingTop: Spacing.xs,
    paddingBottom: Spacing.md,
  },
  heroCard: {
    width: '100%',
    borderRadius: Radii.xl,
    overflow: 'hidden',
    backgroundColor: Colors.surfaceTinted,
    position: 'relative',
    ...Shadows.card,
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  livePill: {
    position: 'absolute',
    left: Spacing.sm,
    right: Spacing.sm,
    bottom: Spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.translucentWhite,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs + 2,
    borderRadius: Radii.pill,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.success,
  },
  liveText: {
    ...Typography.captionBold,
    color: Colors.textPrimary,
    flex: 1,
  },
  copyBlock: {
    marginTop: Spacing.xl,
    marginBottom: Spacing.xl,
  },
  headline: {
    ...Typography.display,
    color: Colors.textPrimary,
    marginBottom: Spacing.sm,
  },
  subtitle: {
    ...Typography.body,
    color: Colors.textSecondary,
  },
  ctaStack: {
    gap: Spacing.sm,
  },
  legal: {
    ...Typography.caption,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginTop: Spacing.lg,
    marginBottom: Spacing.md,
  },
  legalLink: {
    textDecorationLine: 'underline',
    color: Colors.textPrimary,
  },
});

