import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScreenContainer } from '../../components/ScreenContainer';
import { IconCircleButton } from '../../components/Buttons';
import { SafetyActionSheet } from '../../components/SafetyActionSheet';
import { useApp } from '../../store/AppContext';
import { validateMessageAllowance } from '../../services/api';
import { FREE_MESSAGES_PER_CONVERSATION_LIMIT } from '../../types/models';
import { Colors, Layout, Radii, Shadows, Spacing, Typography } from '../../theme/tokens';
import { INPUT_LIMITS, sanitizeLimitedText } from '../../utils/inputValidation';

export default function ChatConversationScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const {
    currentUser,
    conversations,
    typingConversationIds,
    emitTyping,
    sendMessage,
    markConversationRead,
    setActiveChatId,
    respondToLike,
    blockUser,
    reportUser,
  } = useApp();
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [safetyVisible, setSafetyVisible] = useState(false);
  const listRef = useRef<FlatList>(null);

  const conversation = conversations.find((c) => c.id === id);

  useEffect(() => {
    if (!id) return;
    setActiveChatId(id);
    return () => {
      setActiveChatId(null);
    };
  }, [id, setActiveChatId]);

  useEffect(() => {
    if (conversation && conversation.unreadCount > 0) {
      markConversationRead(conversation.id);
    }
  }, [conversation, markConversationRead]);

  const msgCount = conversation?.messages.length ?? 0;
  useEffect(() => {
    if (msgCount > 0) {
      const timer = setTimeout(() => {
        listRef.current?.scrollToEnd({ animated: true });
      }, 90);
      return () => clearTimeout(timer);
    }
  }, [msgCount]);

  if (!conversation) {
    return (
      <ScreenContainer>
        <View style={styles.missingWrap}>
          <Text style={styles.missingText}>Conversation not available.</Text>
          <Pressable onPress={() => router.back()}>
            <Text style={styles.backLink}>Go back</Text>
          </Pressable>
        </View>
      </ScreenContainer>
    );
  }

  const allowance = validateMessageAllowance(conversation);
  const canSendVerified = Boolean(currentUser.isVerified);
  const canCompose = canSendVerified && allowance.allowed;
  const remainingFree = allowance.remainingFreeMessages;

  const handleSend = async () => {
    if (!canSendVerified) {
      Alert.alert(
        'Verification Pending',
        'You can like, skip, and rewind profiles while your ID is being reviewed. Messaging unlocks once an admin verifies your account.',
      );
      return;
    }
    const trimmed = draft.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setSendError(null);
    try {
      const res = await sendMessage(conversation.id, trimmed);
      if (!res.ok) {
        if (res.code === 'FREE_MESSAGE_LIMIT_REACHED') {
          Alert.alert(
            'Free Message Limit',
            res.error ?? 'Match mutually or upgrade to continue.',
          );
        } else if (res.code === 'OPEN_CHAT_LINKS_FORBIDDEN') {
          Alert.alert(
            'Open Chat Policy',
            res.error ?? 'Links are not allowed before matching.',
          );
        } else {
          setSendError(res.error ?? 'Could not send message. Tap Send to retry.');
        }
        return;
      }
      setDraft('');
      emitTyping(conversation.participant.id, conversation.id, false);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    } finally {
      setSending(false);
    }
  };

  return (
    <ScreenContainer edges={['top', 'bottom']} constrainFormWidth>
      {/* Top Bar */}
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={styles.backBtn}
          accessibilityLabel="Back to Messages"
        >
          <Ionicons name="arrow-back" size={22} color={Colors.textPrimary} />
        </Pressable>

        <Pressable
          onPress={() =>
            router.push({
              pathname: '/profile/[id]',
              params: { id: conversation.participant.id },
            })
          }
          style={styles.participantRow}
        >
          <Image
            source={{ uri: conversation.participant.photos[0] }}
            style={styles.headerAvatar}
          />
          <View>
            <Text style={styles.headerName}>
              {conversation.participant.firstName}{' '}
              {conversation.participant.lastName ?? ''}
            </Text>
            <Text style={styles.headerStatus}>
              {typingConversationIds.includes(conversation.id)
                ? 'typing...'
                : conversation.participant.isOnline
                  ? 'Active now'
                  : 'Recently active'}
            </Text>
          </View>
        </Pressable>

        <IconCircleButton
          icon={
            <Ionicons name="ellipsis-vertical" size={18} color={Colors.textPrimary} />
          }
          onPress={() => setSafetyVisible(true)}
          accessibilityLabel="Chat safety actions"
          size={38}
          bordered={false}
          backgroundColor="transparent"
        />
      </View>

      {/* Messages List */}
      <FlatList
        ref={listRef}
        data={conversation.messages}
        keyExtractor={(m) => m.id}
        contentContainerStyle={styles.messagesList}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={styles.dayPillWrap}>
            <View style={styles.dayPill}>
              <Text style={styles.dayPillText}>
                {conversation.isMutualMatch ? 'Matched today' : 'Open Chat'}
              </Text>
            </View>
          </View>
        }
        renderItem={({ item }) => {
          const isMe = item.senderId === currentUser.id || item.senderId === 'me';
          return (
            <View
              style={[
                styles.bubbleRow,
                isMe ? styles.bubbleRowRight : styles.bubbleRowLeft,
              ]}
            >
              {!isMe && (
                <Image
                  source={{ uri: conversation.participant.photos[0] }}
                  style={styles.miniAvatar}
                />
              )}
              <View
                style={[
                  styles.bubble,
                  isMe ? styles.bubbleOut : styles.bubbleIn,
                ]}
              >
                <Text
                  style={[
                    styles.bubbleText,
                    isMe ? styles.bubbleTextOut : styles.bubbleTextIn,
                  ]}
                >
                  {item.text}
                </Text>
                <Text
                  style={[
                    styles.bubbleTime,
                    isMe ? styles.bubbleTimeOut : styles.bubbleTimeIn,
                  ]}
                >
                  {item.timestampLabel}
                </Text>
              </View>
            </View>
          );
        }}
        ListFooterComponent={
          <View style={styles.limitBanner}>
            <View style={{ flex: 1 }}>
              <Text style={styles.limitTitle}>
                {conversation.isMutualMatch
                  ? 'Mutual match chat is unlimited'
                  : remainingFree && remainingFree > 0
                    ? `${remainingFree} of ${FREE_MESSAGES_PER_CONVERSATION_LIMIT} free Open Chat messages left`
                    : `0 of ${FREE_MESSAGES_PER_CONVERSATION_LIMIT} free messages left`}
              </Text>
              <Text style={styles.limitSub}>
                {conversation.isMutualMatch
                  ? 'Have fun planning a coffee walk or hangout nearby.'
                  : 'Mutual match chats are always unlimited.'}
              </Text>
            </View>
            {conversation.isRequest ? (
              <Pressable
                onPress={() => respondToLike(conversation.participant.id, true)}
                style={styles.plusPill}
              >
                <Text style={styles.plusText}>Match</Text>
              </Pressable>
            ) : (
              <Pressable
                onPress={() =>
                  Alert.alert(
                    'Affordating+',
                    'Affordating+ unlocks unlimited Open Chat notes and priority hangout visibility.',
                  )
                }
                style={styles.plusPill}
              >
                <Text style={styles.plusText}>Affordating+</Text>
              </Pressable>
            )}
          </View>
        }
      />

      {sendError ? (
        <Pressable
          onPress={() => setSendError(null)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: Colors.errorSurface,
            paddingHorizontal: Spacing.md,
            paddingVertical: Spacing.xs,
            borderTopWidth: 1,
            borderTopColor: Colors.borderSubtle,
          }}
        >
          <Text style={{ ...Typography.caption, color: Colors.error, flex: 1 }}>
            {sendError}
          </Text>
          <Ionicons name="close" size={16} color={Colors.error} />
        </Pressable>
      ) : null}

      {/* Composer */}
      <View style={styles.composerRow}>
        <TextInput
          value={draft}
          onChangeText={(text) => {
            const cleaned = sanitizeLimitedText(text, INPUT_LIMITS.chatMessage);
            setDraft(cleaned);
            emitTyping(conversation.participant.id, conversation.id, cleaned.length > 0);
          }}
          editable={canCompose && !sending}
          maxLength={INPUT_LIMITS.chatMessage}
          placeholder={
            !canSendVerified
              ? 'Messaging unlocks after admin verification'
              : allowance.allowed
                ? `Message ${conversation.participant.firstName}...`
                : 'Free message limit reached for this chat'
          }
          placeholderTextColor={Colors.textMuted}
          style={[
            styles.composerInput,
            !canCompose && styles.composerDisabled,
          ]}
          returnKeyType="send"
          onSubmitEditing={handleSend}
        />
        <Pressable
          onPress={handleSend}
          disabled={!canCompose || !draft.trim() || sending}
          style={[
            styles.sendBtn,
            (!canCompose || !draft.trim() || sending) && {
              backgroundColor: Colors.disabled,
            },
          ]}
          accessibilityLabel="Send message"
        >
          <Ionicons name="send" size={17} color={Colors.textOnPrimary} />
        </Pressable>
      </View>

      <SafetyActionSheet
        visible={safetyVisible}
        userName={conversation.participant.firstName}
        onClose={() => setSafetyVisible(false)}
        onBlock={async () => {
          await blockUser(conversation.participant.id);
          router.back();
        }}
        onReport={async (reason) => {
          await reportUser(conversation.participant.id, reason);
          router.back();
        }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderSubtle,
    gap: Spacing.xs,
  },
  backBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  participantRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  headerAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
  },
  headerName: {
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
  },
  headerStatus: {
    ...Typography.caption,
    color: Colors.success,
  },
  messagesList: {
    paddingVertical: Spacing.md,
    gap: Spacing.sm,
  },
  dayPillWrap: {
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  dayPill: {
    backgroundColor: Colors.surfaceTinted,
    paddingHorizontal: Spacing.md,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  dayPillText: {
    ...Typography.captionBold,
    color: Colors.textSecondary,
  },
  bubbleRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.xs,
  },
  bubbleRowLeft: {
    justifyContent: 'flex-start',
  },
  bubbleRowRight: {
    justifyContent: 'flex-end',
  },
  miniAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
  },
  bubble: {
    maxWidth: '78%',
    borderRadius: Radii.lg,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  bubbleIn: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    ...Shadows.card,
  },
  bubbleOut: {
    backgroundColor: Colors.primary,
  },
  bubbleText: {
    ...Typography.body,
  },
  bubbleTextIn: {
    color: Colors.textPrimary,
  },
  bubbleTextOut: {
    color: Colors.textOnPrimary,
  },
  bubbleTime: {
    ...Typography.caption,
    fontSize: 11,
    marginTop: 4,
    textAlign: 'right',
  },
  bubbleTimeIn: {
    color: Colors.textSecondary,
  },
  bubbleTimeOut: {
    color: 'rgba(255,255,255,0.78)',
  },
  limitBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.surfaceTinted,
    borderRadius: Radii.lg,
    padding: Spacing.md,
    marginTop: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  limitTitle: {
    ...Typography.captionBold,
    color: Colors.textPrimary,
  },
  limitSub: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  plusPill: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radii.pill,
  },
  plusText: {
    ...Typography.captionBold,
    color: Colors.primary,
  },
  composerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingVertical: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
  },
  composerInput: {
    flex: 1,
    minHeight: Layout.minTouchTarget,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.md,
    ...Typography.body,
    color: Colors.textPrimary,
  },
  composerDisabled: {
    backgroundColor: Colors.borderSubtle,
    color: Colors.textSecondary,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  missingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
  },
  missingText: {
    ...Typography.body,
    color: Colors.textSecondary,
  },
  backLink: {
    ...Typography.bodyMedium,
    color: Colors.primary,
  },
});
