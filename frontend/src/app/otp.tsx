import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScreenContainer } from '../components/ScreenContainer';
import { IconCircleButton, PrimaryButton } from '../components/Buttons';
import { useApp } from '../store/AppContext';
import { Colors, Radii, Spacing, Typography } from '../theme/tokens';

export default function OtpScreen() {
  const params = useLocalSearchParams<{
    method?: 'phone' | 'email';
    contact?: string;
    mode?: 'signup' | 'signin';
    devOtp?: string;
  }>();
  const { requestOtp, completeOtpAuth } = useApp();

  const method = 'email' as const;
  const contact = params.contact ?? '';
  const isSignIn = params.mode === 'signin';

  const [devCode, setDevCode] = useState<string | undefined>(params.devOtp);
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [secondsLeft, setSecondsLeft] = useState(28);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputsRef = useRef<(React.ComponentRef<typeof TextInput> | null)[]>([]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  const handleChangeDigit = (index: number, value: string) => {
    const clean = value.replace(/\D/g, '');
    if (clean.length > 1) {
      const next = [...digits];
      clean
        .slice(0, 6)
        .split('')
        .forEach((ch, idx) => {
          next[idx] = ch;
        });
      setDigits(next);
      inputsRef.current[Math.min(5, clean.length - 1)]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = clean;
    setDigits(next);
    if (clean && index < 5) {
      inputsRef.current[index + 1]?.focus();
    }
  };

  const handleKeyPress = (index: number, key: string) => {
    if (key === 'Backspace' && !digits[index] && index > 0) {
      inputsRef.current[index - 1]?.focus();
    }
  };

  const handleResend = async () => {
    if (secondsLeft > 0) return;
    try {
      const res = await requestOtp(method, contact);
      if (res.devOtp) setDevCode(res.devOtp);
      setSecondsLeft(30);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to resend code.');
    }
  };

  const handleVerify = async () => {
    const code = digits.join('');
    if (code.length < 6) {
      setError('Enter all 6 digits to continue.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const session = await completeOtpAuth(method, contact, code, isSignIn);
      if (router.canDismiss()) {
        router.dismissAll();
      }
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
      setError(err instanceof Error ? err.message : 'Verification failed.');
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
          accessibilityLabel="Back"
        />
      </View>

      <Text style={styles.title}>Check your email</Text>
      <Text style={styles.subtitle}>
        Enter the 6-digit code sent to{' '}
        <Text style={styles.contactBold}>{contact}</Text>
      </Text>

      <View style={styles.otpRow}>
        {digits.map((digit, idx) => (
          <TextInput
            key={idx}
            ref={(el) => {
              inputsRef.current[idx] = el;
            }}
            value={digit}
            onChangeText={(val) => handleChangeDigit(idx, val)}
            onKeyPress={({ nativeEvent }) => handleKeyPress(idx, nativeEvent.key)}
            keyboardType="number-pad"
            maxLength={6}
            style={[
              styles.otpBox,
              digit ? styles.otpBoxFilled : null,
              idx === 0 && !digit ? styles.otpBoxActive : null,
            ]}
            textAlign="center"
            selectTextOnFocus
          />
        ))}
      </View>

      <View style={styles.metaRow}>
        <Pressable onPress={handleResend} disabled={secondsLeft > 0}>
          <Text style={[styles.resendText, secondsLeft === 0 && styles.linkActive]}>
            {secondsLeft > 0
              ? `Resend code in 0:${String(secondsLeft).padStart(2, '0')}`
              : 'Resend code'}
          </Text>
        </Pressable>

        <Pressable onPress={() => router.back()}>
          <Text style={styles.changeLink}>Change email</Text>
        </Pressable>
      </View>

      {devCode ? (
        <Pressable
          onPress={() => setDigits(devCode.slice(0, 6).split(''))}
          style={styles.devCodeBanner}
        >
          <Ionicons name="key-outline" size={15} color={Colors.primary} />
          <Text style={styles.devCodeText}>
            Dev OTP code: <Text style={{ fontWeight: '700' }}>{devCode}</Text> (tap to autofill)
          </Text>
        </Pressable>
      ) : (
        <View style={styles.devCodeBanner}>
          <Ionicons name="mail-outline" size={15} color={Colors.primary} />
          <Text style={styles.devCodeText}>
            Check your inbox or spam folder for the 6-digit email code.
          </Text>
        </View>
      )}

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <View style={styles.spacer} />

      <PrimaryButton
        title="Verify & Continue"
        onPress={handleVerify}
        loading={loading}
        disabled={digits.join('').length !== 6}
        style={styles.bottomCta}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topBar: {
    paddingVertical: Spacing.sm,
    marginBottom: Spacing.md,
  },
  title: {
    ...Typography.h1,
    color: Colors.textPrimary,
    marginBottom: Spacing.xs,
  },
  subtitle: {
    ...Typography.body,
    color: Colors.textSecondary,
    marginBottom: Spacing.xl,
  },
  contactBold: {
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  otpRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.xs,
    marginBottom: Spacing.md,
  },
  otpBox: {
    flex: 1,
    height: 54,
    maxWidth: 52,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.md,
    ...Typography.h2,
    color: Colors.textPrimary,
  },
  otpBoxActive: {
    borderColor: Colors.primary,
    borderWidth: 1.5,
  },
  otpBoxFilled: {
    borderColor: Colors.primary,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  resendText: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  linkActive: {
    color: Colors.primary,
    fontWeight: '600',
  },
  changeLink: {
    ...Typography.captionBold,
    color: Colors.primary,
  },
  devCodeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.surfaceTinted,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    marginTop: Spacing.md,
  },
  devCodeText: {
    ...Typography.caption,
    color: Colors.primary,
  },
  errorText: {
    ...Typography.captionBold,
    color: Colors.error,
    marginTop: Spacing.md,
  },
  spacer: {
    flex: 1,
    minHeight: Spacing.xxl,
  },
  bottomCta: {
    marginBottom: Spacing.lg,
  },
});
