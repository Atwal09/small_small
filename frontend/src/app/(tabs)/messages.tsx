import React, { useState } from 'react';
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
import { IconCircleButton, PrimaryButton } from '../../components/Buttons';
import { useApp } from '../../store/AppContext';
import { Conversation } from '../../types/models';
import { Colors, Radii, Shadows, Spacing, Typography } from '../../theme/tokens';

export default function MessagesScreen() {
  const { isSyncing, conversations, refreshAll, markConversationRead } = useApp();
  const [unreadOnly, setUnreadOnly] = useState(false);

  const requestCount = conversations.filter((c) => c.isRequest).length;
  const activeThreads = conversations.filter((c) => {
    if (c.isRequest) return false;
    if (unreadOnly && c.unreadCount === 0) return false;
    return true;
  });

  const openChat = (conv: Conversation) => {
    markConversationRead(conv.id);
    router.push({ pathname: '/chat/[id]', params: { id: conv.id } });
  };

  return (
    <ScreenContainer edges={['top']} constrainFormWidth>
      <View style={styles.topBar}>
        <Text style={styles.title}>Messages</Text>
        <IconCircleButton
          icon={
            <Ionicons
              name={unreadOnly ? 'filter' : 'options-outline'}
              size={19}
              color={unreadOnly ? Colors.primary : Colors.textPrimary}
            />
          }
          onPress={() => setUnreadOnly((v) => !v)}
          accessibilityLabel="Filter unread messages"
          size={40}
        />
      </View>

      <Pressable
        onPress={() => router.push('/message-requests')}
        style={styles.requestsCard}
      >
        <View style={styles.requestsIcon}>
          <Ionicons name="chatbox-ellipses-outline" size={20} color={Colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.requestsTitle}>Message requests</Text>
          <Text style={styles.requestsSub}>
            {requestCount} Open Chat {requestCount === 1 ? 'note' : 'notes'} waiting
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={Colors.textSecondary} />
      </Pressable>

      <FlatList
        data={activeThreads}
        keyExtractor={(item) => item.id}
        refreshing={isSyncing}
        onRefresh={refreshAll}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => (
          <Pressable onPress={() => openChat(item)} style={styles.rowCard}>
            <View style={styles.avatarWrap}>
              <Image
                source={{ uri: item.participant.photos[0] }}
                style={styles.avatar}
              />
              {item.participant.isOnline && <View style={styles.onlineDot} />}
            </View>

            <View style={styles.rowBody}>
              <View style={styles.rowHeader}>
                <Text style={styles.name} numberOfLines={1}>
                  {item.participant.firstName} {item.participant.lastName ?? ''}
                </Text>
                <Text style={styles.time}>{item.lastMessageTimeLabel}</Text>
              </View>

              <View style={styles.previewRow}>
                <Text
                  style={[
                    styles.preview,
                    item.unreadCount > 0 && styles.previewUnread,
                  ]}
                  numberOfLines={1}
                >
                  {item.lastMessage}
                </Text>
                {item.unreadCount > 0 && <View style={styles.unreadDot} />}
              </View>
            </View>
          </Pressable>
        )}
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            <Ionicons name="chatbubbles-outline" size={40} color={Colors.primary} />
            <Text style={styles.emptyTitle}>No conversations yet</Text>
            <Text style={styles.emptyBody}>
              Match with someone in Discover or join a Hangout in Explore to start chatting.
            </Text>
            <PrimaryButton
              title="Discover People"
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

