import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScreenContainer } from '../components/ScreenContainer';
import {
  IconCircleButton,
  PrimaryButton,
  SecondaryButton,
} from '../components/Buttons';
import { useApp } from '../store/AppContext';
import { Colors, Layout, Radii, Shadows, Spacing, Typography } from '../theme/tokens';

export default function SettingsScreen() {
  const {
    session,
    currentUser,
    apiBaseUrl,
    backendReachable,
    safetySettings,
    blockedUsers,
    setApiBaseUrl,
    updateSafetySettings,
    unblockUser,
    logout,
    deleteAccount,
  } = useApp();

  const [serverDraft, setServerDraft] = useState(apiBaseUrl);
  const [testingServer, setTestingServer] = useState(false);

  const handleSaveServer = async () => {
    setTestingServer(true);
    try {
      const ok = await setApiBaseUrl(serverDraft);
      Alert.alert(
        ok ? 'Backend Connected' : 'Server Unreachable',
        ok
          ? `Connected to ${serverDraft}`
          : `Could not reach ${serverDraft}. Make sure the Node.js server is running and reachable from this device.`,
      );
    } finally {
      setTestingServer(false);
    }
  };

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
          <Text style={styles.value}>{blockedUsers.length}</Text>
        </View>

        {blockedUsers.map((user) => (
          <View key={user.id} style={styles.blockedRow}>
            <Text style={styles.blockedName}>
              {user.firstName} (@{user.username})
            </Text>
            <Pressable onPress={() => unblockUser(user.id)}>
              <Text style={styles.unblockText}>Unblock</Text>
            </Pressable>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <View style={styles.serverHeader}>
          <Text style={styles.sectionTitle}>Node.js Backend</Text>
          <View
            style={[
              styles.statusBadge,
              {
                backgroundColor: backendReachable
                  ? Colors.successSurface
                  : Colors.errorSurface,
              },
            ]}
          >
            <Text
              style={[
                styles.statusBadgeText,
                { color: backendReachable ? Colors.success : Colors.error },
              ]}
            >
              {backendReachable ? 'Connected' : 'Offline'}
            </Text>
          </View>
        </View>
        <Text style={styles.toggleSub}>
          Set your PC’s Wi-Fi IP (e.g. http://192.168.1.10:8787) or deployed API URL.
        </Text>
        <TextInput
          value={serverDraft}
          onChangeText={setServerDraft}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.serverInput}
        />
        <PrimaryButton
          title="Test & Save Server URL"
          onPress={handleSaveServer}
          loading={testingServer}
          compact
        />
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
  blockedRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.xs,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
  },
  blockedName: {
    ...Typography.body,
    color: Colors.textPrimary,
  },
  unblockText: {
    ...Typography.captionBold,
    color: Colors.primary,
  },
  serverHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statusBadge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  statusBadgeText: {
    ...Typography.captionBold,
  },
  serverInput: {
    minHeight: Layout.minTouchTarget,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    marginTop: Spacing.sm,
    marginBottom: Spacing.sm,
    ...Typography.body,
    color: Colors.textPrimary,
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
