import React from 'react';
import { FlatList, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScreenContainer } from '../components/ScreenContainer';
import { IconCircleButton } from '../components/Buttons';
import { useApp } from '../store/AppContext';
import { FREE_MESSAGES_PER_CONVERSATION_LIMIT } from '../types/models';
import { Colors, Radii, Shadows, Spacing, Typography } from '../theme/tokens';

export default function MessageRequestsScreen() {
  const { isSyncing, conversations, refreshAll, markConversationRead } = useApp();
  const requests = conversations.filter((c) => c.isRequest);

  return (
    <ScreenContainer edges={['top', 'bottom']} constrainFormWidth>
      <View style={styles.topBar}>
        <IconCircleButton
          icon={<Ionicons name="arrow-back" size={20} color={Colors.textPrimary} />}
          onPress={() => router.back()}
          accessibilityLabel="Back to Messages"
          size={40}
        />
        <Text style={styles.title}>Message Requests</Text>
        <View style={{ width: 40 }} />
      </View>

      <Text style={styles.info}>
        Open Chat notes let people say hello before matching. Each non-matched conversation allows up to {FREE_MESSAGES_PER_CONVERSATION_LIMIT} free messages per user.
      </Text>

      <FlatList
        data={requests}
        keyExtractor={(item) => item.id}
        refreshing={isSyncing}
        onRefresh={refreshAll}
        contentContainerStyle={{ gap: Spacing.sm, paddingBottom: Spacing.xl }}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => {
              markConversationRead(item.id);
              router.push({ pathname: '/chat/[id]', params: { id: item.id } });
            }}
            style={styles.card}
          >
            <Image source={{ uri: item.participant.photos[0] }} style={styles.avatar} />
            <View style={{ flex: 1 }}>
              <View style={styles.rowHeader}>
                <Text style={styles.name}>
                  {item.participant.firstName}, {item.participant.age}
                </Text>
                <Text style={styles.time}>{item.lastMessageTimeLabel}</Text>
              </View>
              <Text style={styles.preview} numberOfLines={2}>
                {item.lastMessage}
              </Text>
              <Text style={styles.remaining}>
                {Math.max(
                  0,
                  FREE_MESSAGES_PER_CONVERSATION_LIMIT - item.freeMessagesSentByMe,
                )}{' '}
                free messages left
              </Text>
            </View>
          </Pressable>
        )}
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            <Ionicons name="mail-open-outline" size={38} color={Colors.primary} />
            <Text style={styles.emptyTitle}>No pending requests</Text>
            <Text style={styles.emptyBody}>
              Incoming Open Chat notes from people nearby will appear here.
            </Text>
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
    ...Typography.h2,
    color: Colors.textPrimary,
  },
  info: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginBottom: Spacing.md,
  },
  card: {
    flexDirection: 'row',
    gap: Spacing.sm,
    backgroundColor: Colors.surface,
    borderRadius: Radii.lg,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    ...Shadows.card,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
  },
  rowHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  name: {
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
  },
  time: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  preview: {
    ...Typography.body,
    fontSize: 14,
    color: Colors.textSecondary,
    marginBottom: 4,
  },
  remaining: {
    ...Typography.captionBold,
    color: Colors.primary,
  },
  emptyCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.lg,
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

