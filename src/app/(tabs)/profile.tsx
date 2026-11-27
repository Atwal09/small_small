import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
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
  const { currentUser } = useApp();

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
        <IconCircleButton
          icon={<Ionicons name="settings-outline" size={20} color={Colors.textPrimary} />}
          onPress={() => router.push('/settings')}
          accessibilityLabel="Settings"
          size={40}
        />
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
});

