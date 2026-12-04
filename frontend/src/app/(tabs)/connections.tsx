import React, { useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScreenContainer } from '../../components/ScreenContainer';
import { SegmentedControl } from '../../components/SegmentedControl';
import { PrimaryButton } from '../../components/Buttons';
import { NotificationBellButton } from '../../components/NotificationBellButton';
import { useApp } from '../../store/AppContext';
import { ConnectionItem } from '../../types/models';
import { Colors, Radii, Shadows, Spacing, Typography } from '../../theme/tokens';
import { useResponsive } from '../../utils/responsive';

export default function ConnectionsScreen() {
  const {
    currentUser,
    isSyncing,
    connections,
    refreshAll,
    respondToLike,
    unmatchUser,
    openOrCreateChatWithProfile,
  } = useApp();
  const { connectionsColumns } = useResponsive();
  const [tab, setTab] = useState<'like_received' | 'match'>('like_received');

  const likesReceived = connections.filter((c) => c.kind === 'like_received');
  const matches = connections.filter((c) => c.kind === 'match');
  const activeData = tab === 'like_received' ? likesReceived : matches;

  const handleRespond = async (targetUserId: string, accept: boolean) => {
    try {
      await respondToLike(targetUserId, accept);
    } catch (err) {
      Alert.alert(
        'Action Failed',
        err instanceof Error ? err.message : 'Unable to update connection.',
      );
    }
  };

  const handleUnmatch = (targetUserId: string, name: string) => {
    Alert.alert(
      `Unmatch ${name}?`,
      'This removes them from your Matches and disables mutual chat.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Unmatch',
          style: 'destructive',
          onPress: async () => {
            try {
              await unmatchUser(targetUserId);
            } catch (err) {
              Alert.alert(
                'Action Failed',
                err instanceof Error ? err.message : 'Unable to unmatch right now.',
              );
            }
          },
        },
      ],
    );
  };

  const renderItem = ({ item }: { item: ConnectionItem }) => (
    <Pressable
      onPress={() =>
        router.push({ pathname: '/profile/[id]', params: { id: item.profile.id } })
      }
      style={styles.card}
    >
      <View style={styles.imageWrap}>
        <Image
          source={{ uri: item.profile.photos[0] }}
          style={styles.cardImage}
          resizeMode="cover"
        />
        {item.profile.distanceKm !== undefined ? (
          <View style={styles.distancePill}>
            <Text style={styles.distanceText}>{item.profile.distanceKm} km</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.cardBody}>
        <Text style={styles.name} numberOfLines={1}>
          {item.profile.firstName}, {item.profile.age}
        </Text>
        <Text style={styles.intent} numberOfLines={1}>
          {item.profile.openTo[0] ?? 'Dating'}
        </Text>

        {tab === 'like_received' ? (
          <View style={styles.actionRow}>
            <Pressable
              onPress={() => handleRespond(item.profile.id, false)}
              style={[styles.miniAction, styles.passAction]}
              accessibilityLabel={`Pass ${item.profile.firstName}`}
            >
              <Ionicons name="close" size={18} color={Colors.textPrimary} />
            </Pressable>
            <Pressable
              onPress={() => handleRespond(item.profile.id, true)}
              style={[styles.miniAction, styles.likeAction]}
              accessibilityLabel={`Match with ${item.profile.firstName}`}
            >
              <Ionicons name="heart" size={18} color={Colors.textOnPrimary} />
            </Pressable>
          </View>
        ) : (
          <View style={styles.actionRow}>
            <Pressable
              onPress={async () => {
                if (!currentUser.isVerified) {
                  Alert.alert(
                    'Verification Pending',
                    'Your ID verification is still under admin review. You can like, skip, and rewind profiles now — messaging unlocks once verified.',
                  );
                  return;
                }
                const convId = await openOrCreateChatWithProfile(item.profile, true);
                if (convId) {
                  router.push({ pathname: '/chat/[id]', params: { id: convId } });
                }
              }}
              style={[styles.chatButton, { flex: 1 }, !currentUser.isVerified && { opacity: 0.65 }]}
            >
              <Ionicons name={currentUser.isVerified ? 'chatbubble-outline' : 'lock-closed-outline'} size={14} color={Colors.primary} />
              <Text style={styles.chatButtonText}>
                {currentUser.isVerified ? 'Message' : 'Verify to Message'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => handleUnmatch(item.profile.id, item.profile.firstName)}
              style={[styles.miniAction, styles.passAction, { flex: 0, width: 36 }]}
              accessibilityLabel={`Unmatch ${item.profile.firstName}`}
            >
              <Ionicons name="person-remove-outline" size={15} color={Colors.textSecondary} />
            </Pressable>
          </View>
        )}
      </View>
    </Pressable>
  );

  return (
    <ScreenContainer edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Connections</Text>
        <NotificationBellButton />
      </View>

      <SegmentedControl
        options={[
          { value: 'like_received', label: `Likes Received (${likesReceived.length})` },
          { value: 'match', label: `Matches (${matches.length})` },
        ]}
        value={tab}
        onChange={setTab}
      />

      <FlatList
        key={`cols_${connectionsColumns}`}
        data={activeData}
        keyExtractor={(item) => item.id}
        numColumns={connectionsColumns}
        renderItem={renderItem}
        refreshing={isSyncing}
        onRefresh={refreshAll}
        contentContainerStyle={styles.gridContent}
        columnWrapperStyle={styles.columnGap}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            <Ionicons name="heart-outline" size={40} color={Colors.primary} />
            <Text style={styles.emptyTitle}>
              {tab === 'like_received' ? 'No likes waiting yet' : 'No matches yet'}
            </Text>
            <Text style={styles.emptyBody}>
              {tab === 'like_received'
                ? 'Explore nearby profiles or join a Hangout to spark new connections.'
                : 'Like people in Discover or accept incoming likes to start unlimited chats.'}
            </Text>
            <PrimaryButton
              title="Go to Discover"
              onPress={() => router.push('/(tabs)/discover')}
              compact
            />
          </View>
        }
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.sm,
  },
  title: {
    ...Typography.h1,
    color: Colors.textPrimary,
  },
  gridContent: {
    paddingTop: Spacing.md,
    paddingBottom: Spacing.xl,
    gap: Spacing.sm,
  },
  columnGap: {
    gap: Spacing.sm,
  },
  card: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: Radii.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    ...Shadows.card,
  },
  imageWrap: {
    width: '100%',
    aspectRatio: 0.92,
    position: 'relative',
    backgroundColor: Colors.surfaceTinted,
  },
  cardImage: {
    width: '100%',
    height: '100%',
  },
  distancePill: {
    position: 'absolute',
    left: Spacing.xs,
    bottom: Spacing.xs,
    backgroundColor: Colors.translucentWhite,
    paddingHorizontal: Spacing.xs + 2,
    paddingVertical: 3,
    borderRadius: Radii.pill,
  },
  distanceText: {
    ...Typography.captionBold,
    color: Colors.textPrimary,
    fontSize: 11,
  },
  cardBody: {
    padding: Spacing.sm,
  },
  name: {
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
  },
  intent: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginBottom: Spacing.sm,
  },
  actionRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
  },
  miniAction: {
    flex: 1,
    height: 36,
    borderRadius: Radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  passAction: {
    backgroundColor: Colors.surfaceTinted,
  },
  likeAction: {
    backgroundColor: Colors.accent,
  },
  chatButton: {
    height: 36,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surfaceTinted,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  chatButtonText: {
    ...Typography.captionBold,
    color: Colors.primary,
  },
  emptyCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  emptyTitle: {
    ...Typography.h3,
    color: Colors.textPrimary,
  },
  emptyBody: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
});
