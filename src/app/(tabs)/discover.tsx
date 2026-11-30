import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { ScreenContainer } from '../../components/ScreenContainer';
import { BrandLogo } from '../../components/BrandLogo';
import {
  IconCircleButton,
  PrimaryButton,
  SecondaryButton,
  SelectableChip,
} from '../../components/Buttons';
import { VerifiedBadge } from '../../components/VerifiedBadge';
import { useApp } from '../../store/AppContext';
import { IntentOption } from '../../types/models';
import { Colors, Radii, Shadows, Spacing, Typography } from '../../theme/tokens';
import { useResponsive } from '../../utils/responsive';

export default function DiscoverScreen() {
  const {
    isSyncing,
    backendReachable,
    currentUser,
    discoverProfiles,
    canRewind,
    discoveryFilters,
    lastMatchBanner,
    refreshAll,
    likeProfile,
    passProfile,
    rewindLastPass,
    updateDiscoveryFilters,
    dismissMatchBanner,
    openOrCreateChatWithProfile,
  } = useApp();

  const { discoverCardHeight, isTablet, formMaxWidth } = useResponsive();
  const [filtersVisible, setFiltersVisible] = useState(false);

  const activeProfile = discoverProfiles[0];

  const openExpanded = () => {
    if (!activeProfile) return;
    router.push({
      pathname: '/profile/[id]',
      params: { id: activeProfile.id },
    });
  };

  const handleAction = async (fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (err) {
      Alert.alert(
        'Action Failed',
        err instanceof Error ? err.message : 'Unable to reach backend.',
      );
    }
  };

  return (
    <ScreenContainer edges={['top']}>
      <View style={styles.topBar}>
        <BrandLogo size="sm" wordmarkSize={19} />

        <Pressable
          onPress={() => setFiltersVisible(true)}
          style={styles.locationPill}
        >
          <Ionicons name="location" size={13} color={Colors.primary} />
          <Text style={styles.locationText} numberOfLines={1}>
            {currentUser.city} · {discoveryFilters.maxDistanceKm} km
          </Text>
        </Pressable>

        <IconCircleButton
          icon={<Ionicons name="options-outline" size={20} color={Colors.textPrimary} />}
          onPress={() => setFiltersVisible(true)}
          accessibilityLabel="Discovery filters"
          size={40}
        />
      </View>

      {!backendReachable && (
        <Pressable
          onPress={() => router.push('/settings')}
          style={styles.offlineBanner}
        >
          <Ionicons name="cloud-offline-outline" size={16} color={Colors.error} />
          <Text style={styles.offlineText}>
            Backend unreachable. Tap to configure server URL or retry.
          </Text>
        </Pressable>
      )}

      <View
        style={[
          styles.deckArea,
          isTablet && { maxWidth: formMaxWidth, alignSelf: 'center', width: '100%' },
        ]}
      >
        {isSyncing && discoverProfiles.length === 0 ? (
          <View style={styles.emptyCard}>
            <ActivityIndicator color={Colors.primary} size="large" />
            <Text style={styles.emptyBody}>Loading nearby people...</Text>
          </View>
        ) : activeProfile ? (
          <>
            <Pressable
              onPress={openExpanded}
              style={[styles.card, { height: discoverCardHeight }]}
            >
              <Image
                source={{ uri: activeProfile.photos[0] }}
                style={styles.cardImage}
                resizeMode="cover"
              />

              <View style={styles.cardTopBadges}>
                <View style={styles.intentPill}>
                  <Text style={styles.intentPillText}>
                    {activeProfile.openTo.join(' & ')}
                  </Text>
                </View>

                {activeProfile.isVerified && <VerifiedBadge />}
              </View>

              <LinearGradient
                colors={[Colors.cardOverlayStart, Colors.cardOverlayEnd]}
                style={styles.cardGradient}
              >
                <View style={styles.cardNameRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardName}>
                      {activeProfile.firstName}, {activeProfile.age}
                    </Text>
                    <View style={styles.distanceRow}>
                      <Ionicons
                        name="navigate-outline"
                        size={13}
                        color={Colors.surface}
                      />
                      <Text style={styles.distanceText}>
                        {activeProfile.neighborhood || activeProfile.city}
                        {activeProfile.distanceKm !== undefined
                          ? ` · ${activeProfile.distanceKm} km away`
                          : ''}
                      </Text>
                    </View>
                  </View>

                  <IconCircleButton
                    icon={<Ionicons name="chevron-up" size={20} color={Colors.surface} />}
                    onPress={openExpanded}
                    accessibilityLabel="Expand profile"
                    size={40}
                    backgroundColor="rgba(255,255,255,0.22)"
                    bordered={false}
                  />
                </View>

                <Text style={styles.cardBio} numberOfLines={2}>
                  {activeProfile.bio}
                </Text>

                <View style={styles.cardChips}>
                  {activeProfile.interests.slice(0, 3).map((tag) => (
                    <View key={tag} style={styles.darkChip}>
                      <Text style={styles.darkChipText}>{tag}</Text>
                    </View>
                  ))}
                </View>
              </LinearGradient>
            </Pressable>

            <View style={styles.actionsRow}>
              <IconCircleButton
                icon={<Ionicons name="refresh" size={22} color={Colors.textSecondary} />}
                onPress={() => handleAction(rewindLastPass)}
                disabled={!canRewind}
                accessibilityLabel="Rewind last pass"
                size={48}
                elevated
              />
              <IconCircleButton
                icon={<Ionicons name="close" size={28} color={Colors.textPrimary} />}
                onPress={() => handleAction(() => passProfile(activeProfile.id))}
                accessibilityLabel="Pass"
                size={58}
                elevated
              />
              <IconCircleButton
                icon={<Ionicons name="heart" size={30} color={Colors.textOnPrimary} />}
                onPress={() => handleAction(() => likeProfile(activeProfile.id))}
                accessibilityLabel="Like"
                size={66}
                backgroundColor={Colors.accent}
                bordered={false}
                elevated
              />
              <IconCircleButton
                icon={
                  <Ionicons
                    name="information-circle-outline"
                    size={22}
                    color={Colors.textPrimary}
                  />
                }
                onPress={openExpanded}
                accessibilityLabel="Profile info"
                size={48}
                elevated
              />
            </View>
          </>
        ) : (
          <View style={styles.emptyCard}>
            <Ionicons name="compass-outline" size={44} color={Colors.primary} />
            <Text style={styles.emptyTitle}>No more people nearby</Text>
            <Text style={styles.emptyBody}>
              Expand your distance radius, refresh, or check out real-life plans in Explore.
            </Text>
            <View style={styles.emptyActions}>
              <PrimaryButton
                title="Adjust Filters"
                onPress={() => setFiltersVisible(true)}
                compact
              />
              <SecondaryButton
                title="Refresh"
                onPress={refreshAll}
                compact
              />
            </View>
          </View>
        )}
      </View>

      {/* Discovery Filters Modal */}
      <Modal
        visible={filtersVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setFiltersVisible(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setFiltersVisible(false)}
        >
          <Pressable style={styles.modalSheet} onPress={() => {}}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Discovery Filters</Text>
              <Pressable onPress={() => setFiltersVisible(false)}>
                <Ionicons name="close" size={22} color={Colors.textPrimary} />
              </Pressable>
            </View>

            <Text style={styles.filterLabel}>
              Max distance: {discoveryFilters.maxDistanceKm} km
            </Text>
            <View style={styles.chipsRow}>
              {[5, 10, 15, 30, 50].map((km) => (
                <SelectableChip
                  key={km}
                  label={`${km} km`}
                  selected={discoveryFilters.maxDistanceKm === km}
                  onPress={() => updateDiscoveryFilters({ maxDistanceKm: km })}
                />
              ))}
            </View>

            <Text style={[styles.filterLabel, { marginTop: Spacing.md }]}>
              Looking for
            </Text>
            <View style={styles.chipsRow}>
              {(['All', 'Dating', 'New friends', 'Activity buddies'] as (
                | IntentOption
                | 'All'
              )[]).map((intent) => (
                <SelectableChip
                  key={intent}
                  label={intent}
                  selected={discoveryFilters.intent === intent}
                  onPress={() => updateDiscoveryFilters({ intent })}
                />
              ))}
            </View>

            <View style={styles.switchRow}>
              <Text style={styles.filterLabel}>Verified profiles only</Text>
              <Switch
                value={discoveryFilters.verifiedOnly}
                onValueChange={(v) => updateDiscoveryFilters({ verifiedOnly: v })}
                trackColor={{ true: Colors.primary, false: Colors.border }}
              />
            </View>

            <PrimaryButton
              title="Apply Filters"
              onPress={() => setFiltersVisible(false)}
              style={{ marginTop: Spacing.md }}
            />
          </Pressable>
        </Pressable>
      </Modal>

      {/* Mutual Match Modal */}
      <Modal
        visible={Boolean(lastMatchBanner)}
        transparent
        animationType="fade"
        onRequestClose={dismissMatchBanner}
      >
        <View style={styles.modalBackdropCenter}>
          <View style={styles.matchCard}>
            <VerifiedBadge label="It's a Match!" />
            <Text style={styles.matchTitle}>
              You & {lastMatchBanner?.firstName} liked each other
            </Text>
            <Text style={styles.matchBody}>
              Mutual match chats are always unlimited. Say hello or suggest a plan nearby.
            </Text>
            <PrimaryButton
              title={`Message ${lastMatchBanner?.firstName ?? ''}`}
              onPress={async () => {
                if (!lastMatchBanner) return;
                const convId = await openOrCreateChatWithProfile(
                  lastMatchBanner,
                  true,
                );
                dismissMatchBanner();
                if (convId) {
                  router.push({ pathname: '/chat/[id]', params: { id: convId } });
                }
              }}
              style={{ width: '100%' }}
            />
            <SecondaryButton
              title="Keep Discovering"
              onPress={dismissMatchBanner}
              style={{ width: '100%' }}
            />
          </View>
        </View>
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
    gap: Spacing.xs,
  },
  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radii.pill,
    maxWidth: 180,
  },
  locationText: {
    ...Typography.captionBold,
    color: Colors.textPrimary,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    backgroundColor: Colors.errorSurface,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: Radii.md,
    marginBottom: Spacing.xs,
  },
  offlineText: {
    ...Typography.captionBold,
    color: Colors.error,
    flex: 1,
  },
  deckArea: {
    flex: 1,
    justifyContent: 'center',
    paddingBottom: Spacing.sm,
  },
  card: {
    width: '100%',
    borderRadius: Radii.xl,
    overflow: 'hidden',
    backgroundColor: Colors.surfaceTinted,
    position: 'relative',
    ...Shadows.elevated,
  },
  cardImage: {
    width: '100%',
    height: '100%',
  },
  cardTopBadges: {
    position: 'absolute',
    top: Spacing.md,
    left: Spacing.md,
    right: Spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  intentPill: {
    backgroundColor: Colors.translucentWhite,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  intentPillText: {
    ...Typography.captionBold,
    color: Colors.textPrimary,
  },
  cardGradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: Spacing.xxl,
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.md,
  },
  cardNameRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  cardName: {
    ...Typography.h1,
    color: Colors.textOnPrimary,
  },
  distanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  distanceText: {
    ...Typography.caption,
    color: Colors.surface,
  },
  cardBio: {
    ...Typography.body,
    color: Colors.surface,
    marginBottom: Spacing.sm,
  },
  cardChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  darkChip: {
    backgroundColor: Colors.chipDarkBg,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  darkChipText: {
    ...Typography.captionBold,
    color: Colors.textOnPrimary,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    marginTop: Spacing.md,
  },
  emptyCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    ...Shadows.card,
  },
  emptyTitle: {
    ...Typography.h2,
    color: Colors.textPrimary,
  },
  emptyBody: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  emptyActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'flex-end',
  },
  modalBackdropCenter: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  modalSheet: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
    padding: Spacing.lg,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  modalTitle: {
    ...Typography.h2,
    color: Colors.textPrimary,
  },
  filterLabel: {
    ...Typography.label,
    color: Colors.textPrimary,
    marginBottom: Spacing.xs,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: Spacing.lg,
  },
  matchCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.md,
    ...Shadows.elevated,
  },
  matchTitle: {
    ...Typography.h2,
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  matchBody: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
});
