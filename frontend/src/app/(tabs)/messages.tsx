import React, { useMemo, useState } from 'react';
import {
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
import { SecondaryButton, SelectableChip } from '../../components/Buttons';
import { NotificationBellButton } from '../../components/NotificationBellButton';
import { useApp } from '../../store/AppContext';
import { Conversation } from '../../types/models';
import { Colors, Radii, Shadows, Spacing, Typography } from '../../theme/tokens';

export default function MessagesScreen() {
  const {
    isSyncing,
    conversations,
    typingConversationIds,
    refreshAll,
  } = useApp();
  const [filterMode, setFilterMode] = useState<'all' | 'unread'>('all');

  const regularChats = useMemo(
    () => conversations.filter((c) => !c.isRequest),
    [conversations],
  );
  const requestChats = useMemo(
    () => conversations.filter((c) => c.isRequest),
    [conversations],
  );
  const unreadThreadsCount = useMemo(
    () => regularChats.filter((c) => c.unreadCount > 0).length,
    [regularChats],
  );

  const visibleChats = useMemo(
    () =>
      filterMode === 'unread'
        ? regularChats.filter((c) => c.unreadCount > 0)
        : regularChats,
    [filterMode, regularChats],
  );

  const renderConversation = ({ item }: { item: Conversation }) => {
    const isTyping = typingConversationIds.includes(item.id);
    const avatarUri = item.participant.photos?.[0];

    return (
      <Pressable
        onPress={() =>
          router.push({ pathname: '/chat/[id]', params: { id: item.id } })
        }
        style={styles.rowCard}
      >
        <View style={styles.avatarWrap}>
          {avatarUri ? (
            <Image source={{ uri: avatarUri }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatar, styles.avatarEmpty]}>
              <Ionicons name="person" size={22} color={Colors.textSecondary} />
            </View>
          )}
          {item.participant.isOnline ? <View style={styles.onlineDot} /> : null}
        </View>

        <View style={styles.rowBody}>
          <View style={styles.rowHeader}>
            <Text style={styles.name} numberOfLines={1}>
              {item.participant.firstName}
              {item.isMutualMatch ? ' · Match' : ''}
            </Text>
            <Text style={styles.time}>{item.lastMessageTimeLabel}</Text>
          </View>

          <View style={styles.previewRow}>
            <Text
              style={[
                styles.preview,
                (item.unreadCount > 0 || isTyping) && styles.previewUnread,
              ]}
              numberOfLines={1}
            >
              {isTyping
                ? 'Typing...'
                : item.lastMessage || 'Say hello to start chatting'}
            </Text>
            {item.unreadCount > 0 ? <View style={styles.unreadDot} /> : null}
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <ScreenContainer edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Messages</Text>
        <NotificationBellButton />
      </View>

      <View style={styles.filterBar}>
        <SelectableChip
          label={`All (${regularChats.length})`}
          selected={filterMode === 'all'}
          onPress={() => setFilterMode('all')}
        />
        <SelectableChip
          label={`Unread (${unreadThreadsCount})`}
          selected={filterMode === 'unread'}
          onPress={() => setFilterMode('unread')}
        />
      </View>

      <View style={styles.ttlNotice}>
        <Ionicons name="time-outline" size={14} color={Colors.textSecondary} />
        <Text style={styles.ttlNoticeText}>
          Messages automatically disappear 3 days after they are sent.
        </Text>
      </View>

      {requestChats.length > 0 ? (
        <Pressable
          onPress={() => router.push('/message-requests')}
          style={styles.requestsCard}
        >
          <View style={styles.requestsIcon}>
            <Ionicons name="mail-unread-outline" size={18} color={Colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.requestsTitle}>
              Message Requests ({requestChats.length})
            </Text>
            <Text style={styles.requestsSub}>
              Review incoming Open Chat notes before matching.
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={Colors.textSecondary} />
        </Pressable>
      ) : null}

      <FlatList
        data={visibleChats}
        keyExtractor={(item) => item.id}
        renderItem={renderConversation}
        refreshing={isSyncing}
        onRefresh={refreshAll}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            <Ionicons name="chatbubbles-outline" size={40} color={Colors.primary} />
            <Text style={styles.emptyTitle}>
              {filterMode === 'unread' ? 'No unread messages' : 'No conversations yet'}
            </Text>
            <Text style={styles.emptyBody}>
              {filterMode === 'unread'
                ? 'You have read all incoming messages.'
                : 'Match with someone nearby or join a hangout to start messaging.'}
            </Text>
            {filterMode === 'unread' ? (
              <SecondaryButton
                title="Show All Messages"
                onPress={() => setFilterMode('all')}
                compact
              />
            ) : null}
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
  filterBar: {
    flexDirection: 'row',
    gap: Spacing.xs,
    marginBottom: Spacing.xs,
  },
  ttlNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.surfaceTinted,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radii.md,
    marginBottom: Spacing.sm,
  },
  ttlNoticeText: {
    ...Typography.caption,
    color: Colors.textSecondary,
    flex: 1,
  },
  requestsCard: {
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
  requestsIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  requestsTitle: {
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
  },
  requestsSub: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  listContent: {
    gap: Spacing.sm,
    paddingBottom: Spacing.xl,
  },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.surface,
    borderRadius: Radii.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    ...Shadows.card,
  },
  avatarWrap: {
    position: 'relative',
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
  },
  avatarEmpty: {
    backgroundColor: Colors.surfaceTinted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  onlineDot: {
    position: 'absolute',
    right: 1,
    bottom: 1,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: Colors.success,
    borderWidth: 2,
    borderColor: Colors.surface,
  },
  rowBody: {
    flex: 1,
  },
  rowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  name: {
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
    flex: 1,
  },
  time: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.xs,
  },
  preview: {
    ...Typography.body,
    fontSize: 14,
    color: Colors.textSecondary,
    flex: 1,
  },
  previewUnread: {
    color: Colors.textPrimary,
    fontWeight: '600',
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.accent,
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
