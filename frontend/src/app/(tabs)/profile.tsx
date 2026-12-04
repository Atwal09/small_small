import React, { useMemo, useState } from 'react';
import {
  Image,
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
  SecondaryButton,
} from '../../components/Buttons';
import { NotificationBellButton } from '../../components/NotificationBellButton';
import { useApp } from '../../store/AppContext';
import { Colors, Radii, Shadows, Spacing, Typography } from '../../theme/tokens';

export default function ProfileTabScreen() {
  const { currentUser, freeRewindsRemaining, safetySettings } = useApp();
  const [failedUris, setFailedUris] = useState<Record<string, boolean>>({});

  const validPhotos = useMemo(
    () =>
      (currentUser.photos || []).filter(
        (u) => typeof u === 'string' && u.trim().length > 0 && !u.startsWith('file://'),
      ),
    [currentUser.photos],
  );

  const completion = useMemo(() => {
    let score = 0;
    if (currentUser.firstName) score += 20;
    if (validPhotos.length >= 2) score += 20;
    if (currentUser.bio && currentUser.bio.length >= 10) score += 20;
    if (currentUser.openTo.length > 0) score += 15;
    if (currentUser.interests.length > 0) score += 10;
    if (currentUser.height) score += 5;
    if (currentUser.isVerified) score += 10;
    return Math.min(100, score);
  }, [currentUser, validPhotos.length]);

  const avatarUri = validPhotos[0];

  return (
    <ScreenContainer scroll edges={['top']}>
      <View style={styles.topBar}>
        <Text style={styles.title}>Profile</Text>
        <View style={styles.topBarActions}>
          <NotificationBellButton />
          <IconCircleButton
            icon={<Ionicons name="settings-outline" size={20} color={Colors.textPrimary} />}
            onPress={() => router.push('/settings')}
            accessibilityLabel="Settings"
            size={38}
          />
        </View>
      </View>

      <View style={styles.summaryCard}>
        <View style={styles.avatarWrap}>
          {avatarUri && !failedUris[avatarUri] ? (
            <Image
              source={{ uri: avatarUri }}
              style={styles.avatar}
              onError={() =>
                setFailedUris((prev) => ({ ...prev, [avatarUri]: true }))
              }
            />
          ) : (
            <View style={[styles.avatar, styles.avatarEmpty]}>
              <Ionicons name="person" size={34} color={Colors.textSecondary} />
            </View>
          )}
          {currentUser.isVerified ? (
            <View style={styles.verifiedBadge}>
              <Ionicons name="checkmark" size={14} color={Colors.textOnPrimary} />
            </View>
          ) : null}
        </View>

        <Text style={styles.name}>
          {currentUser.firstName || 'Your Profile'}
          {currentUser.age ? `, ${currentUser.age}` : ''}
        </Text>
        <Text style={styles.subtitle}>
          @{currentUser.username || 'username'} · {currentUser.city || 'Location unset'}
        </Text>

        {!currentUser.isVerified ? (
          <Pressable
            onPress={() => router.push('/verification-status')}
            style={styles.pendingPill}
          >
            <Ionicons
              name={currentUser.reverificationRequested ? 'alert-circle-outline' : 'shield-outline'}
              size={14}
              color={Colors.primary}
            />
            <Text style={styles.pendingPillText}>
              {currentUser.reverificationRequested
                ? 'Re-verification requested — tap for details'
                : 'Verification pending — tap to view status'}
            </Text>
          </Pressable>
        ) : null}

        <View style={styles.completionHeader}>
          <Text style={styles.completionLabel}>Profile strength</Text>
          <Text style={styles.completionPct}>{completion}%</Text>
        </View>
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${completion}%` }]} />
        </View>

        <View style={styles.ctaRow}>
          <PrimaryButton
            title="Edit Profile"
            onPress={() => router.push('/edit-profile')}
            compact
            style={{ flex: 1 }}
          />
          <SecondaryButton
            title="View Card"
            onPress={() =>
              router.push({ pathname: '/profile/[id]', params: { id: currentUser.id } })
            }
            compact
            style={{ flex: 1 }}
          />
        </View>
      </View>

      {/* Upgrade Plan Promo Banner */}
      <Pressable onPress={() => router.push('/upgrade')} style={styles.upgradeBanner}>
        <View style={{ flex: 1 }}>
          <Text style={styles.upgradeTitle}>
            {safetySettings.subscriptionTier === 'plus'
              ? 'Affordating+ Member'
              : 'Upgrade to Affordating+'}
          </Text>
          <Text style={styles.upgradeSub}>
            {freeRewindsRemaining}/3 free rewinds remaining · Unlimited rewinds & Open Chat notes
          </Text>
        </View>
        <Ionicons name="sparkles" size={20} color={Colors.accent} />
      </Pressable>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>About me</Text>
        <Text style={styles.cardBody}>
          {currentUser.bio || 'Add a short bio so people nearby know what you enjoy.'}
        </Text>
      </View>

      {currentUser.openTo.length > 0 ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Open to</Text>
          <View style={styles.chipsWrap}>
            {currentUser.openTo.map((item) => (
              <View key={item} style={styles.chip}>
                <Text style={styles.chipText}>{item}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      <View style={styles.card}>
        <View style={styles.photosHeader}>
          <Text style={styles.cardTitle}>Photos ({validPhotos.length})</Text>
          <Pressable onPress={() => router.push('/edit-profile')}>
            <Text style={styles.managePhotosLink}>Manage</Text>
          </Pressable>
        </View>
        <View style={styles.photosGrid}>
          {[0, 1, 2, 3].map((slotIdx) => {
            const uri = validPhotos[slotIdx];
            if (!uri) {
              return (
                <Pressable
                  key={`empty_${slotIdx}`}
                  onPress={() => router.push('/edit-profile')}
                  style={[styles.gridPhoto, styles.emptySlotPhoto]}
                >
                  <Ionicons name="add-circle-outline" size={24} color={Colors.textMuted} />
                </Pressable>
              );
            }
            return (
              <View key={`${uri}_${slotIdx}`} style={styles.gridPhoto}>
                {failedUris[uri] ? (
                  <Pressable
                    onPress={() =>
                      setFailedUris((prev) => ({ ...prev, [uri]: false }))
                    }
                    style={styles.photoFallback}
                  >
                    <Ionicons name="image-outline" size={24} color={Colors.textMuted} />
                    <Text style={styles.photoRetry}>Tap to reload</Text>
                  </Pressable>
                ) : (
                  <Image
                    source={{ uri }}
                    style={StyleSheet.absoluteFill}
                    resizeMode="cover"
                    onError={() =>
                      setFailedUris((prev) => ({ ...prev, [uri]: true }))
                    }
                  />
                )}
              </View>
            );
          })}
        </View>
      </View>

      {currentUser.interests.length > 0 ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Interests</Text>
          <View style={styles.chipsWrap}>
            {currentUser.interests.map((tag) => (
              <View key={tag} style={styles.chip}>
                <Text style={styles.chipText}>{tag}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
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
  topBarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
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
    marginBottom: Spacing.sm,
  },
  pendingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.surfaceTinted,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    marginBottom: Spacing.md,
  },
  pendingPillText: {
    ...Typography.captionBold,
    color: Colors.primary,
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
  upgradeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.surfaceTinted,
    borderRadius: Radii.lg,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  upgradeTitle: {
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
  },
  upgradeSub: {
    ...Typography.caption,
    color: Colors.textSecondary,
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
  photosHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  managePhotosLink: {
    ...Typography.captionBold,
    color: Colors.primary,
  },
  noPhotosBox: {
    alignItems: 'center',
    gap: Spacing.xs,
    paddingVertical: Spacing.md,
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
    overflow: 'hidden',
  },
  emptySlotPhoto: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  photoFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  photoRetry: {
    ...Typography.caption,
    color: Colors.textMuted,
  },
});
