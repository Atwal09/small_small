import React, { useState } from 'react';
import {
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScreenContainer } from '../../components/ScreenContainer';
import {
  IconCircleButton,
  PrimaryButton,
  TintedButton,
} from '../../components/Buttons';
import { useApp } from '../../store/AppContext';
import { Colors, Radii, Shadows, Spacing, Typography } from '../../theme/tokens';

export default function MyProfileScreen() {
  const { currentUser, notifications, refreshNotifications } = useApp();
  const [notifOpen, setNotifOpen] = useState(false);

  const openNotifications = () => {
    setNotifOpen(true);
    void refreshNotifications();
  };

  const completionFields = [
    currentUser.photos.length >= 2,
    Boolean(currentUser.firstName),
    Boolean(currentUser.bio),
    currentUser.interests.length > 0,
    Boolean(currentUser.profession),
    Boolean(currentUser.education),
    currentUser.isVerified,
  ];
  const completionPct = Math.round(
    (completionFields.filter(Boolean).length / completionFields.length) * 100,
  );

  return (
    <ScreenContainer scroll edges={['top']} constrainFormWidth>
      <View style={styles.topBar}>
        <Text style={styles.title}>Profile</Text>
        <View style={styles.topBarActions}>
          <View style={styles.notifBtnWrap}>
            <IconCircleButton
              icon={
                <Ionicons
                  name="notifications-outline"
                  size={20}
                  color={Colors.textPrimary}
                />
              }
              onPress={openNotifications}
              accessibilityLabel="Notifications"
              size={40}
            />
            {notifications.length > 0 ? (
              <View style={styles.notifBadge}>
                <Text style={styles.notifBadgeText}>
                  {notifications.length > 9 ? '9+' : notifications.length}
                </Text>
              </View>
            ) : null}
          </View>
          <IconCircleButton
            icon={<Ionicons name="settings-outline" size={20} color={Colors.textPrimary} />}
            onPress={() => router.push('/settings')}
            accessibilityLabel="Settings"
            size={40}
          />
        </View>
      </View>

      <View style={styles.summaryCard}>
        <View style={styles.avatarWrap}>
          {currentUser.photos[0] ? (
            <Image source={{ uri: currentUser.photos[0] }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.avatarEmpty]}>
              <Ionicons name="person" size={32} color={Colors.textSecondary} />
            </View>
          )}
          {currentUser.isVerified && (
            <View style={styles.verifiedBadge}>
              <Ionicons name="checkmark" size={13} color={Colors.textOnPrimary} />
            </View>
          )}
        </View>

        <Text style={styles.name}>
          {currentUser.firstName}, {currentUser.age}
        </Text>
        <Text style={styles.subtitle}>
          {currentUser.profession ? `${currentUser.profession} · ` : ''}
          {currentUser.city}
        </Text>

        <View style={styles.completionHeader}>
          <Text style={styles.completionLabel}>Profile completion</Text>
          <Text style={styles.completionPct}>{completionPct}%</Text>
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${completionPct}%` }]} />
        </View>

        <View style={styles.ctaRow}>
          <PrimaryButton
            title="Edit Profile"
            onPress={() => router.push('/edit-profile')}
            compact
            style={{ flex: 1 }}
          />
          <TintedButton
            title="Preview Profile"
            onPress={() =>
              router.push({
                pathname: '/profile/[id]',
                params: { id: currentUser.id, preview: '1' },
              })
            }
            compact
            style={{ flex: 1 }}
          />
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>About me</Text>
        <Text style={styles.cardBody}>
          {currentUser.bio || 'Add a short bio to let people know your vibe.'}
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Interests</Text>
        <View style={styles.chipsWrap}>
          {currentUser.interests.map((item) => (
            <View key={item} style={styles.chip}>
              <Text style={styles.chipText}>{item}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={[styles.card, { marginBottom: Spacing.xl }]}>
        <Text style={styles.cardTitle}>Photos</Text>
        <View style={styles.photosGrid}>
          {currentUser.photos.map((uri, idx) => (
            <Image
              key={`${uri}_${idx}`}
              source={{ uri }}
              style={styles.gridPhoto}
              resizeMode="cover"
            />
          ))}
        </View>
      </View>

      {/* Notifications Modal */}
      <Modal
        visible={notifOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setNotifOpen(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setNotifOpen(false)}
        >
          <Pressable style={styles.modalSheet} onPress={() => {}}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Notifications</Text>
              <Pressable onPress={() => setNotifOpen(false)}>
                <Ionicons name="close" size={22} color={Colors.textPrimary} />
              </Pressable>
            </View>

            {notifications.length === 0 ? (
              <View style={styles.emptyNotif}>
                <Ionicons
                  name="notifications-off-outline"
                  size={34}
                  color={Colors.textMuted}
                />
                <Text style={styles.emptyNotifTitle}>All caught up</Text>
                <Text style={styles.emptyNotifSub}>
                  Likes, mutual matches, messages, and hangout updates will appear here.
                </Text>
              </View>
            ) : (
              <FlatList
                data={notifications}
                keyExtractor={(item) => item.id}
                style={{ maxHeight: 420 }}
                showsVerticalScrollIndicator={false}
                ItemSeparatorComponent={() => <View style={styles.notifSep} />}
                renderItem={({ item }) => (
                  <Pressable
                    onPress={() => {
                      setNotifOpen(false);
                      router.push(item.route as never);
                    }}
                    style={styles.notifRow}
                  >
                    {item.avatarUrl ? (
                      <Image
                        source={{ uri: item.avatarUrl }}
                        style={styles.notifAvatar}
                      />
                    ) : (
                      <View style={[styles.notifAvatar, styles.avatarEmpty]}>
                        <Ionicons
                          name="notifications"
                          size={18}
                          color={Colors.primary}
                        />
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={styles.notifTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={styles.notifBody} numberOfLines={2}>
                        {item.body}
                      </Text>
                    </View>
                    <Text style={styles.notifTime}>{item.timeLabel}</Text>
                  </Pressable>
                )}
              />
            )}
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
  },
  title: {
    ...Typography.h1,
    color: Colors.textPrimary,
  },
  summaryCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.lg,
    alignItems: 'center',
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    ...Shadows.card,
  },
  avatarWrap: {
    position: 'relative',
    marginBottom: Spacing.sm,
  },
  avatar: {
    width: 84,
    height: 84,
    borderRadius: 42,
  },
  avatarEmpty: {
    backgroundColor: Colors.surfaceTinted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verifiedBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: Colors.success,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Colors.surface,
  },
  name: {
    ...Typography.h2,
    color: Colors.textPrimary,
  },
  subtitle: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: 2,
    marginBottom: Spacing.md,
  },
  completionHeader: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  completionLabel: {
    ...Typography.captionBold,
    color: Colors.textSecondary,
  },
  completionPct: {
    ...Typography.captionBold,
    color: Colors.primary,
  },
  progressTrack: {
    width: '100%',
    height: 6,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surfaceTinted,
    overflow: 'hidden',
    marginBottom: Spacing.md,
  },
  progressFill: {
    height: '100%',
    backgroundColor: Colors.primary,
    borderRadius: Radii.pill,
  },
  ctaRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    width: '100%',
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
  cardTitle: {
    ...Typography.h3,
    color: Colors.textPrimary,
    marginBottom: Spacing.xs,
  },
  cardBody: {
    ...Typography.body,
    color: Colors.textSecondary,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  chip: {
    backgroundColor: Colors.surfaceTinted,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  chipText: {
    ...Typography.captionBold,
    color: Colors.primary,
  },
  photosGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  gridPhoto: {
    width: '48%',
    aspectRatio: 0.9,
    borderRadius: Radii.md,
    backgroundColor: Colors.surfaceTinted,
  },
  topBarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  notifBtnWrap: {
    position: 'relative',
  },
  notifBadge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: Colors.background,
  },
  notifBadgeText: {
    color: Colors.textOnPrimary,
    fontSize: 10,
    fontWeight: '800',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.xs,
  },
  modalTitle: {
    ...Typography.h2,
    color: Colors.textPrimary,
  },
  emptyNotif: {
    alignItems: 'center',
    paddingVertical: Spacing.xl,
    gap: Spacing.xs,
  },
  emptyNotifTitle: {
    ...Typography.h3,
    color: Colors.textPrimary,
  },
  emptyNotifSub: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  notifRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
  },
  notifSep: {
    height: 1,
    backgroundColor: Colors.borderSubtle,
  },
  notifAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  notifTitle: {
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
  },
  notifBody: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  notifTime: {
    ...Typography.caption,
    color: Colors.textMuted,
  },
});

