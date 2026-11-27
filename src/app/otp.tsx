import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScreenContainer } from '../components/ScreenContainer';
import { IconCircleButton, PrimaryButton } from '../components/Buttons';
import { useApp } from '../store/AppContext';
import { mockApi } from '../services/api';
import { Colors, Radii, Spacing, Typography } from '../theme/tokens';

export default function OtpScreen() {
  const params = useLocalSearchParams<{
    method?: 'phone' | 'email';
    contact?: string;
    mode?: 'signup' | 'signin';
  }>();
  const { completeOtpAuth } = useApp();

  const method = params.method === 'email' ? 'email' : 'phone';
  const contact = params.contact ?? '+91 98765 43210';
  const isSignIn = params.mode === 'signin';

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
      // Handle paste of full 6-digit code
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
    await mockApi.requestOtp(method, contact);
    setSecondsLeft(30);
    setError(null);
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
      await completeOtpAuth(method, contact, code, isSignIn);
      router.replace(isSignIn ? '/(tabs)/discover' : '/onboarding/step1');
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

      <Text style={styles.title}>Enter 6-digit code</Text>
      <Text style={styles.subtitle}>
        Sent to <Text style={styles.contactBold}>{contact}</Text>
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
          <Text style={styles.changeLink}>
            {method === 'phone' ? 'Change number' : 'Change email'}
          </Text>
        </Pressable>
      </View>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <View style={styles.spacer} />

      <PrimaryButton
        title="Verify & Continue"
        onPress={handleVerify}
        loading={loading}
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
