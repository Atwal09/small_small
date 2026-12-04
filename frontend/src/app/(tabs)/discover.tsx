import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScreenContainer } from '../../components/ScreenContainer';
import { BrandLogo } from '../../components/BrandLogo';
import {
  IconCircleButton,
  PrimaryButton,
  SecondaryButton,
  SelectableChip,
} from '../../components/Buttons';
import {
  DiscoverSwipeDeck,
  DiscoverSwipeDeckHandle,
} from '../../components/DiscoverSwipeDeck';
import { DiscoverTutorialOverlay } from '../../components/DiscoverTutorialOverlay';
import { DistanceSlider } from '../../components/DistanceSlider';
import {
  LocationPickerModal,
  SelectedLocation,
} from '../../components/LocationPickerModal';
import { VerifiedBadge } from '../../components/VerifiedBadge';
import { NotificationBellButton } from '../../components/NotificationBellButton';
import { NON_BINARY_SUB_IDENTITIES } from '../../services/mockData';
import { ApiError } from '../../services/api';
import { secureStorage } from '../../services/secureStorage';
import { useApp } from '../../store/AppContext';
import { DiscoveryFilters, GenderPreference, IntentOption, UserProfile } from '../../types/models';
import { Colors, Radii, Shadows, Spacing, Typography } from '../../theme/tokens';
import { useResponsive } from '../../utils/responsive';

export default function DiscoverScreen() {
  const {
    isSyncing,
    backendReachable,
    session,
    currentUser,
    discoverProfiles,
    canRewind,
    freeRewindsRemaining,
    safetySettings,
    discoveryFilters,
    lastMatchBanner,
    refreshAll,
    updateCurrentUser,
    likeProfile,
    passProfile,
    rewindLastPass,
    updateDiscoveryFilters,
    updateSafetySettings,
    dismissMatchBanner,
    openOrCreateChatWithProfile,
  } = useApp();

  const { discoverCardHeight, isTablet, formMaxWidth } = useResponsive();
  const [filtersVisible, setFiltersVisible] = useState(false);
  const [draftFilters, setDraftFilters] = useState<DiscoveryFilters>(discoveryFilters);
  const [savingFilters, setSavingFilters] = useState(false);
  const [locationVisible, setLocationVisible] = useState(false);
  const [tutorialVisible, setTutorialVisible] = useState(false);
  const deckRef = useRef<DiscoverSwipeDeckHandle>(null);

  const openFiltersModal = () => {
    setDraftFilters(discoveryFilters);
    setFiltersVisible(true);
  };

  const toggleDraftSubIdentity = (identity: string) => {
    setDraftFilters((prev) => {
      const current = prev.showMeIdentities || [];
      const next = current.includes(identity)
        ? current.filter((i) => i !== identity)
        : [...current, identity];
      return { ...prev, showMeIdentities: next };
    });
  };

  const handleApplyAndSaveFilters = async () => {
    setSavingFilters(true);
    try {
      const nextFilters: DiscoveryFilters = {
        ...draftFilters,
        showMeIdentities:
          draftFilters.genderPreference === 'Non-binary'
            ? draftFilters.showMeIdentities || []
            : [],
      };
      updateDiscoveryFilters(nextFilters);
      await updateSafetySettings({
        genderPreference: nextFilters.genderPreference || 'Everyone',
        showMeIdentities: nextFilters.showMeIdentities || [],
        intentPreference: nextFilters.intent,
      });
      setFiltersVisible(false);
      await refreshAll(nextFilters);
    } catch (err) {
      Alert.alert(
        'Filter Error',
        err instanceof Error ? err.message : 'Unable to save filters.',
      );
    } finally {
      setSavingFilters(false);
    }
  };

  const handleRewindPress = async () => {
    if (freeRewindsRemaining <= 0 && safetySettings.subscriptionTier !== 'plus') {
      router.push('/upgrade');
      return;
    }
    try {
      await rewindLastPass();
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === 'FREE_REWIND_LIMIT_REACHED' || err.status === 402)
      ) {
        router.push('/upgrade');
        return;
      }
      Alert.alert(
        'Rewind',
        err instanceof Error ? err.message : 'Unable to rewind skipped profile.',
      );
    }
  };

  const handleSelectLocation = async (loc: SelectedLocation) => {
    try {
      await updateCurrentUser({
        city: loc.city,
        ...(loc.neighborhood ? { neighborhood: loc.neighborhood } : {}),
        ...(typeof loc.latitude === 'number' && typeof loc.longitude === 'number'
          ? { latitude: loc.latitude, longitude: loc.longitude }
          : {}),
      });
      await refreshAll();
    } catch (err) {
      Alert.alert(
        'Location Update Failed',
        err instanceof Error ? err.message : 'Unable to update your location right now.',
      );
    }
  };

  const activeProfile = discoverProfiles[0];

  useEffect(() => {
    const uid = session?.userId;
    if (!uid) return;
    let mounted = true;
    secureStorage.getDiscoverTutorialSeen(uid).then((seen) => {
      if (mounted && !seen) {
        setTutorialVisible(true);
      }
    });
    return () => {
      mounted = false;
    };
  }, [session?.userId]);

  const handleDismissTutorial = () => {
    setTutorialVisible(false);
    if (session?.userId) {
      void secureStorage.setDiscoverTutorialSeen(session.userId, true);
    }
  };

  const openExpanded = (profile: UserProfile = activeProfile) => {
    if (!profile) return;
    router.push({
      pathname: '/profile/[id]',
      params: { id: profile.id },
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

        <View style={styles.topActions}>
          <IconCircleButton
            icon={<Ionicons name="help-circle-outline" size={20} color={Colors.textSecondary} />}
            onPress={() => setTutorialVisible(true)}
            accessibilityLabel="Gesture guide"
            size={36}
          />
          <NotificationBellButton />
        </View>
      </View>

      <View style={styles.metaBarWrap}>
        <Pressable
          onPress={() => setLocationVisible(true)}
          style={styles.locationPill}
        >
          <Ionicons name="location" size={13} color={Colors.primary} />
          <Text style={styles.locationText} numberOfLines={1} ellipsizeMode="tail">
            {currentUser.city || 'Set city'} · {discoveryFilters.maxDistanceKm} km
          </Text>
          <Ionicons name="chevron-down" size={12} color={Colors.textSecondary} />
        </Pressable>

        <Pressable onPress={openFiltersModal} style={styles.filterSummaryPill}>
          <Ionicons name="funnel-outline" size={12} color={Colors.primary} />
          <Text style={styles.filterSummaryText} numberOfLines={1}>
            {discoveryFilters.genderPreference || 'Everyone'} · {discoveryFilters.ageMin}–{discoveryFilters.ageMax}
          </Text>
        </Pressable>
      </View>

      {!backendReachable && (
        <Pressable
          onPress={() => void refreshAll()}
          style={styles.offlineBanner}
        >
          <Ionicons name="refresh-circle-outline" size={16} color={Colors.error} />
          <Text style={styles.offlineText}>
            Unable to refresh nearby people right now. Tap to retry.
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
            <DiscoverSwipeDeck
              ref={deckRef}
              profiles={discoverProfiles}
              cardHeight={discoverCardHeight}
              onLike={(id) => void handleAction(() => likeProfile(id))}
              onPass={(id) => void handleAction(() => passProfile(id))}
              onOpenProfile={openExpanded}
            />

            <View style={styles.actionsRow}>
              <IconCircleButton
                icon={<Ionicons name="refresh" size={22} color={Colors.textSecondary} />}
                onPress={() => void handleRewindPress()}
                disabled={!canRewind}
                accessibilityLabel="Rewind last pass"
                size={48}
                elevated
              />
              <IconCircleButton
                icon={<Ionicons name="close" size={28} color={Colors.textPrimary} />}
                onPress={() => deckRef.current?.triggerPass()}
                accessibilityLabel="Pass"
                size={58}
                elevated
              />
              <IconCircleButton
                icon={<Ionicons name="heart" size={30} color={Colors.textOnPrimary} />}
                onPress={() => deckRef.current?.triggerLike()}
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
                onPress={() => deckRef.current?.triggerExpand()}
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
                onPress={openFiltersModal}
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

            <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 460 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={styles.filterLabel}>Maximum distance</Text>
                <Text style={[styles.filterLabel, { color: Colors.primary }]}>
                  {draftFilters.maxDistanceKm} km
                </Text>
              </View>
              <DistanceSlider
                value={draftFilters.maxDistanceKm}
                min={1}
                max={200}
                onChange={(km) =>
                  setDraftFilters((prev) => ({ ...prev, maxDistanceKm: km }))
                }
              />

              <Text style={[styles.filterLabel, { marginTop: Spacing.md }]}>
                Show me
              </Text>
              <View style={styles.chipsRow}>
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
                      (draftFilters.genderPreference || 'Everyone') === opt.value
                    }
                    onPress={() =>
                      setDraftFilters((prev) => ({
                        ...prev,
                        genderPreference: opt.value,
                      }))
                    }
                  />
                ))}
              </View>

              {draftFilters.genderPreference === 'Non-binary' ? (
                <View style={styles.subGenderBox}>
                  <Text style={styles.subGenderHeading}>
                    Non-binary identities to show:
                  </Text>
                  <View style={styles.chipsRow}>
                    {NON_BINARY_SUB_IDENTITIES.map((ident) => (
                      <SelectableChip
                        key={ident}
                        label={ident}
                        selected={(draftFilters.showMeIdentities || []).includes(ident)}
                        onPress={() => toggleDraftSubIdentity(ident)}
                      />
                    ))}
                  </View>
                </View>
              ) : null}

              <Text style={[styles.filterLabel, { marginTop: Spacing.md }]}>
                Age range ({draftFilters.ageMin} – {draftFilters.ageMax})
              </Text>
              <View style={styles.chipsRow}>
                {[
                  { label: '18–25', min: 18, max: 25 },
                  { label: '21–32', min: 21, max: 32 },
                  { label: '25–40', min: 25, max: 40 },
                  { label: '18–65', min: 18, max: 65 },
                ].map((range) => (
                  <SelectableChip
                    key={range.label}
                    label={range.label}
                    selected={
                      draftFilters.ageMin === range.min &&
                      draftFilters.ageMax === range.max
                    }
                    onPress={() =>
                      setDraftFilters((prev) => ({
                        ...prev,
                        ageMin: range.min,
                        ageMax: range.max,
                      }))
                    }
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
                    selected={draftFilters.intent === intent}
                    onPress={() => setDraftFilters((prev) => ({ ...prev, intent }))}
                  />
                ))}
              </View>

              <View style={styles.switchRow}>
                <Text style={styles.filterLabel}>Verified profiles only</Text>
                <Switch
                  value={draftFilters.verifiedOnly}
                  onValueChange={(v) =>
                    setDraftFilters((prev) => ({ ...prev, verifiedOnly: v }))
                  }
                  thumbColor="#FFFFFF"
                  ios_backgroundColor={Colors.border}
                  trackColor={{ true: Colors.primary, false: '#D1D5DB' }}
                />
              </View>
            </ScrollView>

            <PrimaryButton
              title="Apply Filters"
              onPress={() => void handleApplyAndSaveFilters()}
              loading={savingFilters}
              style={{ marginTop: Spacing.md }}
            />
          </Pressable>
        </Pressable>
      </Modal>

      <LocationPickerModal
        visible={locationVisible}
        currentCity={currentUser.city}
        onClose={() => setLocationVisible(false)}
        onSelect={(loc) => void handleSelectLocation(loc)}
      />

      {/* Interactive Gesture Onboarding Tutorial */}
      <DiscoverTutorialOverlay
        visible={tutorialVisible}
        onFinish={handleDismissTutorial}
      />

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
                const target = lastMatchBanner;
                if (!target) return;
                dismissMatchBanner();
                const convId = await openOrCreateChatWithProfile(target, true);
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
    paddingTop: Spacing.xs,
    paddingBottom: 6,
    gap: Spacing.xs,
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaBarWrap: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    gap: Spacing.xs,
    marginBottom: Spacing.sm,
    zIndex: 4,
  },
  locationPill: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  filterSummaryPill: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.surfaceTinted,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  filterSummaryText: {
    ...Typography.captionBold,
    color: Colors.primary,
  },
  subGenderBox: {
    marginTop: Spacing.sm,
    backgroundColor: Colors.surfaceTinted,
    borderRadius: Radii.md,
    padding: Spacing.sm,
  },
  subGenderHeading: {
    ...Typography.captionBold,
    color: Colors.textSecondary,
    marginBottom: Spacing.xs,
  },
  locationText: {
    ...Typography.captionBold,
    color: Colors.textPrimary,
    flexShrink: 1,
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
    overflow: 'hidden',
    paddingBottom: Spacing.xs,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    marginTop: Spacing.sm,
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
