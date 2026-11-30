import React, { useCallback, useEffect, useState } from 'react';
import {
  Linking as RNLinking,
  Modal,
  Pressable,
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
import { Colors, Layout, Radii, Shadows, Spacing, Typography } from '../theme/tokens';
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
    authConfig,
    apiBaseUrl,
    setApiBaseUrl,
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

  const [serverModalVisible, setServerModalVisible] = useState(false);
  const [serverDraft, setServerDraft] = useState(apiBaseUrl);
  const [serverStatus, setServerStatus] = useState<string | null>(null);

  const isSignIn = mode === 'signin';

  useEffect(() => {
    if (session) {
      router.replace(routeAfterAuth(session.onboardingStage));
    }
  }, [session]);

  const handleOAuthUrl = useCallback(
    async (incomingUrl: string | null) => {
      if (!incomingUrl) return;
      const parsed = ExpoLinking.parse(incomingUrl);
      if (parsed.path !== 'auth-callback' && !incomingUrl.includes('auth-callback')) {
        return;
      }
      const codeParam = parsed.queryParams?.code;
      const errParam = parsed.queryParams?.error;
      if (typeof errParam === 'string' && errParam) {
        setGoogleLoading(false);
        setError(decodeURIComponent(errParam));
        return;
      }
      if (typeof codeParam === 'string' && codeParam) {
        setGoogleLoading(true);
        setError(null);
        try {
          const nextSession = await completeGoogleOAuthCode(codeParam);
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
    try {
      const redirectUri = ExpoLinking.createURL('auth-callback');
      const { authUrl } = await startGoogleOAuth(isSignIn, redirectUri);
      await RNLinking.openURL(authUrl);
    } catch (err) {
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
          : 'Unable to send email verification code. Please check your connection.',
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSaveServer = async () => {
    setServerStatus('Checking connection...');
    const ok = await setApiBaseUrl(serverDraft);
    setServerStatus(
      ok
        ? 'Connected to Affordating backend!'
        : 'Server unreachable at this URL. Check that the backend is online.',
    );
    if (ok) {
      setError(null);
      setTimeout(() => setServerModalVisible(false), 600);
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
        <IconCircleButton
          icon={<Ionicons name="server-outline" size={18} color={Colors.textSecondary} />}
          onPress={() => {
            setServerDraft(apiBaseUrl);
            setServerStatus(null);
            setServerModalVisible(true);
          }}
          accessibilityLabel="Configure backend server URL"
          size={40}
        />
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
            : 'Verify with Google or your email address. Phone verification is disabled for now.'}
        </Text>
      </View>

      <SecondaryButton
        title={googleLoading ? 'Opening Google...' : 'Continue with Google'}
        onPress={handleGoogle}
        disabled={loading || googleLoading}
        leftIcon={<Ionicons name="logo-google" size={18} color={Colors.primary} />}
      />

      {authConfig && !authConfig.googleOAuthEnabled ? (
        <Text style={styles.configNote}>
          Google OAuth awaits server Client ID & Secret. Email OTP works immediately below.
        </Text>
      ) : null}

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

      <Pressable
        onPress={() => {
          setServerDraft(apiBaseUrl);
          setServerStatus(null);
          setServerModalVisible(true);
        }}
        style={styles.serverPill}
      >
        <Ionicons name="link-outline" size={14} color={Colors.textSecondary} />
        <Text style={styles.serverPillText} numberOfLines={1}>
          Server: {apiBaseUrl}
        </Text>
      </Pressable>

      <Modal
        visible={serverModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setServerModalVisible(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setServerModalVisible(false)}
        >
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <Text style={styles.modalTitle}>Backend Server URL</Text>
            <Text style={styles.modalSub}>
              Enter your Node.js server URL (e.g. https://affordating.workforme.space).
            </Text>
            <TextInput
              value={serverDraft}
              onChangeText={(v) => setServerDraft(v.trim().slice(0, 180))}
              placeholder="https://affordating.workforme.space"
              placeholderTextColor={Colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={180}
              style={styles.modalInput}
            />
            {serverStatus ? (
              <Text style={styles.serverStatusText}>{serverStatus}</Text>
            ) : null}
            <View style={styles.modalActions}>
              <SecondaryButton
                title="Cancel"
                onPress={() => setServerModalVisible(false)}
                compact
                style={{ flex: 1 }}
              />
              <PrimaryButton
                title="Test & Save"
                onPress={handleSaveServer}
                compact
                style={{ flex: 1 }}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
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
  configNote: {
    ...Typography.caption,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginTop: Spacing.xs,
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
  serverPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: Spacing.lg,
    paddingVertical: Spacing.xs,
  },
  serverPillText: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  modalCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.lg,
    gap: Spacing.sm,
    ...Shadows.elevated,
  },
  modalTitle: {
    ...Typography.h2,
    color: Colors.textPrimary,
  },
  modalSub: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  modalInput: {
    minHeight: Layout.minTouchTarget,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    ...Typography.body,
    color: Colors.textPrimary,
  },
  serverStatusText: {
    ...Typography.captionBold,
    color: Colors.primary,
  },
  modalActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
});
