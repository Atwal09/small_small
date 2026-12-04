import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScreenContainer } from '../components/ScreenContainer';
import { PrimaryButton, SecondaryButton } from '../components/Buttons';
import { useApp } from '../store/AppContext';
import { Colors, Radii, Shadows, Spacing, Typography } from '../theme/tokens';

export default function VerificationStatusScreen() {
  const { currentUser } = useApp();

  const isVerified = Boolean(currentUser.isVerified);
  const reverificationRequested = Boolean(currentUser.reverificationRequested);

  return (
    <ScreenContainer edges={['top', 'bottom']} constrainFormWidth>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={styles.backBtn}
          accessibilityLabel="Back to profile"
        >
          <Ionicons name="arrow-back" size={22} color={Colors.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>Verification Status</Text>
        <View style={{ width: 38 }} />
      </View>

      <View style={styles.card}>
        <View
          style={[
            styles.iconCircle,
            {
              backgroundColor: isVerified
                ? '#EAF8EF'
                : reverificationRequested
                  ? '#FFF3E6'
                  : Colors.surfaceTinted,
            },
          ]}
        >
          <Ionicons
            name={
              isVerified
                ? 'shield-checkmark-outline'
                : reverificationRequested
                  ? 'alert-circle-outline'
                  : 'time-outline'
            }
            size={36}
            color={
              isVerified
                ? Colors.success
                : reverificationRequested
                  ? '#B45309'
                  : Colors.primary
            }
          />
        </View>

        <Text style={styles.statusTitle}>
          {isVerified
            ? 'Identity Verified'
            : reverificationRequested
              ? 'Re-verification Required'
              : 'Pending Admin Review'}
        </Text>

        <Text style={styles.statusBody}>
          {isVerified
            ? 'Your account is verified. You have full access to Discover, Hangouts, Matches, and Messaging.'
            : reverificationRequested
              ? 'An admin requested a fresh liveness verification. Please complete re-verification within the next 24 hours to keep your account verified.'
              : 'Your liveness check has been submitted and is currently in the admin verification queue. You can browse, like, skip, and rewind profiles while you wait — messaging unlocks once approved.'}
        </Text>

        <View style={styles.actions}>
          {reverificationRequested && !isVerified ? (
            <PrimaryButton
              title="Complete Re-verification"
              onPress={() => router.push('/onboarding/step3')}
            />
          ) : null}
          <SecondaryButton
            title="Back to Profile"
            onPress={() => router.back()}
          />
        </View>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.sm,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    ...Typography.h3,
    color: Colors.textPrimary,
  },
  card: {
    marginTop: Spacing.lg,
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.xl,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    ...Shadows.card,
  },
  iconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.md,
  },
  statusTitle: {
    ...Typography.h2,
    color: Colors.textPrimary,
    textAlign: 'center',
    marginBottom: Spacing.xs,
  },
  statusBody: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: Spacing.lg,
  },
  actions: {
    width: '100%',
    gap: Spacing.sm,
  },
});
