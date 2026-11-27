import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScreenContainer } from '../components/ScreenContainer';
import { IconCircleButton, PrimaryButton, SecondaryButton } from '../components/Buttons';
import { SegmentedControl } from '../components/SegmentedControl';
import { useApp } from '../store/AppContext';
import { mockApi } from '../services/api';
import { Colors, Layout, Radii, Spacing, Typography } from '../theme/tokens';

export default function AuthScreen() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const { completeGoogleAuth } = useApp();

  const [mode, setMode] = useState<'signup' | 'signin'>(
    params.mode === 'signin' ? 'signin' : 'signup',
  );
  const [method, setMethod] = useState<'phone' | 'email'>('phone');
  const [countryCode, setCountryCode] = useState('+91');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isSignIn = mode === 'signin';

  const handleGoogle = async () => {
    setError(null);
    setLoading(true);
    try {
      await completeGoogleAuth(isSignIn);
      router.replace(isSignIn ? '/(tabs)/discover' : '/onboarding/step1');
    } catch {
      setError('Could not complete Google sign-in. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleSendOtp = async () => {
    setError(null);
    const contact =
      method === 'phone' ? `${countryCode} ${phone.trim()}` : email.trim();

    if (method === 'phone' && phone.replace(/\D/g, '').length < 7) {
      setError('Please enter a valid mobile number.');
      return;
    }
    if (method === 'email' && !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }

    setLoading(true);
    try {
      const res = await mockApi.requestOtp(method, contact);
      if (!res.success) {
        setError(res.message);
        return;
      }
      router.push({
        pathname: '/otp',
        params: {
          method,
          contact,
          mode,
        },
      });
    } catch {
      setError('Unable to send verification code. Please try again.');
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
        <View style={styles.spacer} />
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
            ? 'Sign in with Google, phone, or email to pick up where you left off.'
            : "Choose how you'd like to get started. Your contact info stays private."}
        </Text>
      </View>

      <SecondaryButton
        title="Continue with Google"
        onPress={handleGoogle}
        disabled={loading}
        leftIcon={
          <Ionicons name="person-circle-outline" size={20} color={Colors.primary} />
        }
      />

      <View style={styles.dividerRow}>
        <View style={styles.dividerLine} />
        <Text style={styles.dividerText}>or use phone or email</Text>
        <View style={styles.dividerLine} />
      </View>

      <View style={styles.methodRow}>
        <Pressable
          onPress={() => {
            setMethod('phone');
            setError(null);
          }}
          style={[
            styles.methodPill,
            method === 'phone' ? styles.methodPillActive : styles.methodPillInactive,
          ]}
        >
          <Text
            style={[
              styles.methodText,
              method === 'phone' ? styles.methodTextActive : styles.methodTextInactive,
            ]}
          >
            Phone number
          </Text>
        </Pressable>

        <Pressable
          onPress={() => {
            setMethod('email');
            setError(null);
          }}
          style={[
            styles.methodPill,
            method === 'email' ? styles.methodPillActive : styles.methodPillInactive,
          ]}
        >
          <Text
            style={[
              styles.methodText,
              method === 'email' ? styles.methodTextActive : styles.methodTextInactive,
            ]}
          >
            Email address
          </Text>
        </Pressable>
      </View>

      {method === 'phone' ? (
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Mobile number</Text>
          <View style={styles.phoneRow}>
            <TextInput
              value={countryCode}
              onChangeText={setCountryCode}
              style={styles.countryInput}
              keyboardType="phone-pad"
              maxLength={5}
            />
            <TextInput
              value={phone}
              onChangeText={setPhone}
              placeholder="98765 43210"
              placeholderTextColor={Colors.textMuted}
              keyboardType="phone-pad"
              style={styles.mainInput}
            />
          </View>
          <Text style={styles.helperText}>We’ll text a 6-digit verification code.</Text>
        </View>
      ) : (
        <View style={styles.fieldGroup}>
          <Text style={styles.fieldLabel}>Email address</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="ananya.sharma@gmail.com"
            placeholderTextColor={Colors.textMuted}
            keyboardType="email-address"
            autoCapitalize="none"
            style={styles.mainInput}
          />
          <Text style={styles.helperText}>We’ll email a 6-digit verification code.</Text>
        </View>
      )}

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <PrimaryButton
        title="Send OTP Code"
        onPress={handleSendOtp}
        loading={loading}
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
  spacer: {
    width: 44,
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
  methodRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  methodPill: {
    minHeight: 40,
    paddingHorizontal: Spacing.md,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  methodPillActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  methodPillInactive: {
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
  },
  methodText: {
    ...Typography.label,
  },
  methodTextActive: {
    color: Colors.textOnPrimary,
  },
  methodTextInactive: {
    color: Colors.textPrimary,
  },
  fieldGroup: {
    marginBottom: Spacing.sm,
  },
  fieldLabel: {
    ...Typography.label,
    color: Colors.textPrimary,
    marginBottom: Spacing.xs,
  },
  phoneRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  countryInput: {
    width: 72,
    minHeight: Layout.minTouchTarget,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.md,
    textAlign: 'center',
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
  },
  mainInput: {
    flex: 1,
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

