import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { ScreenContainer } from '../components/ScreenContainer';
import { PrimaryButton } from '../components/Buttons';
import { useApp } from '../store/AppContext';
import { Colors, Spacing, Typography } from '../theme/tokens';

export default function GoogleAuthCallbackScreen() {
  const { code, error: oauthError } = useLocalSearchParams<{
    code?: string;
    error?: string;
  }>();
  const { completeGoogleOAuthCode } = useApp();
  const [asyncError, setAsyncError] = useState<string | null>(null);

  const validCode = typeof code === 'string' && code.length > 0 && code.length <= 512;
  const displayError =
    asyncError ||
    (oauthError ? String(oauthError).slice(0, 180) : null) ||
    (!validCode ? 'Missing or invalid Google sign-in authorization code.' : null);

  useEffect(() => {
    if (oauthError || !validCode) return;

    let cancelled = false;
    (async () => {
      try {
        const session = await completeGoogleOAuthCode(String(code));
        if (cancelled) return;
        if (session.onboardingStage === 'complete') {
          router.replace('/(tabs)/discover');
        } else if (session.onboardingStage === 2) {
          router.replace('/onboarding/step2');
        } else if (session.onboardingStage === 3) {
          router.replace('/onboarding/step3');
        } else {
          router.replace('/onboarding/step1');
        }
      } catch (err) {
        if (!cancelled) {
          setAsyncError(
            err instanceof Error
              ? err.message
              : 'Could not finish Google sign-in.',
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [code, oauthError, completeGoogleOAuthCode]);

  return (
    <ScreenContainer>
      <View style={styles.center}>
        {displayError ? (
          <>
            <Text style={styles.title}>Google Sign-In Issue</Text>
            <Text style={styles.subtitle}>{displayError}</Text>
            <PrimaryButton
              title="Back to Sign In"
              onPress={() => router.replace('/auth')}
              style={{ marginTop: Spacing.lg, width: '100%' }}
            />
          </>
        ) : (
          <>
            <ActivityIndicator size="large" color={Colors.primary} />
            <Text style={styles.title}>Completing Google Sign-In...</Text>
            <Text style={styles.subtitle}>Securing your session</Text>
          </>
        )}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  title: {
    ...Typography.h2,
    color: Colors.textPrimary,
    marginTop: Spacing.md,
    textAlign: 'center',
  },
  subtitle: {
    ...Typography.body,
    color: Colors.textSecondary,
    marginTop: Spacing.xs,
    textAlign: 'center',
  },
});
