import React, { useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import { ScreenContainer } from '../../components/ScreenContainer';
import {
  PrimaryButton,
  SecondaryButton,
  SelectableChip,
  TintedButton,
} from '../../components/Buttons';
import { NotificationBellButton } from '../../components/NotificationBellButton';
import { useApp } from '../../store/AppContext';
import { Hangout, HangoutCategory, UserProfile } from '../../types/models';
import { Colors, Layout, Radii, Shadows, Spacing, Typography } from '../../theme/tokens';
import { useResponsive } from '../../utils/responsive';
import { INPUT_LIMITS, sanitizeLimitedText } from '../../utils/inputValidation';

const CATEGORIES: HangoutCategory[] = [
  'All plans',
  'Food & Coffee',
  'Walks & Outdoors',
  'Arts & Culture',
  'Games & Social',
];

export default function ExploreScreen() {
  const {
    isSyncing,
    currentUser,
    stories,
    archivedStories,
    hangouts,
    archivedHangouts,
    refreshAll,
    toggleHangoutInterest,
    requestJoinHangout,
    decideHangoutRequest,
    addStory,
    deleteStory,
    deleteHangout,
    uploadPhoto,
    markStoryViewed,
    reportUser,
    openOrCreateChatWithProfile,
  } = useApp();
  const { hangoutColumns } = useResponsive();

  const [selectedCategory, setSelectedCategory] =
    useState<HangoutCategory>('All plans');
  const [activeStoryIndex, setActiveStoryIndex] = useState<number | null>(null);
  const [selectedHangoutId, setSelectedHangoutId] = useState<string | null>(null);
  const [archivesVisible, setArchivesVisible] = useState(false);

  const activeStory =
    activeStoryIndex !== null ? stories[activeStoryIndex] ?? null : null;

  const [storyComposerVisible, setStoryComposerVisible] = useState(false);
  const [storyDraftImage, setStoryDraftImage] = useState<string>(
    'https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=800&q=80',
  );
  const [storyCaption, setStoryCaption] = useState('');
  const [postingStory, setPostingStory] = useState(false);

  const filteredHangouts =
    selectedCategory === 'All plans'
      ? hangouts
      : hangouts.filter((h) => h.category === selectedCategory);

  const selectedHangout =
    hangouts.find((h) => h.id === selectedHangoutId) ?? null;

  const handlePickStoryImage = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setStoryComposerVisible(true);
      return;
    }

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.72,
      base64: true,
    });
    if (!res.canceled && res.assets[0]?.uri) {
      const asset = res.assets[0];
      if (!asset.base64) {
        Alert.alert('Upload Failed', 'Unable to read selected image. Please choose a JPG or PNG.');
        return;
      }
      try {
        const hosted = await uploadPhoto(asset.base64, asset.mimeType ?? 'image/jpeg');
        setStoryDraftImage(hosted);
      } catch (err) {
        Alert.alert(
          'Upload Failed',
          err instanceof Error ? err.message : 'Unable to upload story image.',
        );
        return;
      }
    }
    setStoryComposerVisible(true);
  };

  const handlePublishStory = async () => {
    setPostingStory(true);
    try {
      await addStory(
        storyDraftImage,
        storyCaption.trim() || `Out & about in ${currentUser.city}`,
      );
      setStoryCaption('');
      setStoryComposerVisible(false);
    } catch (err) {
      Alert.alert(
        'Story Error',
        err instanceof Error ? err.message : 'Unable to post story.',
      );
    } finally {
      setPostingStory(false);
    }
  };

  const handleDeleteStoryQuick = (storyId: string) => {
    Alert.alert('Delete Story', 'Remove this story immediately?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setActiveStoryIndex(null);
          try {
            await deleteStory(storyId);
          } catch (err) {
            Alert.alert('Delete Failed', err instanceof Error ? err.message : 'Unable to delete story.');
          }
        },
      },
    ]);
  };

  const handleDeleteHangoutQuick = (hangoutId: string, title: string) => {
    Alert.alert('Delete Hangout', `Delete "${title}" immediately?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          if (selectedHangoutId === hangoutId) setSelectedHangoutId(null);
          try {
            await deleteHangout(hangoutId);
          } catch (err) {
            Alert.alert('Delete Failed', err instanceof Error ? err.message : 'Unable to delete hangout.');
          }
        },
      },
    ]);
  };

  const handleJoin = async (hangoutId: string) => {
    const res = await requestJoinHangout(hangoutId);
    if (!res.ok) {
      Alert.alert('Hangout', res.error ?? 'Could not send join request.');
    }
  };

  const handleMessageUser = async (userId: string, firstName = 'User') => {
    try {
      setSelectedHangoutId(null);
      const convId = await openOrCreateChatWithProfile({
        id: userId,
        firstName,
      } as UserProfile);
      if (convId) {
        router.push({ pathname: '/chat/[id]', params: { id: convId } });
      }
    } catch (err) {
      Alert.alert(
        'Chat',
        err instanceof Error ? err.message : 'Unable to open conversation.',
      );
    }
  };

  const renderHangout = ({ item }: { item: Hangout }) => {
    const isHost = item.hostId === currentUser.id;
    const isApproved = item.joinStatus === 'approved';
    const joinLabel = isHost
      ? `Manage (${item.joinRequests?.length ?? 0})`
      : isApproved
        ? 'Message Host'
        : item.hasRequestedJoin
          ? 'Requested ✓'
          : 'Ask to Join';

    return (
      <Pressable
        onPress={() => setSelectedHangoutId(item.id)}
        style={styles.hangoutCard}
      >
        {item.coverImageUrl ? (
          <Image
            source={{ uri: item.coverImageUrl }}
            style={styles.coverImage}
            resizeMode="cover"
          />
        ) : null}

        <View style={styles.cardContent}>
          <View style={styles.hostRow}>
            <Image source={{ uri: item.hostAvatarUrl }} style={styles.hostAvatar} />
            <View style={{ flex: 1 }}>
              <Text style={styles.hostName} numberOfLines={1}>
                {item.hostName} · {item.distanceKm} km away
              </Text>
              <Text style={styles.hostMeta} numberOfLines={1}>
                {item.dateLabel}, {item.timeLabel} · {item.location}
              </Text>
            </View>
            <View style={styles.interestedPill}>
              <Text style={styles.interestedText}>
                {item.interestedCount} interested
              </Text>
            </View>
          </View>

          <Text style={styles.hangoutTitle}>{item.title}</Text>
          <Text style={styles.hangoutDesc}>{item.description}</Text>

          <View style={styles.actionsRow}>
            <PrimaryButton
              title={item.isInterested ? 'Interested ✓' : "I'm Interested"}
              onPress={() => toggleHangoutInterest(item.id)}
              compact
              style={{ flex: 1 }}
            />
            <TintedButton
              title={joinLabel}
              onPress={() =>
                isHost
                  ? setSelectedHangoutId(item.id)
                  : isApproved
                    ? void handleMessageUser(item.hostId, item.hostName)
                    : void handleJoin(item.id)
              }
              disabled={!isHost && !isApproved && item.hasRequestedJoin}
              compact
              style={{ flex: 1 }}
            />
            {isHost ? (
              <Pressable
                onPress={() => handleDeleteHangoutQuick(item.id, item.title)}
                accessibilityLabel="Delete hangout"
                style={styles.quickDeleteIconBtn}
              >
                <Ionicons name="trash-outline" size={18} color={Colors.error} />
              </Pressable>
            ) : null}
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <ScreenContainer edges={['top']}>
      <View style={styles.headerStack}>
        <View style={styles.headerTopRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Explore</Text>
            <View style={styles.locationRow}>
              <Ionicons name="location" size={13} color={Colors.primary} />
              <Text style={styles.subtitle} numberOfLines={1}>
                {currentUser.city || 'Nearby'} · {hangouts.length} plans today
              </Text>
            </View>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pressable
              onPress={() => setArchivesVisible(true)}
              style={styles.archivePillBtn}
            >
              <Ionicons name="archive-outline" size={14} color={Colors.primary} />
              <Text style={styles.archivePillText}>
                3d ({archivedStories.length + archivedHangouts.length})
              </Text>
            </Pressable>
            <NotificationBellButton />
          </View>
        </View>

        <View style={styles.headerActionsRow}>
          <PrimaryButton
            title="+ Create Hangout"
            onPress={() => router.push('/create-hangout')}
            compact
            style={{ flex: 1 }}
          />
          <TintedButton
            title="Blind Date"
            onPress={() => router.push('/blind-date')}
            leftIcon={<Ionicons name="eye-off-outline" size={15} color={Colors.primary} />}
            compact
          />
        </View>
      </View>

      <FlatList
        key={`hangouts_${hangoutColumns}`}
        data={filteredHangouts}
        keyExtractor={(item) => item.id}
        numColumns={hangoutColumns}
        refreshing={isSyncing}
        onRefresh={refreshAll}
        columnWrapperStyle={hangoutColumns > 1 ? { gap: Spacing.md } : undefined}
        contentContainerStyle={styles.feedContent}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View>
            {/* Nearby Stories Strip */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.storiesStrip}
            >
              <Pressable onPress={handlePickStoryImage} style={styles.storyItem}>
                <View style={styles.addStoryCircle}>
                  <Ionicons name="add" size={24} color={Colors.primary} />
                </View>
                <Text style={styles.storyName}>Add Story</Text>
              </Pressable>

              {stories.map((story, idx) => (
                <Pressable
                  key={story.id}
                  onPress={() => {
                    markStoryViewed(story.id);
                    setActiveStoryIndex(idx);
                  }}
                  style={styles.storyItem}
                >
                  <View
                    style={[
                      styles.storyRing,
                      story.viewed && styles.storyRingViewed,
                    ]}
                  >
                    <Image
                      source={{ uri: story.avatarUrl }}
                      style={styles.storyAvatar}
                    />
                  </View>
                  <Text style={styles.storyName} numberOfLines={1}>
                    {story.userId === currentUser.id ? 'You' : story.userName}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            {/* Category Filter Pills */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.categoriesStrip}
            >
              {CATEGORIES.map((cat) => (
                <SelectableChip
                  key={cat}
                  label={cat}
                  selected={selectedCategory === cat}
                  onPress={() => setSelectedCategory(cat)}
                />
              ))}
            </ScrollView>
          </View>
        }
        renderItem={renderHangout}
      />

      {/* Story Viewer Modal */}
      <Modal
        visible={Boolean(activeStory)}
        transparent
        animationType="fade"
        onRequestClose={() => setActiveStoryIndex(null)}
      >
        <View style={styles.storyModalBackdrop}>
          <View style={styles.storyModalCard}>
            <View style={styles.storyModalHeader}>
              <View style={styles.storyModalUser}>
                <Image
                  source={{ uri: activeStory?.avatarUrl }}
                  style={styles.storyModalAvatar}
                />
                <View>
                  <Text style={styles.storyModalName}>
                    {activeStory?.userId === currentUser.id
                      ? 'You'
                      : activeStory?.userName}
                  </Text>
                  <Text style={styles.storyModalTime}>
                    {activeStory?.timeAgoLabel}
                  </Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                {activeStory && activeStory.userId === currentUser.id ? (
                  <Pressable
                    onPress={() => handleDeleteStoryQuick(activeStory.id)}
                    accessibilityLabel="Delete story"
                  >
                    <Ionicons name="trash-outline" size={20} color="#FF7A7A" />
                  </Pressable>
                ) : null}
                {activeStory && activeStory.userId !== currentUser.id ? (
                  <Pressable
                    onPress={() => {
                      const target = activeStory;
                      Alert.alert(
                        'Report Story',
                        'Report this story for inappropriate content?',
                        [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Report',
                            style: 'destructive',
                            onPress: async () => {
                              await reportUser(target.userId, 'Inappropriate story');
                              setActiveStoryIndex(null);
                            },
                          },
                        ],
                      );
                    }}
                  >
                    <Ionicons name="flag-outline" size={20} color={Colors.surface} />
                  </Pressable>
                ) : null}
                <Pressable onPress={() => setActiveStoryIndex(null)}>
                  <Ionicons name="close" size={24} color={Colors.textOnPrimary} />
                </Pressable>
              </View>
            </View>

            <View style={{ position: 'relative' }}>
              <Image
                source={{ uri: activeStory?.storyImageUrl }}
                style={styles.storyModalImage}
                resizeMode="cover"
              />
              <View style={styles.storyNavOverlay}>
                <Pressable
                  style={{ flex: 1 }}
                  onPress={() =>
                    setActiveStoryIndex((i) =>
                      i !== null && i > 0 ? i - 1 : i,
                    )
                  }
                />
                <Pressable
                  style={{ flex: 1 }}
                  onPress={() =>
                    setActiveStoryIndex((i) => {
                      if (i === null) return null;
                      if (i + 1 < stories.length) {
                        markStoryViewed(stories[i + 1].id);
                        return i + 1;
                      }
                      return null;
                    })
                  }
                />
              </View>
            </View>
            <Text style={styles.storyModalCaption}>{activeStory?.caption}</Text>
          </View>
        </View>
      </Modal>

      {/* Add Story Composer Modal */}
      <Modal
        visible={storyComposerVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setStoryComposerVisible(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setStoryComposerVisible(false)}
        >
          <Pressable style={styles.modalSheet} onPress={() => {}}>
            <Text style={styles.modalTitle}>Post Nearby Story</Text>
            <Image
              source={{ uri: storyDraftImage }}
              style={styles.storyPreviewImg}
              resizeMode="cover"
            />
            <TextInput
              value={storyCaption}
              onChangeText={(t) =>
                setStoryCaption(sanitizeLimitedText(t, INPUT_LIMITS.storyCaption))
              }
              placeholder="What's happening nearby? (e.g. Chai at Sector 17)"
              placeholderTextColor={Colors.textMuted}
              maxLength={INPUT_LIMITS.storyCaption}
              style={styles.captionInput}
            />
            <View style={styles.actionsRow}>
              <SecondaryButton
                title="Cancel"
                onPress={() => setStoryComposerVisible(false)}
                compact
                style={{ flex: 1 }}
              />
              <PrimaryButton
                title="Share Story"
                onPress={handlePublishStory}
                loading={postingStory}
                compact
                style={{ flex: 1 }}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Hangout Details & Host Request Manager Modal */}
      <Modal
        visible={Boolean(selectedHangout)}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedHangoutId(null)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setSelectedHangoutId(null)}
        >
          <Pressable style={styles.modalSheet} onPress={() => {}}>
            {selectedHangout && (
              <>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>{selectedHangout.title}</Text>
                  <Pressable onPress={() => setSelectedHangoutId(null)}>
                    <Ionicons name="close" size={22} color={Colors.textPrimary} />
                  </Pressable>
                </View>

                <Text style={styles.hostMeta}>
                  Hosted by {selectedHangout.hostName} · {selectedHangout.dateLabel},{' '}
                  {selectedHangout.timeLabel} · {selectedHangout.location}
                </Text>
                <Text style={[styles.hangoutDesc, { marginTop: Spacing.xs }]}>
                  {selectedHangout.description}
                </Text>
                <Text style={styles.capacityText}>
                  {selectedHangout.interestedCount} interested · Max{' '}
                  {selectedHangout.maxPeople} people
                </Text>

                {selectedHangout.hostId === currentUser.id ? (
                  <View style={styles.requestsBox}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={styles.requestsHeading}>Join Requests</Text>
                      <Pressable
                        onPress={() =>
                          handleDeleteHangoutQuick(selectedHangout.id, selectedHangout.title)
                        }
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
                      >
                        <Ionicons name="trash-outline" size={15} color={Colors.error} />
                        <Text style={{ fontSize: 12, fontWeight: '700', color: Colors.error }}>
                          Delete Hangout
                        </Text>
                      </Pressable>
                    </View>
                    {(selectedHangout.joinRequests || []).length === 0 ? (
                      <Text style={styles.hostMeta}>
                        No join requests yet.
                      </Text>
                    ) : (
                      (selectedHangout.joinRequests || []).map((req) => (
                        <View key={req.userId} style={styles.requestRow}>
                          <Pressable
                            onPress={() => {
                              setSelectedHangoutId(null);
                              router.push({
                                pathname: '/profile/[id]',
                                params: { id: req.userId },
                              });
                            }}
                            style={styles.requestUserTouch}
                          >
                            {req.user?.photos?.[0] ? (
                              <Image
                                source={{ uri: req.user.photos[0] }}
                                style={styles.requestAvatar}
                              />
                            ) : (
                              <View style={[styles.requestAvatar, styles.requestAvatarEmpty]}>
                                <Ionicons name="person" size={16} color={Colors.textSecondary} />
                              </View>
                            )}
                            <View style={{ flex: 1 }}>
                              <Text style={styles.requestName} numberOfLines={1}>
                                {req.user?.firstName || 'User'}
                                {req.user?.age ? `, ${req.user.age}` : ''}
                              </Text>
                              <Text style={styles.hostMeta} numberOfLines={1}>
                                {req.status === 'approved'
                                  ? 'Approved · Tap to view profile'
                                  : req.status === 'declined'
                                    ? 'Declined · Tap to view profile'
                                    : 'Pending · Tap to view profile'}
                              </Text>
                            </View>
                          </Pressable>

                          {req.status === 'pending' ? (
                            <View style={styles.requestBtns}>
                              <SecondaryButton
                                title="Decline"
                                compact
                                onPress={() =>
                                  decideHangoutRequest(
                                    selectedHangout.id,
                                    req.userId,
                                    'declined',
                                  )
                                }
                              />
                              <PrimaryButton
                                title="Approve"
                                compact
                                onPress={() =>
                                  decideHangoutRequest(
                                    selectedHangout.id,
                                    req.userId,
                                    'approved',
                                  )
                                }
                              />
                            </View>
                          ) : req.status === 'approved' ? (
                            <TintedButton
                              title="Message"
                              compact
                              onPress={() =>
                                void handleMessageUser(
                                  req.userId,
                                  req.user?.firstName || 'User',
                                )
                              }
                            />
                          ) : null}
                        </View>
                      ))
                    )}
                  </View>
                ) : (
                  <View style={styles.actionsRow}>
                    <PrimaryButton
                      title={
                        selectedHangout.isInterested
                          ? 'Interested ✓'
                          : "I'm Interested"
                      }
                      onPress={() => toggleHangoutInterest(selectedHangout.id)}
                      compact
                      style={{ flex: 1 }}
                    />
                    <TintedButton
                      title={
                        selectedHangout.joinStatus === 'approved'
                          ? 'Message Host'
                          : selectedHangout.hasRequestedJoin
                            ? 'Requested ✓'
                            : 'Ask to Join'
                      }
                      onPress={() =>
                        selectedHangout.joinStatus === 'approved'
                          ? void handleMessageUser(
                              selectedHangout.hostId,
                              selectedHangout.hostName,
                            )
                          : void handleJoin(selectedHangout.id)
                      }
                      disabled={
                        selectedHangout.joinStatus !== 'approved' &&
                        selectedHangout.hasRequestedJoin
                      }
                      compact
                      style={{ flex: 1 }}
                    />
                  </View>
                )}
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
      {/* 3-Day Archives Modal (Stories & Hangouts) */}
      <Modal
        visible={archivesVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setArchivesVisible(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setArchivesVisible(false)}
        >
          <Pressable style={styles.modalSheet} onPress={() => {}}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Your 3-Day Archives</Text>
              <Pressable onPress={() => setArchivesVisible(false)}>
                <Ionicons name="close" size={22} color={Colors.textPrimary} />
              </Pressable>
            </View>
            <Text style={styles.hostMeta}>
              Timed-out stories and hangouts stay archived here for 3 days before permanent deletion.
            </Text>
            <ScrollView style={{ maxHeight: 360, marginTop: Spacing.sm }}>
              <Text style={[styles.requestsHeading, { marginBottom: Spacing.xs }]}>
                Expired Stories ({archivedStories.length})
              </Text>
              {archivedStories.length === 0 ? (
                <Text style={styles.hostMeta}>No archived stories right now.</Text>
              ) : (
                archivedStories.map((st) => (
                  <View key={st.id} style={styles.archiveRow}>
                    <Image source={{ uri: st.storyImageUrl }} style={styles.archiveThumb} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.requestName} numberOfLines={1}>
                        {st.caption || 'Story'}
                      </Text>
                      <Text style={styles.hostMeta}>{st.timeAgoLabel} · 3-day archive</Text>
                    </View>
                    <Pressable onPress={() => void deleteStory(st.id)}>
                      <Ionicons name="trash-outline" size={18} color={Colors.error} />
                    </Pressable>
                  </View>
                ))
              )}

              <Text style={[styles.requestsHeading, { marginTop: Spacing.md, marginBottom: Spacing.xs }]}>
                Ended Hangouts ({archivedHangouts.length})
              </Text>
              {archivedHangouts.length === 0 ? (
                <Text style={styles.hostMeta}>No archived hangouts right now.</Text>
              ) : (
                archivedHangouts.map((hg) => (
                  <View key={hg.id} style={styles.archiveRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.requestName} numberOfLines={1}>
                        {hg.title}
                      </Text>
                      <Text style={styles.hostMeta}>
                        {hg.location} · 3-day archive
                      </Text>
                    </View>
                    <Pressable onPress={() => void deleteHangout(hg.id)}>
                      <Ionicons name="trash-outline" size={18} color={Colors.error} />
                    </Pressable>
                  </View>
                ))
              )}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerStack: {
    paddingVertical: Spacing.sm,
    gap: Spacing.xs,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  archivePillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.surfaceTinted,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  archivePillText: {
    ...Typography.captionBold,
    color: Colors.primary,
  },
  quickDeleteIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.errorSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  archiveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderSubtle,
  },
  archiveThumb: {
    width: 44,
    height: 44,
    borderRadius: Radii.md,
    backgroundColor: Colors.surfaceTinted,
  },
  headerTop: {
    flexDirection: 'column',
  },
  headerActionsRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
    alignItems: 'center',
  },
  storyNavOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
  },
  title: {
    ...Typography.h1,
    color: Colors.textPrimary,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  subtitle: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  storiesStrip: {
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  storyItem: {
    alignItems: 'center',
    width: 64,
  },
  addStoryCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Colors.primary,
    backgroundColor: Colors.surfaceTinted,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  storyRing: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 2,
    borderColor: Colors.accent,
    padding: 2,
    marginBottom: 4,
  },
  storyRingViewed: {
    borderColor: Colors.border,
  },
  storyAvatar: {
    width: '100%',
    height: '100%',
    borderRadius: 28,
  },
  storyName: {
    ...Typography.caption,
    color: Colors.textPrimary,
  },
  categoriesStrip: {
    gap: Spacing.xs,
    paddingVertical: Spacing.sm,
    marginBottom: Spacing.xs,
  },
  feedContent: {
    gap: Spacing.md,
    paddingBottom: Spacing.xl,
  },
  hangoutCard: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    ...Shadows.card,
  },
  coverImage: {
    width: '100%',
    height: 170,
  },
  cardContent: {
    padding: Spacing.md,
  },
  hostRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginBottom: Spacing.sm,
  },
  hostAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  hostName: {
    ...Typography.captionBold,
    color: Colors.textPrimary,
  },
  hostMeta: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  interestedPill: {
    backgroundColor: Colors.successSurface,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  interestedText: {
    ...Typography.captionBold,
    color: Colors.success,
    fontSize: 11,
  },
  hangoutTitle: {
    ...Typography.h3,
    color: Colors.textPrimary,
    marginBottom: Spacing.xxs,
  },
  hangoutDesc: {
    ...Typography.body,
    color: Colors.textSecondary,
    marginBottom: Spacing.md,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  storyModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 10, 10, 0.92)',
    justifyContent: 'center',
    padding: Spacing.md,
  },
  storyModalCard: {
    backgroundColor: Colors.surfaceDark,
    borderRadius: Radii.xl,
    overflow: 'hidden',
  },
  storyModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
  },
  storyModalUser: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  storyModalAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  storyModalName: {
    ...Typography.bodyMedium,
    color: Colors.textOnPrimary,
  },
  storyModalTime: {
    ...Typography.caption,
    color: Colors.border,
  },
  storyModalImage: {
    width: '100%',
    height: 380,
  },
  storyModalCaption: {
    ...Typography.body,
    color: Colors.textOnPrimary,
    padding: Spacing.md,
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
  },
  modalTitle: {
    ...Typography.h2,
    color: Colors.textPrimary,
    flex: 1,
  },
  storyPreviewImg: {
    width: '100%',
    height: 200,
    borderRadius: Radii.lg,
    backgroundColor: Colors.surfaceTinted,
  },
  captionInput: {
    minHeight: Layout.minTouchTarget,
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    ...Typography.body,
    color: Colors.textPrimary,
  },
  capacityText: {
    ...Typography.captionBold,
    color: Colors.primary,
    marginBottom: Spacing.sm,
  },
  requestsBox: {
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
    paddingTop: Spacing.sm,
    gap: Spacing.xs,
  },
  requestsHeading: {
    ...Typography.label,
    color: Colors.textPrimary,
  },
  requestRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.xs,
    gap: Spacing.sm,
  },
  requestUserTouch: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  requestAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  requestAvatarEmpty: {
    backgroundColor: Colors.surfaceTinted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  requestName: {
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
  },
  requestBtns: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
});
