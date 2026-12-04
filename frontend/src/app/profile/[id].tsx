import React, { useState } from 'react';
import { Alert, Image, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScreenContainer } from '../../components/ScreenContainer';
import { IconCircleButton, PrimaryButton } from '../../components/Buttons';
import { VerifiedBadge } from '../../components/VerifiedBadge';
import { SafetyActionSheet } from '../../components/SafetyActionSheet';
import { useApp } from '../../store/AppContext';
import { Colors, Radii, Shadows, Spacing, Typography } from '../../theme/tokens';

export default function ExpandedProfileScreen() {
  const { id, preview } = useLocalSearchParams<{ id?: string; preview?: string }>();
  const {
    currentUser,
    discoverProfiles,
    connections,
    conversations,
    likeProfile,
    passProfile,
    unmatchUser,
    openOrCreateChatWithProfile,
    blockUser,
    reportUser,
  } = useApp();

  const [safetyVisible, setSafetyVisible] = useState(false);

  const isPreview = preview === '1';
  const profile = isPreview
    ? currentUser
    : discoverProfiles.find((p) => p.id === id) ||
      connections.find((c) => c.profile.id === id)?.profile ||
      conversations.find((c) => c.participant.id === id)?.participant ||
      currentUser;

  const sharedInterests = currentUser.interests.filter((i) =>
    profile.interests.includes(i),
  );

  const isMatched = connections.some(
    (c) => c.kind === 'match' && c.profile.id === profile.id,
  );

  const handleOpenChat = async () => {
    if (!currentUser.isVerified) {
      Alert.alert(
        'Verification Pending',
        'Your ID is pending admin verification. You can like, skip, and rewind now — messaging unlocks once verified.',
      );
      return;
    }
    try {
      const convId = await openOrCreateChatWithProfile(profile, isMatched);
      if (convId) {
        router.replace({ pathname: '/chat/[id]', params: { id: convId } });
      }
    } catch (err) {
      Alert.alert(
        'Cannot Open Chat',
        err instanceof Error ? err.message : 'Unable to start conversation.',
      );
    }
  };

  return (
    <ScreenContainer edges={['top', 'bottom']} constrainFormWidth>
      <View style={styles.topBar}>
        <IconCircleButton
          icon={<Ionicons name="chevron-down" size={20} color={Colors.textPrimary} />}
          onPress={() => router.back()}
          accessibilityLabel="Collapse profile"
          size={40}
        />
        <Text style={styles.headerName}>
          {profile.firstName} {profile.lastName ?? ''}, {profile.age}
        </Text>
        {!isPreview ? (
          <IconCircleButton
            icon={
              <Ionicons name="ellipsis-horizontal" size={20} color={Colors.textPrimary} />
            }
            onPress={() => setSafetyVisible(true)}
            accessibilityLabel="Safety actions"
            size={40}
          />
        ) : (
          <View style={{ width: 40 }} />
        )}
      </View>

      <ScreenContainer
        scroll
        edges={[]}
        contentStyle={{ paddingHorizontal: 0, paddingBottom: Spacing.xl }}
      >
        <View style={styles.heroWrap}>
          <Image
            source={{ uri: profile.photos[0] }}
            style={styles.heroPhoto}
            resizeMode="cover"
          />
          <View style={styles.heroBadges}>
            {profile.isVerified ? (
              <VerifiedBadge label="Photo verified" />
            ) : (
              <View />
            )}
            {profile.distanceKm !== undefined ? (
              <View style={styles.distancePill}>
                <Text style={styles.distanceText}>
                  {profile.distanceKm} km away
                </Text>
              </View>
            ) : null}
          </View>
        </View>

        {!isPreview && sharedInterests.length > 0 && (
          <View style={styles.sharedBanner}>
            <Ionicons name="sparkles" size={16} color={Colors.primary} />
            <Text style={styles.sharedText}>
              You both like{' '}
              <Text style={styles.sharedHighlight}>
                {sharedInterests.slice(0, 2).join(' & ')}
              </Text>
            </Text>
          </View>
        )}

        <View style={styles.card}>
          <Text style={styles.cardTitle}>About {profile.firstName}</Text>
          <Text style={styles.cardBody}>{profile.bio || 'No bio added yet.'}</Text>
        </View>

        <View style={styles.card}>
          <View style={styles.gridRow}>
            <View style={styles.gridCell}>
              <Text style={styles.metaLabel}>Looking for</Text>
              <Text style={styles.metaValue}>
                {profile.openTo.join(' & ') || 'Open'}
              </Text>
            </View>
            <View style={styles.gridCell}>
              <Text style={styles.metaLabel}>Profession</Text>
              <Text style={styles.metaValue}>{profile.profession || '—'}</Text>
            </View>
          </View>
          <View style={[styles.gridRow, { marginTop: Spacing.md }]}>
            <View style={styles.gridCell}>
              <Text style={styles.metaLabel}>Education</Text>
              <Text style={styles.metaValue}>{profile.education || '—'}</Text>
            </View>
            <View style={styles.gridCell}>
              <Text style={styles.metaLabel}>Lifestyle</Text>
              <Text style={styles.metaValue}>
                {profile.lifestyle || profile.dietary || '—'}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Interests</Text>
          <View style={styles.chipsWrap}>
            {profile.interests.map((tag) => (
              <View key={tag} style={styles.interestChip}>
                <Text style={styles.interestText}>{tag}</Text>
              </View>
            ))}
          </View>
        </View>

        {profile.photos.slice(1).map((uri, index) => (
          <Image
            key={`${uri}_${index}`}
            source={{ uri }}
            style={styles.extraPhoto}
            resizeMode="cover"
          />
        ))}
      </ScreenContainer>

      {!isPreview && (
        <View style={styles.stickyBar}>
          {isMatched ? (
            <>
              <IconCircleButton
                icon={
                  <Ionicons
                    name="person-remove-outline"
                    size={22}
                    color={Colors.error}
                  />
                }
                onPress={() =>
                  Alert.alert(
                    `Unmatch ${profile.firstName}?`,
                    'Removes this match and disables mutual chat.',
                    [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Unmatch',
                        style: 'destructive',
                        onPress: async () => {
                          await unmatchUser(profile.id);
                          router.back();
                        },
                      },
                    ],
                  )
                }
                accessibilityLabel={`Unmatch ${profile.firstName}`}
                size={52}
                elevated
              />
              <PrimaryButton
                title={`Message ${profile.firstName}`}
                onPress={handleOpenChat}
                style={{ flex: 1 }}
              />
            </>
          ) : (
            <>
              <IconCircleButton
                icon={<Ionicons name="close" size={26} color={Colors.textPrimary} />}
                onPress={async () => {
                  await passProfile(profile.id);
                  router.back();
                }}
                accessibilityLabel="Pass"
                size={54}
                elevated
              />
              <IconCircleButton
                icon={
                  <Ionicons
                    name="chatbox-ellipses-outline"
                    size={24}
                    color={Colors.primary}
                  />
                }
                onPress={handleOpenChat}
                accessibilityLabel="Send Open Chat note"
                size={54}
                backgroundColor={Colors.surfaceTinted}
                bordered={false}
                elevated
              />
              <IconCircleButton
                icon={<Ionicons name="heart" size={28} color={Colors.textOnPrimary} />}
                onPress={async () => {
                  await likeProfile(profile.id);
                  router.back();
                }}
                accessibilityLabel="Like"
                size={60}
                backgroundColor={Colors.accent}
                bordered={false}
                elevated
              />
            </>
          )}
        </View>
      )}

      <SafetyActionSheet
        visible={safetyVisible}
        userName={profile.firstName}
        onClose={() => setSafetyVisible(false)}
        onBlock={async () => {
          await blockUser(profile.id);
          router.back();
        }}
        onReport={async (reason) => {
          await reportUser(profile.id, reason);
          router.back();
        }}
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
  },
  headerName: {
    ...Typography.h3,
    color: Colors.textPrimary,
  },
  heroWrap: {
    width: '100%',
    height: 360,
    borderRadius: Radii.xl,
    overflow: 'hidden',
    position: 'relative',
    marginBottom: Spacing.md,
    backgroundColor: Colors.surfaceTinted,
  },
  heroPhoto: {
    width: '100%',
    height: '100%',
  },
  heroBadges: {
    position: 'absolute',
    left: Spacing.sm,
    right: Spacing.sm,
    bottom: Spacing.sm,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  distancePill: {
    backgroundColor: Colors.translucentWhite,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  distanceText: {
    ...Typography.captionBold,
    color: Colors.textPrimary,
  },
  sharedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.surfaceTinted,
    padding: Spacing.md,
    borderRadius: Radii.md,
    marginBottom: Spacing.md,
  },
  sharedText: {
    ...Typography.body,
    color: Colors.textPrimary,
    flex: 1,
  },
  sharedHighlight: {
    color: Colors.primary,
    fontWeight: '700',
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
  gridRow: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  gridCell: {
    flex: 1,
  },
  metaLabel: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginBottom: 2,
  },
  metaValue: {
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  interestChip: {
    backgroundColor: Colors.surfaceTinted,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  interestText: {
    ...Typography.captionBold,
    color: Colors.primary,
  },
  extraPhoto: {
    width: '100%',
    height: 300,
    borderRadius: Radii.xl,
    marginBottom: Spacing.md,
  },
  stickyBar: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
    backgroundColor: Colors.background,
  },
});
