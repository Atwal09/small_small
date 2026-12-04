import React, { useState } from 'react';
import {
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScreenContainer } from '../components/ScreenContainer';
import {
  IconCircleButton,
  PrimaryButton,
  SecondaryButton,
  SelectableChip,
} from '../components/Buttons';
import { DistanceSlider } from '../components/DistanceSlider';
import {
  LocationPickerModal,
  SelectedLocation,
} from '../components/LocationPickerModal';
import { NON_BINARY_SUB_IDENTITIES } from '../services/mockData';
import { useApp } from '../store/AppContext';
import { GenderPreference, IntentOption } from '../types/models';
import { Colors, Radii, Shadows, Spacing, Typography } from '../theme/tokens';

const STORY_EXPIRY_OPTIONS: { label: string; value: 6 | 12 | 24 | 48 }[] = [
  { label: '6 hrs', value: 6 },
  { label: '12 hrs', value: 12 },
  { label: '24 hrs', value: 24 },
  { label: '48 hrs', value: 48 },
];

const OPEN_CHAT_WHO: { label: string; value: 'everyone' | 'verified' | 'hangouts' }[] = [
  { label: 'Everyone nearby', value: 'everyone' },
  { label: 'Verified only', value: 'verified' },
  { label: 'Hangout members', value: 'hangouts' },
];

export default function SettingsScreen() {
  const {
    session,
    currentUser,
    freeRewindsRemaining,
    discoveryFilters,
    safetySettings,
    blockedUsers,
    updateCurrentUser,
    updateDiscoveryFilters,
    updateSafetySettings,
    unblockUser,
    logout,
    deactivateAccount,
    deleteAccount,
  } = useApp();

  const [locationModalVisible, setLocationModalVisible] = useState(false);

  const handleSelectLocation = async (loc: SelectedLocation) => {
    try {
      await updateCurrentUser({
        city: loc.city,
        ...(loc.neighborhood ? { neighborhood: loc.neighborhood } : {}),
        ...(typeof loc.latitude === 'number' && typeof loc.longitude === 'number'
          ? { latitude: loc.latitude, longitude: loc.longitude }
          : {}),
      });
    } catch (err) {
      Alert.alert(
        'Location Update Failed',
        err instanceof Error ? err.message : 'Unable to update location.',
      );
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

  const handleDeactivate = () => {
    Alert.alert(
      'Deactivate Account',
      'Your profile will be hidden from Discover and Explore. Sign back in anytime to recover your account.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Deactivate',
          style: 'destructive',
          onPress: async () => {
            try {
              await deactivateAccount();
              router.replace('/welcome');
            } catch (err) {
              Alert.alert(
                'Deactivate Failed',
                err instanceof Error ? err.message : 'Unable to deactivate account right now.',
              );
            }
          },
        },
      ],
    );
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account',
      'This permanently removes your profile, matches, messages, and hangouts. This action cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              'Final Confirmation',
              'Are you completely sure you want to permanently delete your Affordating account?',
              [
                { text: 'Keep Account', style: 'cancel' },
                {
                  text: 'Delete Forever',
                  style: 'destructive',
                  onPress: async () => {
                    try {
                      await deleteAccount();
                      router.replace('/welcome');
                    } catch (err) {
                      Alert.alert(
                        'Delete Failed',
                        err instanceof Error ? err.message : 'Unable to delete account right now.',
                      );
                    }
                  },
                },
              ],
            );
          },
        },
      ],
    );
  };

  const notifPrefs = safetySettings.notificationPrefs || {
    matches: true,
    likes: true,
    messages: true,
    hangouts: true,
    blindDate: true,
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

      {/* Account & Trust */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Account & Verification</Text>
        <View style={styles.infoRow}>
          <Text style={styles.label}>Account</Text>
          <Text style={styles.value} numberOfLines={1}>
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
        {currentUser.reverificationRequested && !currentUser.isVerified && (
          <Pressable
            onPress={() => router.push('/onboarding/step3')}
            style={styles.linkRow}
          >
            <Text style={styles.linkText}>Complete requested re-verification →</Text>
          </Pressable>
        )}
      </View>

      {/* Discovery & Location Preferences */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Location & Discovery</Text>

        <Pressable
          onPress={() => setLocationModalVisible(true)}
          style={styles.locationRow}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.toggleTitle}>Active City</Text>
            <Text style={styles.toggleSub}>
              {currentUser.city}
              {currentUser.neighborhood ? `, ${currentUser.neighborhood}` : ''}
            </Text>
          </View>
          <Text style={styles.linkText}>Change</Text>
        </Pressable>

        <View style={styles.sliderHeader}>
          <Text style={styles.toggleTitle}>Maximum Distance</Text>
          <Text style={styles.linkText}>{discoveryFilters.maxDistanceKm} km</Text>
        </View>
        <DistanceSlider
          value={discoveryFilters.maxDistanceKm}
          min={1}
          max={200}
          onChange={(km) => updateDiscoveryFilters({ maxDistanceKm: km })}
        />

        <Text style={[styles.toggleTitle, { marginTop: Spacing.md, marginBottom: Spacing.xs }]}>
          Show Me
        </Text>
        <View style={styles.chipsWrap}>
          {(
            [
              { label: 'Female', value: 'Women' },
              { label: 'Male', value: 'Men' },
              { label: 'Non-binary', value: 'Non-binary' },
              { label: 'Everyone', value: 'Everyone' },
            ] as { label: string; value: GenderPreference }[]
          ).map((opt) => (
            <SelectableChip
              key={opt.value}
              label={opt.label}
              selected={
                (discoveryFilters.genderPreference ||
                  safetySettings.genderPreference ||
                  'Everyone') === opt.value
              }
              onPress={() => {
                void updateSafetySettings({ genderPreference: opt.value });
                updateDiscoveryFilters({ genderPreference: opt.value });
              }}
            />
          ))}
        </View>

        {(discoveryFilters.genderPreference || safetySettings.genderPreference) === 'Non-binary' ? (
          <View style={[styles.chipsWrap, { marginTop: Spacing.xs }]}>
            {NON_BINARY_SUB_IDENTITIES.map((ident) => {
              const selectedList =
                discoveryFilters.showMeIdentities || safetySettings.showMeIdentities || [];
              const active = selectedList.includes(ident);
              return (
                <SelectableChip
                  key={ident}
                  label={ident}
                  selected={active}
                  onPress={() => {
                    const next = active
                      ? selectedList.filter((i) => i !== ident)
                      : [...selectedList, ident];
                    updateDiscoveryFilters({ showMeIdentities: next });
                    void updateSafetySettings({ showMeIdentities: next });
                  }}
                />
              );
            })}
          </View>
        ) : null}

        <Text style={[styles.toggleTitle, { marginTop: Spacing.md, marginBottom: Spacing.xs }]}>
          Looking For
        </Text>
        <View style={styles.chipsWrap}>
          {(['All', 'Dating', 'New friends', 'Activity buddies'] as (
            | IntentOption
            | 'All'
          )[]).map((intentOpt) => (
            <SelectableChip
              key={intentOpt}
              label={intentOpt}
              selected={
                (discoveryFilters.intent ||
                  safetySettings.intentPreference ||
                  'All') === intentOpt
              }
              onPress={() => {
                void updateSafetySettings({ intentPreference: intentOpt });
                updateDiscoveryFilters({ intent: intentOpt });
              }}
            />
          ))}
        </View>

        <View style={[styles.toggleRow, { marginTop: Spacing.md }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.toggleTitle}>Pause Discovery</Text>
            <Text style={styles.toggleSub}>
              Hide your card temporarily while keeping active chats.
            </Text>
          </View>
          <Switch
            value={Boolean(safetySettings.paused)}
            onValueChange={(v) => updateSafetySettings({ paused: v })}
            thumbColor="#FFFFFF"
            ios_backgroundColor={Colors.border}
            trackColor={{ true: Colors.primary, false: '#D1D5DB' }}
          />
        </View>
      </View>

      {/* Open Chat & Story Preferences */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Open Chat & Stories</Text>

        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.toggleTitle}>Allow Open Chat requests</Text>
            <Text style={styles.toggleSub}>
              Receive intro notes before matching (no links or photos allowed).
            </Text>
          </View>
          <Switch
            value={safetySettings.allowOpenChatNotes}
            onValueChange={(v) => updateSafetySettings({ allowOpenChatNotes: v })}
            thumbColor="#FFFFFF"
            ios_backgroundColor={Colors.border}
            trackColor={{ true: Colors.primary, false: '#D1D5DB' }}
          />
        </View>

        <Text style={[styles.toggleTitle, { marginTop: Spacing.xs, marginBottom: Spacing.xs }]}>
          Who can send Open Chat requests
        </Text>
        <View style={styles.chipsWrap}>
          {OPEN_CHAT_WHO.map((opt) => (
            <SelectableChip
              key={opt.value}
              label={opt.label}
              selected={(safetySettings.openChatWho || 'everyone') === opt.value}
              onPress={() => updateSafetySettings({ openChatWho: opt.value })}
            />
          ))}
        </View>

        <Text style={[styles.toggleTitle, { marginTop: Spacing.md, marginBottom: Spacing.xs }]}>
          My Stories expire after
        </Text>
        <View style={styles.chipsWrap}>
          {STORY_EXPIRY_OPTIONS.map((opt) => (
            <SelectableChip
              key={opt.value}
              label={opt.label}
              selected={(safetySettings.storyExpiryHours || 24) === opt.value}
              onPress={() => updateSafetySettings({ storyExpiryHours: opt.value })}
            />
          ))}
        </View>

        <View style={[styles.toggleRow, { marginTop: Spacing.md }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.toggleTitle}>Join Blind Date Lounge</Text>
            <Text style={styles.toggleSub}>
              Allow mystery interest-first matching in Explore.
            </Text>
          </View>
          <Switch
            value={safetySettings.blindDateOptIn !== false}
            onValueChange={(v) => updateSafetySettings({ blindDateOptIn: v })}
            thumbColor="#FFFFFF"
            ios_backgroundColor={Colors.border}
            trackColor={{ true: Colors.primary, false: '#D1D5DB' }}
          />
        </View>
      </View>

      {/* Privacy & Safety */}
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
            thumbColor="#FFFFFF"
            ios_backgroundColor={Colors.border}
            trackColor={{ true: Colors.primary, false: '#D1D5DB' }}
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
            thumbColor="#FFFFFF"
            ios_backgroundColor={Colors.border}
            trackColor={{ true: Colors.primary, false: '#D1D5DB' }}
          />
        </View>

        <View style={styles.toggleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.toggleTitle}>Read receipts</Text>
            <Text style={styles.toggleSub}>
              Show when matched messages have been read.
            </Text>
          </View>
          <Switch
            value={safetySettings.readReceipts}
            onValueChange={(v) => updateSafetySettings({ readReceipts: v })}
            thumbColor="#FFFFFF"
            ios_backgroundColor={Colors.border}
            trackColor={{ true: Colors.primary, false: '#D1D5DB' }}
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

      {/* Notifications */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Notifications</Text>
        {(
          [
            { key: 'matches', title: 'New Matches' },
            { key: 'likes', title: 'Likes Received' },
            { key: 'messages', title: 'Chat Messages' },
            { key: 'hangouts', title: 'Hangout Requests' },
            { key: 'blindDate', title: 'Blind Date Invites' },
          ] as const
        ).map((item) => (
          <View key={item.key} style={styles.toggleRow}>
            <Text style={[styles.toggleTitle, { flex: 1 }]}>{item.title}</Text>
            <Switch
              value={notifPrefs[item.key] !== false}
              onValueChange={(v) =>
                updateSafetySettings({
                  notificationPrefs: { ...notifPrefs, [item.key]: v },
                })
              }
              thumbColor="#FFFFFF"
              ios_backgroundColor={Colors.border}
              trackColor={{ true: Colors.primary, false: '#D1D5DB' }}
            />
          </View>
        ))}
      </View>

      {/* Affordating+ Promo & Upgrade Plan Section */}
      <View style={styles.plusCard}>
        <View style={{ flex: 1 }}>
          <Text style={styles.plusTitle}>
            {safetySettings.subscriptionTier === 'plus'
              ? 'Affordating+ Active'
              : 'Upgrade to Affordating+'}
          </Text>
          <Text style={styles.toggleSub}>
            Unlimited rewinds ({freeRewindsRemaining}/3 free left), priority Blind Dates, and see who liked you.
          </Text>
        </View>
        <PrimaryButton
          title="Upgrade"
          compact
          onPress={() => router.push('/upgrade')}
        />
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Help & Legal</Text>
        <Pressable
          onPress={() => Linking.openURL('https://affordating.workforme.space/guidelines')}
          style={styles.menuRow}
        >
          <Text style={styles.toggleTitle}>Community Guidelines</Text>
          <Ionicons name="open-outline" size={16} color={Colors.textSecondary} />
        </Pressable>
        <Pressable
          onPress={() => Linking.openURL('https://affordating.workforme.space/terms')}
          style={styles.menuRow}
        >
          <Text style={styles.toggleTitle}>Terms of Service</Text>
          <Ionicons name="open-outline" size={16} color={Colors.textSecondary} />
        </Pressable>
        <Pressable
          onPress={() => Linking.openURL('https://affordating.workforme.space/privacy')}
          style={[styles.menuRow, { borderBottomWidth: 0 }]}
        >
          <Text style={styles.toggleTitle}>Privacy Policy</Text>
          <Ionicons name="open-outline" size={16} color={Colors.textSecondary} />
        </Pressable>
      </View>

      <View style={styles.actionsStack}>
        <SecondaryButton title="Sign Out" onPress={handleLogout} />
        <Pressable onPress={handleDeactivate} style={styles.secondaryDangerBtn}>
          <Text style={styles.secondaryDangerText}>Deactivate Account</Text>
        </Pressable>
        <Pressable onPress={handleDeleteAccount} style={styles.deleteBtn}>
          <Text style={styles.deleteText}>Delete Account Permanently</Text>
        </Pressable>
      </View>

      <LocationPickerModal
        visible={locationModalVisible}
        currentCity={currentUser.city}
        onClose={() => setLocationModalVisible(false)}
        onSelect={(loc) => void handleSelectLocation(loc)}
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
  title: {
    ...Typography.h2,
    color: Colors.textPrimary,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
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
    paddingVertical: 6,
  },
  label: {
    ...Typography.body,
    color: Colors.textSecondary,
  },
  value: {
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
    maxWidth: '62%',
  },
  linkRow: {
    marginTop: Spacing.xs,
    paddingTop: Spacing.xs,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
  },
  linkText: {
    ...Typography.captionBold,
    color: Colors.primary,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderSubtle,
    marginBottom: Spacing.sm,
  },
  sliderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.xs,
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
    paddingVertical: 8,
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
  plusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.surfaceTinted,
    borderRadius: Radii.xl,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  plusTitle: {
    ...Typography.h3,
    color: Colors.primary,
    marginBottom: 2,
  },
  menuRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderSubtle,
  },
  actionsStack: {
    gap: Spacing.sm,
    marginBottom: Spacing.xxl,
  },
  secondaryDangerBtn: {
    alignItems: 'center',
    paddingVertical: Spacing.xs,
  },
  secondaryDangerText: {
    ...Typography.label,
    color: Colors.textSecondary,
  },
  deleteBtn: {
    alignItems: 'center',
    paddingVertical: Spacing.xs,
  },
  deleteText: {
    ...Typography.label,
    color: Colors.error,
  },
});
