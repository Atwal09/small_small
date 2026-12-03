import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  Linking as RNLinking,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ExpoLinking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScreenContainer } from '../components/ScreenContainer';
import {
  IconCircleButton,
  PrimaryButton,
  SecondaryButton,
} from '../components/Buttons';
import { SegmentedControl } from '../components/SegmentedControl';
import { useApp } from '../store/AppContext';
import { OnboardingStage } from '../types/models';
import { Colors, Layout, Radii, Spacing, Typography } from '../theme/tokens';
import { INPUT_LIMITS, isValidEmail, sanitizeEmail } from '../utils/inputValidation';

function routeAfterAuth(stage: OnboardingStage) {
  if (stage === 'complete') return '/(tabs)/discover';
  if (stage === 2) return '/onboarding/step2';
  if (stage === 3) return '/onboarding/step3';
  return '/onboarding/step1';
}

export default function AuthScreen() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const {
    session,
    requestOtp,
    startGoogleOAuth,
    completeGoogleOAuthCode,
  } = useApp();

  const [mode, setMode] = useState<'signup' | 'signin'>(
    params.mode === 'signin' ? 'signin' : 'signup',
  );
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const awaitingGoogleRef = useRef(false);

  const isSignIn = mode === 'signin';

  useEffect(() => {
    if (session) {
      router.replace(routeAfterAuth(session.onboardingStage));
    }
  }, [session]);

  // Reset Google loading smoothly if user returns from browser without picking an account
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && awaitingGoogleRef.current) {
        setTimeout(() => {
          if (awaitingGoogleRef.current) {
            awaitingGoogleRef.current = false;
            setGoogleLoading(false);
          }
        }, 700);
      }
    });
    return () => sub.remove();
  }, []);

  const handleOAuthUrl = useCallback(
    async (incomingUrl: string | null) => {
      if (!incomingUrl) return;
      if (
        !/^(affordating|exp|https):\/\//i.test(incomingUrl) ||
        !incomingUrl.includes('auth-callback')
      ) {
        return;
      }
      const parsed = ExpoLinking.parse(incomingUrl);
      if (parsed.path !== 'auth-callback' && parsed.hostname !== 'auth-callback') {
        return;
      }
      awaitingGoogleRef.current = false;
      const codeParam = parsed.queryParams?.code;
      const errParam = parsed.queryParams?.error;
      if (typeof errParam === 'string' && errParam) {
        setGoogleLoading(false);
        setError(decodeURIComponent(errParam).slice(0, 180));
        return;
      }
      if (typeof codeParam === 'string' && codeParam && codeParam.length <= 512) {
        setGoogleLoading(true);
        setError(null);
        try {
          const nextSession = await completeGoogleOAuthCode(codeParam);
          if (router.canDismiss()) {
            router.dismissAll();
          }
          router.replace(routeAfterAuth(nextSession.onboardingStage));
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : 'Could not complete Google sign-in.',
          );
        } finally {
          setGoogleLoading(false);
        }
      }
    },
    [completeGoogleOAuthCode],
  );

  useEffect(() => {
    const sub = ExpoLinking.addEventListener('url', ({ url }) => {
      void handleOAuthUrl(url);
    });
    return () => sub.remove();
  }, [handleOAuthUrl]);

  const handleGoogle = async () => {
    setError(null);
    setGoogleLoading(true);
    awaitingGoogleRef.current = true;
    try {
      const redirectUri = ExpoLinking.createURL('auth-callback');
      const { authUrl } = await startGoogleOAuth(isSignIn, redirectUri);
      await RNLinking.openURL(authUrl);
    } catch (err) {
      awaitingGoogleRef.current = false;
      setGoogleLoading(false);
      setError(
        err instanceof Error
          ? err.message
          : 'Google Sign-In is currently unavailable. Try Email OTP below.',
      );
    }
  };

  const handleSendOtp = async () => {
    setError(null);
    const cleanedEmail = sanitizeEmail(email).toLowerCase();

    if (!isValidEmail(cleanedEmail)) {
      setError('Please enter a valid email address (e.g. name@example.com).');
      return;
    }

    setLoading(true);
    try {
      const res = await requestOtp('email', cleanedEmail);
      if (!res.success) {
        setError(res.message);
        return;
      }
      router.push({
        pathname: '/otp',
        params: {
          method: 'email',
          contact: cleanedEmail,
          mode,
          ...(res.devOtp ? { devOtp: res.devOtp } : {}),
        },
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to send email verification code right now.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScreenContainer scroll constrainFormWidth>
      <View style={styles.topBar}>
        <IconCircleButton
          icon={<Ionicons name="arrow-back" size={20} color={Colors.textPrimary} />}
          onPress={() => router.back()}
          accessibilityLabel="Back to Welcome"
        />
        <Text style={styles.brandTitle}>Affordating</Text>
        <View style={{ width: 44 }} />
      </View>

      <SegmentedControl
        options={[
          { value: 'signup', label: 'Create account' },
          { value: 'signin', label: 'Sign in' },
        ]}
        value={mode}
        onChange={setMode}
      />

      <View style={styles.headingBlock}>
        <Text style={styles.title}>
          {isSignIn ? 'Welcome back' : 'Join Affordating'}
        </Text>
        <Text style={styles.subtitle}>
          {isSignIn
            ? 'Continue with Google or verify with your email to jump right back in.'
            : 'Get started with Google or verify using your email address.'}
        </Text>
      </View>

      <SecondaryButton
        title={googleLoading ? 'Waiting for Google...' : 'Continue with Google'}
        onPress={handleGoogle}
        disabled={loading || googleLoading}
        leftIcon={<Ionicons name="logo-google" size={18} color={Colors.primary} />}
      />

      <View style={styles.dividerRow}>
        <View style={styles.dividerLine} />
        <Text style={styles.dividerText}>or verify with email OTP</Text>
        <View style={styles.dividerLine} />
      </View>

      <View style={styles.fieldGroup}>
        <View style={styles.labelRow}>
          <Text style={styles.fieldLabel}>Email address</Text>
          <Text style={styles.charCount}>
            {email.length}/{INPUT_LIMITS.email}
          </Text>
        </View>
        <TextInput
          value={email}
          onChangeText={(text) => {
            setEmail(sanitizeEmail(text));
            if (error) setError(null);
          }}
          placeholder="you@example.com"
          placeholderTextColor={Colors.textMuted}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          maxLength={INPUT_LIMITS.email}
          returnKeyType="send"
          onSubmitEditing={handleSendOtp}
          style={styles.mainInput}
        />
        <Text style={styles.helperText}>
          We’ll send a 6-digit verification code to your email inbox.
        </Text>
      </View>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <PrimaryButton
        title="Send Email Code"
        onPress={handleSendOtp}
        loading={loading}
        disabled={googleLoading || !isValidEmail(email)}
        style={{ marginTop: Spacing.md }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  brandTitle: {
    ...Typography.h3,
    color: Colors.textPrimary,
  },
  headingBlock: {
    marginTop: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  title: {
    ...Typography.h1,
    color: Colors.textPrimary,
    marginBottom: Spacing.xs,
  },
  subtitle: {
    ...Typography.body,
    color: Colors.textSecondary,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    marginVertical: Spacing.lg,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: Colors.border,
  },
  dividerText: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  fieldGroup: {
    marginBottom: Spacing.sm,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.xs,
  },
  fieldLabel: {
    ...Typography.label,
    color: Colors.textPrimary,
  },
  charCount: {
    ...Typography.caption,
    color: Colors.textMuted,
  },
  mainInput: {
    minHeight: Layout.minTouchTarget,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    ...Typography.body,
    color: Colors.textPrimary,
  },
  helperText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: Spacing.xs,
  },
  errorText: {
    ...Typography.captionBold,
    color: Colors.error,
    marginTop: Spacing.xs,
  },
});
