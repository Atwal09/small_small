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
  View,
} from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import { ScreenContainer } from '../../components/ScreenContainer';
import {
  PrimaryButton,
  SelectableChip,
  TintedButton,
} from '../../components/Buttons';
import { useApp } from '../../store/AppContext';
import { Hangout, HangoutCategory, NearbyStory } from '../../types/models';
import { Colors, Radii, Shadows, Spacing, Typography } from '../../theme/tokens';
import { useResponsive } from '../../utils/responsive';

const CATEGORIES: HangoutCategory[] = [
  'All plans',
  'Food & Coffee',
  'Walks & Outdoors',
  'Arts & Culture',
  'Games & Social',
];

export default function ExploreScreen() {
  const {
    currentUser,
    stories,
    hangouts,
    toggleHangoutInterest,
    requestJoinHangout,
    addStory,
    markStoryViewed,
  } = useApp();
  const { hangoutColumns } = useResponsive();

  const [selectedCategory, setSelectedCategory] =
    useState<HangoutCategory>('All plans');
  const [activeStory, setActiveStory] = useState<NearbyStory | null>(null);

  const filteredHangouts =
    selectedCategory === 'All plans'
      ? hangouts
      : hangouts.filter((h) => h.category === selectedCategory);

  const handleAddStory = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        'Add Nearby Story',
        'Share a quick moment nearby? (Using sample story photo because library permission is off.)',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Post Sample Story',
            onPress: () =>
              addStory(
                'https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=800&q=80',
                'Coffee break nearby ☕',
              ),
          },
        ],
      );
      return;
    }

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.8,
    });
    if (!res.canceled && res.assets[0]?.uri) {
      addStory(res.assets[0].uri, `Out & about in ${currentUser.city}`);
    }
  };

  const renderHangout = ({ item }: { item: Hangout }) => (
    <View style={styles.hangoutCard}>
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
            title={item.hasRequestedJoin ? 'Requested ✓' : 'Ask to Join'}
            onPress={() => requestJoinHangout(item.id)}
            disabled={item.hasRequestedJoin}
            compact
            style={{ flex: 1 }}
          />
        </View>
      </View>
    </View>
  );

  return (
    <ScreenContainer edges={['top']}>
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Explore</Text>
          <View style={styles.locationRow}>
            <Ionicons name="location" size={13} color={Colors.primary} />
            <Text style={styles.subtitle}>
              {currentUser.city} · {hangouts.length} plans today
            </Text>
          </View>
        </View>

        <PrimaryButton
          title="+ Create Hangout"
          onPress={() => router.push('/create-hangout')}
          compact
        />
      </View>

      <FlatList
        key={`hangouts_${hangoutColumns}`}
        data={filteredHangouts}
        keyExtractor={(item) => item.id}
        numColumns={hangoutColumns}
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
              <Pressable onPress={handleAddStory} style={styles.storyItem}>
                <View style={styles.addStoryCircle}>
                  <Ionicons name="add" size={24} color={Colors.primary} />
                </View>
                <Text style={styles.storyName}>Add Story</Text>
              </Pressable>

              {stories.map((story) => (
                <Pressable
                  key={story.id}
                  onPress={() => {
                    markStoryViewed(story.id);
                    setActiveStory(story);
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
                    {story.userName}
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
        onRequestClose={() => setActiveStory(null)}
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
                    {activeStory?.userName}
                  </Text>
                  <Text style={styles.storyModalTime}>
                    {activeStory?.timeAgoLabel}
                  </Text>
                </View>
              </View>
              <Pressable onPress={() => setActiveStory(null)}>
                <Ionicons name="close" size={24} color={Colors.textOnPrimary} />
              </Pressable>
            </View>

            <Image
              source={{ uri: activeStory?.storyImageUrl }}
              style={styles.storyModalImage}
              resizeMode="cover"
            />
            <Text style={styles.storyModalCaption}>{activeStory?.caption}</Text>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.sm,
    gap: Spacing.sm,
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
});

