import React, { useState } from 'react';
import {
  FlatList,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { IconCircleButton } from './Buttons';
import { useApp } from '../store/AppContext';
import { AppNotificationItem } from '../services/api';
import { Colors, Radii, Spacing, Typography } from '../theme/tokens';

function resolveSafeNotificationRoute(rawRoute?: string): string | null {
  if (!rawRoute || typeof rawRoute !== 'string') return null;
  const trimmed = rawRoute.trim();
  const exactAllowed = new Set([
    '/(tabs)/discover',
    '/(tabs)/connections',
    '/(tabs)/messages',
    '/(tabs)/explore',
    '/(tabs)/profile',
    '/settings',
    '/upgrade',
  ]);
  if (exactAllowed.has(trimmed)) return trimmed;
  if (/^\/chat\/[a-zA-Z0-9_-]{2,64}$/.test(trimmed)) return trimmed;
  if (/^\/profile\/[a-zA-Z0-9_-]{2,64}$/.test(trimmed)) return trimmed;
  return null;
}

export function NotificationBellButton() {
  const {
    notifications,
    unreadNotificationsCount,
    refreshNotifications,
    markNotificationsRead,
  } = useApp();
  const [visible, setVisible] = useState(false);

  const handleOpen = async () => {
    setVisible(true);
    await markNotificationsRead();
    await refreshNotifications();
  };

  const handleSelectItem = (item: AppNotificationItem) => {
    setVisible(false);
    const safeRoute = resolveSafeNotificationRoute(item.route);
    if (safeRoute) {
      router.push(safeRoute as never);
    }
  };

  return (
    <>
      <View style={styles.bellWrap}>
        <IconCircleButton
          icon={<Ionicons name="notifications-outline" size={20} color={Colors.textPrimary} />}
          onPress={() => void handleOpen()}
          accessibilityLabel="Notifications"
          size={38}
        />
        {unreadNotificationsCount > 0 ? (
          <View pointerEvents="none" style={styles.badge}>
            <Text style={styles.badgeText}>
              {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
            </Text>
          </View>
        ) : null}
      </View>

      <Modal
        visible={visible}
        transparent
        animationType="slide"
        onRequestClose={() => setVisible(false)}
      >
        <Pressable style={styles.backdrop} onPress={() => setVisible(false)}>
          <Pressable style={styles.sheet} onPress={() => {}}>
            <View style={styles.header}>
              <Text style={styles.title}>Notifications</Text>
              <Pressable onPress={() => setVisible(false)} hitSlop={8}>
                <Ionicons name="close" size={22} color={Colors.textPrimary} />
              </Pressable>
            </View>

            {notifications.length === 0 ? (
              <View style={styles.emptyBox}>
                <Ionicons
                  name="notifications-off-outline"
                  size={34}
                  color={Colors.textMuted}
                />
                <Text style={styles.emptyTitle}>All caught up</Text>
                <Text style={styles.emptySub}>
                  New likes, matches, hangout updates, timeouts, and verification updates will appear here.
                </Text>
              </View>
            ) : (
              <FlatList
                data={notifications}
                keyExtractor={(item) => item.id}
                style={{ maxHeight: 430 }}
                renderItem={({ item }) => (
                  <Pressable
                    onPress={() => handleSelectItem(item)}
                    style={styles.row}
                  >
                    {item.avatarUrl ? (
                      <Image source={{ uri: item.avatarUrl }} style={styles.avatar} />
                    ) : (
                      <View style={styles.avatarPlaceholder}>
                        <Ionicons
                          name={
                            item.type === 'match'
                              ? 'heart'
                              : item.type === 'like'
                                ? 'sparkles'
                                : item.type === 'message'
                                  ? 'chatbubble'
                                  : item.type === 'verification'
                                    ? 'shield-checkmark'
                                    : item.type === 'hangout_expired' || item.type === 'story_expired'
                                      ? 'time-outline'
                                      : 'people'
                          }
                          size={18}
                          color={Colors.primary}
                        />
                      </View>
                    )}
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemTitle} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={styles.itemBody} numberOfLines={2}>
                        {item.body}
                      </Text>
                    </View>
                    <Text style={styles.itemTime}>{item.timeLabel}</Text>
                  </Pressable>
                )}
              />
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  bellWrap: {
    position: 'relative',
  },
  badge: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: Colors.background,
  },
  badgeText: {
    color: Colors.textOnPrimary,
    fontSize: 10,
    fontWeight: '700',
  },
  backdrop: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Colors.surface,
    borderTopLeftRadius: Radii.xl,
    borderTopRightRadius: Radii.xl,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.xs,
  },
  title: {
    ...Typography.h2,
    color: Colors.textPrimary,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: Spacing.xl,
    gap: Spacing.xs,
  },
  emptyTitle: {
    ...Typography.h3,
    color: Colors.textPrimary,
  },
  emptySub: {
    ...Typography.caption,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderSubtle,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: Colors.surfaceTinted,
  },
  avatarPlaceholder: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: Colors.surfaceTinted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTitle: {
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
  },
  itemBody: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  itemTime: {
    ...Typography.caption,
    color: Colors.textMuted,
  },
});
