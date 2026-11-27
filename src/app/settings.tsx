import React from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScreenContainer } from '../components/ScreenContainer';
import { IconCircleButton, SecondaryButton } from '../components/Buttons';
import { useApp } from '../store/AppContext';
import { Colors, Radii, Shadows, Spacing, Typography } from '../theme/tokens';

export default function SettingsScreen() {
  const {
    session,
    currentUser,
    safetySettings,
    blockedUserIds,
    updateSafetySettings,
    logout,
    deleteAccount,
  } = useApp();

  const handleLogout = () => {
    Alert.alert('Sign out', 'Are you sure you want to sign out of Affordating?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Sign Out',
        style: 'destructive',
        onPress: async () => {
          await logout();
          router.replace('/welcome');
        },
      },
    ]);
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account',
      'This permanently removes your profile, matches, messages, and hangouts. This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Permanently',
          style: 'destructive',
          onPress: async () => {
            await deleteAccount();
            router.replace('/welcome');
          },
        },
      ],
    );
  };

  return (
    <ScreenContainer scroll edges={['top', 'bottom']} constrainFormWidth>
      <View style={styles.topBar}>
        <IconCircleButton
          icon={<Ionicons name="arrow-back" size={20} color={Colors.textPrimary} />}
          onPress={() => router.back()}
          accessibilityLabel="Back to Profile"
          size={40}
        />
        <Text style={styles.title}>Settings & Privacy</Text>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Account</Text>
        <View style={styles.infoRow}>
          <Text style={styles.label}>Signed in via</Text>
          <Text style={styles.value}>
            {session?.contactLabel ?? currentUser.username}
          </Text>
        </View>
        <View style={styles.infoRow}>
          <Text style={styles.label}>Profile verification</Text>
          <Text
            style={[
              styles.value,
              { color: currentUser.isVerified ? Colors.success : Colors.primary },
            ]}
          >
            {currentUser.isVerified ? 'Verified' : 'Not verified'}
          </Text>
        </View>
        {!currentUser.isVerified && (
          <Pressable
            onPress={() => router.push('/onboarding/step3')}
            style={styles.verifyLinkRow}
          >
            <Text style={styles.verifyLink}>Complete selfie verification →</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Privacy & Safety</Text>

        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.toggleTitle}>Show approximate distance</Text>
            <Text style={styles.toggleSub}>
              Displays km away without sharing exact coordinates.
            </Text>
          </View>
          <Switch
            value={safetySettings.showDistance}
            onValueChange={(v) => updateSafetySettings({ showDistance: v })}
            trackColor={{ true: Colors.primary, false: Colors.border }}
          />
        </View>

        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.toggleTitle}>Show active status</Text>
            <Text style={styles.toggleSub}>
              Lets matches see when you are active now.
            </Text>
          </View>
          <Switch
            value={safetySettings.showOnlineStatus}
            onValueChange={(v) => updateSafetySettings({ showOnlineStatus: v })}
            trackColor={{ true: Colors.primary, false: Colors.border }}
          />
        </View>

        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.toggleTitle}>Allow Open Chat notes</Text>
            <Text style={styles.toggleSub}>
              Receive up to 7-message Open Chat requests from nearby users.
            </Text>
          </View>
          <Switch
            value={safetySettings.allowOpenChatNotes}
            onValueChange={(v) => updateSafetySettings({ allowOpenChatNotes: v })}
            trackColor={{ true: Colors.primary, false: Colors.border }}
          />
        </View>

        <View style={[styles.infoRow, { marginTop: Spacing.xs }]}>
          <Text style={styles.label}>Blocked accounts</Text>
          <Text style={styles.value}>{blockedUserIds.length}</Text>
        </View>
      </View>

      <View style={styles.actionsStack}>
        <SecondaryButton title="Sign Out" onPress={handleLogout} />
        <Pressable onPress={handleDeleteAccount} style={styles.deleteBtn}>
          <Text style={styles.deleteText}>Delete Account</Text>
        </Pressable>
      </View>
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
  title: {
    ...Typography.h2,
    color: Colors.textPrimary,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.lg,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    ...Shadows.card,
  },
  sectionTitle: {
    ...Typography.h3,
    color: Colors.textPrimary,
    marginBottom: Spacing.sm,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.xs,
  },
  label: {
    ...Typography.body,
    color: Colors.textSecondary,
  },
  value: {
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
  },
  verifyLinkRow: {
    marginTop: Spacing.xs,
  },
  verifyLink: {
    ...Typography.label,
    color: Colors.primary,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
  },
  toggleTitle: {
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
  },
  toggleSub: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  actionsStack: {
    gap: Spacing.md,
    marginTop: Spacing.sm,
    marginBottom: Spacing.xl,
  },
  deleteBtn: {
    alignItems: 'center',
    paddingVertical: Spacing.sm,
  },
  deleteText: {
    ...Typography.bodyMedium,
    color: Colors.error,
  },
});

