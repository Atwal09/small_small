import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScreenContainer } from '../components/ScreenContainer';
import { useApp } from '../store/AppContext';
import { Colors, Radii, Shadows, Spacing, Typography } from '../theme/tokens';

export default function ArchivesScreen() {
  const { archivedStories, archivedHangouts, deleteStory, deleteHangout } = useApp();

  return (
    <ScreenContainer edges={['top', 'bottom']} constrainFormWidth>
      <View style={styles.header}>
        <Pressable
          onPress={() => router.back()}
          style={styles.backBtn}
          accessibilityLabel="Back to Explore"
        >
          <Ionicons name="arrow-back" size={22} color={Colors.textPrimary} />
        </Pressable>
        <Text style={styles.headerTitle}>3-Day Archives</Text>
        <View style={{ width: 38 }} />
      </View>

      <Text style={styles.subtitle}>
        Expired stories and hangouts stay archived here for 3 days before permanent deletion.
      </Text>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
        <Text style={styles.sectionTitle}>Expired Stories ({archivedStories.length})</Text>
        {archivedStories.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="images-outline" size={22} color={Colors.textMuted} />
            <Text style={styles.emptyText}>No archived stories right now.</Text>
          </View>
        ) : (
          archivedStories.map((st) => (
            <View key={st.id} style={styles.itemRow}>
              <Image source={{ uri: st.storyImageUrl }} style={styles.thumb} />
              <View style={{ flex: 1 }}>
                <Text style={styles.itemTitle} numberOfLines={1}>
                  {st.caption || 'Story'}
                </Text>
                <Text style={styles.itemMeta}>{st.timeAgoLabel} · 3-day archive</Text>
              </View>
              <Pressable
                onPress={() => void deleteStory(st.id)}
                style={styles.deleteBtn}
                accessibilityLabel="Delete archived story"
              >
                <Ionicons name="trash-outline" size={18} color={Colors.error} />
              </Pressable>
            </View>
          ))
        )}

        <Text style={[styles.sectionTitle, { marginTop: Spacing.lg }]}>
          Ended Hangouts ({archivedHangouts.length})
        </Text>
        {archivedHangouts.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="calendar-outline" size={22} color={Colors.textMuted} />
            <Text style={styles.emptyText}>No archived hangouts right now.</Text>
          </View>
        ) : (
          archivedHangouts.map((hg) => (
            <View key={hg.id} style={styles.itemRow}>
              <View style={styles.hangoutIcon}>
                <Ionicons name="sparkles-outline" size={18} color={Colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemTitle} numberOfLines={1}>
                  {hg.title}
                </Text>
                <Text style={styles.itemMeta}>
                  {hg.location} · {hg.dateLabel} · 3-day archive
                </Text>
              </View>
              <Pressable
                onPress={() => void deleteHangout(hg.id)}
                style={styles.deleteBtn}
                accessibilityLabel="Delete archived hangout"
              >
                <Ionicons name="trash-outline" size={18} color={Colors.error} />
              </Pressable>
            </View>
          ))
        )}
      </ScrollView>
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
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    ...Typography.h3,
    color: Colors.textPrimary,
  },
  subtitle: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginBottom: Spacing.md,
  },
  list: {
    paddingBottom: Spacing.xl,
  },
  sectionTitle: {
    ...Typography.h3,
    color: Colors.textPrimary,
    marginBottom: Spacing.sm,
  },
  emptyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    borderRadius: Radii.lg,
    padding: Spacing.md,
  },
  emptyText: {
    ...Typography.body,
    color: Colors.textSecondary,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.lg,
    padding: Spacing.sm,
    marginBottom: Spacing.xs,
    ...Shadows.card,
  },
  thumb: {
    width: 46,
    height: 46,
    borderRadius: Radii.md,
    backgroundColor: Colors.surfaceTinted,
  },
  hangoutIcon: {
    width: 46,
    height: 46,
    borderRadius: Radii.md,
    backgroundColor: Colors.surfaceTinted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemTitle: {
    ...Typography.bodyMedium,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  itemMeta: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  deleteBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.errorSurface,
  },
});
