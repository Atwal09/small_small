import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import { ScreenContainer } from '../components/ScreenContainer';
import { IconCircleButton, PrimaryButton, SelectableChip } from '../components/Buttons';
import { DatePickerModal } from '../components/DatePickerModal';
import { TimePickerModal } from '../components/WheelPickerModal';
import {
  LocationPickerModal,
  SelectedLocation,
} from '../components/LocationPickerModal';
import { useApp } from '../store/AppContext';
import { HangoutCategory } from '../types/models';
import { Colors, Layout, Radii, Shadows, Spacing, Typography } from '../theme/tokens';
import { INPUT_LIMITS, sanitizeLimitedText } from '../utils/inputValidation';

const HANGOUT_CATS: Exclude<HangoutCategory, 'All plans'>[] = [
  'Food & Coffee',
  'Walks & Outdoors',
  'Arts & Culture',
  'Games & Social',
];

function getDefaultHangoutTime(): string {
  const future = new Date(Date.now() + 90 * 60 * 1000);
  const h24 = future.getHours();
  const min = future.getMinutes();
  const mer = h24 >= 12 ? 'PM' : 'AM';
  const h12 = String(h24 % 12 === 0 ? 12 : h24 % 12).padStart(2, '0');
  return `${h12}:${String(min).padStart(2, '0')} ${mer}`;
}

function parseHangoutTimestamp(dateMmDdYyyy: string, timeStr: string): number | null {
  const dm = dateMmDdYyyy.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  const tm = timeStr.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!dm || !tm) return null;
  const month = Number(dm[1]) - 1;
  const day = Number(dm[2]);
  const year = Number(dm[3]);
  const hNum = Number(tm[1]) % 12;
  const h24 = tm[3].toUpperCase() === 'PM' ? hNum + 12 : hNum;
  const min = Number(tm[2]);
  return new Date(year, month, day, h24, min, 0, 0).getTime();
}

export default function CreateHangoutScreen() {
  const { currentUser, createHangout, uploadPhoto } = useApp();

  const today = new Date();
  const defaultDate = `${String(today.getMonth() + 1).padStart(2, '0')}/${String(
    today.getDate(),
  ).padStart(2, '0')}/${today.getFullYear()}`;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [dateLabel, setDateLabel] = useState(defaultDate);
  const [timeLabel, setTimeLabel] = useState(getDefaultHangoutTime);
  const [category, setCategory] =
    useState<Exclude<HangoutCategory, 'All plans'>>('Walks & Outdoors');
  const [maxPeople, setMaxPeople] = useState(4);
  const [coverImageUrl, setCoverImageUrl] = useState<string | undefined>(undefined);
  const [previewMode, setPreviewMode] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [dateModalVisible, setDateModalVisible] = useState(false);
  const [timeModalVisible, setTimeModalVisible] = useState(false);
  const [locModalVisible, setLocModalVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePickCover = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.7,
      base64: true,
    });
    if (!res.canceled && res.assets[0]?.uri) {
      const asset = res.assets[0];
      try {
        const hosted = asset.base64
          ? await uploadPhoto(asset.base64, asset.mimeType ?? 'image/jpeg')
          : asset.uri;
        setCoverImageUrl(hosted);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to upload cover image.');
      }
    }
  };

  const handleLocationPick = (loc: SelectedLocation) => {
    const label = [loc.neighborhood, loc.city].filter(Boolean).join(', ');
    setLocation(sanitizeLimitedText(label || loc.city, INPUT_LIMITS.hangoutLocation));
  };

  const handlePublish = async () => {
    if (!title.trim() || !description.trim() || !location.trim()) {
      setError('Please add a title, description, and location.');
      return;
    }
    const eventTs = parseHangoutTimestamp(dateLabel.trim(), timeLabel.trim());
    const now = Date.now();
    const maxAheadMs = 45 * 24 * 3600 * 1000;
    if (!eventTs || eventTs <= now + 60 * 1000) {
      setError('Please pick a future date and time (past times cannot be scheduled).');
      return;
    }
    if (eventTs > now + maxAheadMs) {
      setError('Hangouts can only be scheduled up to 1.5 months (45 days) ahead.');
      return;
    }
    setError(null);
    setPublishing(true);
    try {
      await createHangout({
        title: title.trim(),
        description: description.trim(),
        location: location.trim(),
        dateLabel: dateLabel.trim() || 'Today',
        timeLabel: timeLabel.trim() || '6:00 PM',
        category,
        maxPeople,
        coverImageUrl,
        eventTimestamp: eventTs,
      });
      router.back();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to publish hangout.',
      );
    } finally {
      setPublishing(false);
    }
  };

  return (
    <ScreenContainer scroll constrainFormWidth>
      <View style={styles.topBar}>
        <IconCircleButton
          icon={<Ionicons name="close" size={20} color={Colors.textPrimary} />}
          onPress={() => router.back()}
          accessibilityLabel="Close"
          size={40}
        />
        <Pressable
          onPress={() => setPreviewMode((v) => !v)}
          style={styles.previewPill}
        >
          <Text style={styles.previewText}>
            {previewMode ? 'Edit' : 'Preview'}
          </Text>
        </Pressable>
      </View>

      <Text style={styles.title}>Create Hangout</Text>

      {previewMode ? (
        <View style={styles.previewCard}>
          {coverImageUrl ? (
            <Image
              source={{ uri: coverImageUrl }}
              style={styles.coverPreview}
              resizeMode="cover"
            />
          ) : null}
          <Text style={styles.previewMeta}>
            {currentUser.firstName} · {dateLabel}, {timeLabel} ·{' '}
            {location || 'Location'}
          </Text>
          <Text style={styles.previewTitle}>
            {title || 'Planning a walk this evening.'}
          </Text>
          <Text style={styles.previewBody}>
            {description || 'Your hangout description will appear here.'}
          </Text>
          <Text style={styles.previewCap}>
            Category: {category} · Up to {maxPeople} people
          </Text>
        </View>
      ) : (
        <>
          <Pressable onPress={handlePickCover} style={styles.coverPicker}>
            {coverImageUrl ? (
              <Image
                source={{ uri: coverImageUrl }}
                style={styles.coverPreview}
                resizeMode="cover"
              />
            ) : (
              <View style={styles.coverPlaceholder}>
                <Ionicons name="image-outline" size={22} color={Colors.primary} />
                <Text style={styles.coverText}>Add cover photo (optional)</Text>
              </View>
            )}
          </Pressable>

          <View style={styles.field}>
            <Text style={styles.label}>
              Activity title ({title.length}/{INPUT_LIMITS.hangoutTitle})
            </Text>
            <TextInput
              value={title}
              onChangeText={(t) =>
                setTitle(sanitizeLimitedText(t, INPUT_LIMITS.hangoutTitle))
              }
              placeholder="Planning a walk this evening."
              placeholderTextColor={Colors.textMuted}
              maxLength={INPUT_LIMITS.hangoutTitle}
              style={styles.input}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>
              Description ({description.length}/{INPUT_LIMITS.hangoutDescription})
            </Text>
            <TextInput
              value={description}
              onChangeText={(t) =>
                setDescription(sanitizeLimitedText(t, INPUT_LIMITS.hangoutDescription))
              }
              placeholder="Heading to Sukhna Lake promenade around sunset..."
              placeholderTextColor={Colors.textMuted}
              multiline
              numberOfLines={3}
              maxLength={INPUT_LIMITS.hangoutDescription}
              textAlignVertical="top"
              style={styles.textArea}
            />
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Location</Text>
            <Pressable
              onPress={() => setLocModalVisible(true)}
              style={styles.iconInput}
            >
              <Ionicons name="location-outline" size={18} color={Colors.primary} />
              <Text
                numberOfLines={1}
                style={[styles.iconInnerText, !location && { color: Colors.textMuted }]}
              >
                {location || 'Select city or spot'}
              </Text>
              <Ionicons name="chevron-down" size={16} color={Colors.textSecondary} />
            </Pressable>
          </View>

          <View style={styles.twoCol}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Date</Text>
              <Pressable
                onPress={() => setDateModalVisible(true)}
                style={styles.iconInput}
              >
                <Text style={styles.iconInnerText}>{dateLabel}</Text>
                <Ionicons name="calendar-outline" size={16} color={Colors.primary} />
              </Pressable>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Time</Text>
              <Pressable
                onPress={() => setTimeModalVisible(true)}
                style={styles.iconInput}
              >
                <Text style={styles.iconInnerText}>{timeLabel}</Text>
                <Ionicons name="time-outline" size={16} color={Colors.primary} />
              </Pressable>
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Category</Text>
            <View style={styles.chipsWrap}>
              {HANGOUT_CATS.map((cat) => (
                <SelectableChip
                  key={cat}
                  label={cat}
                  selected={category === cat}
                  onPress={() => setCategory(cat)}
                />
              ))}
            </View>
          </View>

          <View style={styles.field}>
            <Text style={styles.label}>Max people</Text>
            <View style={styles.chipsWrap}>
              {[2, 4, 6, 8, 10].map((num) => (
                <SelectableChip
                  key={num}
                  label={`${num} people`}
                  selected={maxPeople === num}
                  onPress={() => setMaxPeople(num)}
                />
              ))}
            </View>
          </View>
        </>
      )}

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <PrimaryButton
        title="Publish Hangout"
        onPress={handlePublish}
        loading={publishing}
        style={{ marginTop: Spacing.lg, marginBottom: Spacing.xl }}
      />

      <DatePickerModal
        visible={dateModalVisible}
        mode="future"
        maxDaysAhead={45}
        initialValue={dateLabel}
        title="Select Hangout Date"
        onClose={() => setDateModalVisible(false)}
        onSelect={(d) => setDateLabel(d)}
      />

      <TimePickerModal
        visible={timeModalVisible}
        initialValue={timeLabel}
        selectedDateMmDdYyyy={dateLabel}
        onClose={() => setTimeModalVisible(false)}
        onSelect={(t) => setTimeLabel(t)}
      />

      <LocationPickerModal
        visible={locModalVisible}
        currentCity={currentUser.city}
        onClose={() => setLocModalVisible(false)}
        onSelect={handleLocationPick}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Spacing.sm,
  },
  previewPill: {
    backgroundColor: Colors.surfaceTinted,
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    borderRadius: Radii.pill,
  },
  previewText: {
    ...Typography.label,
    color: Colors.primary,
  },
  title: {
    ...Typography.h1,
    color: Colors.textPrimary,
    marginBottom: Spacing.md,
  },
  coverPicker: {
    width: '100%',
    height: 140,
    borderRadius: Radii.lg,
    backgroundColor: Colors.surfaceTinted,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Colors.border,
    overflow: 'hidden',
    marginBottom: Spacing.md,
  },
  coverPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  coverText: {
    ...Typography.label,
    color: Colors.primary,
  },
  coverPreview: {
    width: '100%',
    height: 140,
    borderRadius: Radii.lg,
    marginBottom: Spacing.sm,
  },
  field: {
    marginBottom: Spacing.md,
  },
  label: {
    ...Typography.label,
    color: Colors.textPrimary,
    marginBottom: Spacing.xs,
  },
  input: {
    minHeight: Layout.minTouchTarget,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    ...Typography.body,
    color: Colors.textPrimary,
  },
  textArea: {
    minHeight: 88,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.md,
    padding: Spacing.md,
    ...Typography.body,
    color: Colors.textPrimary,
  },
  iconInput: {
    minHeight: Layout.minTouchTarget,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  iconInnerText: {
    flex: 1,
    ...Typography.body,
    color: Colors.textPrimary,
  },
  twoCol: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  errorText: {
    ...Typography.captionBold,
    color: Colors.error,
  },
  previewCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    ...Shadows.card,
  },
  previewMeta: {
    ...Typography.captionBold,
    color: Colors.primary,
    marginBottom: 4,
  },
  previewTitle: {
    ...Typography.h2,
    color: Colors.textPrimary,
    marginBottom: 4,
  },
  previewBody: {
    ...Typography.body,
    color: Colors.textSecondary,
    marginBottom: Spacing.sm,
  },
  previewCap: {
    ...Typography.caption,
    color: Colors.textMuted,
  },
});
