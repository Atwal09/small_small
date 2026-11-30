import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { ScreenContainer } from '../components/ScreenContainer';
import { IconCircleButton, PrimaryButton, SelectableChip } from '../components/Buttons';
import { useApp } from '../store/AppContext';
import { HangoutCategory } from '../types/models';
import { Colors, Layout, Radii, Shadows, Spacing, Typography } from '../theme/tokens';
import { formatDobInput, INPUT_LIMITS, sanitizeLimitedText } from '../utils/inputValidation';

const HANGOUT_CATS: Exclude<HangoutCategory, 'All plans'>[] = [
  'Food & Coffee',
  'Walks & Outdoors',
  'Arts & Culture',
  'Games & Social',
];

export default function CreateHangoutScreen() {
  const { currentUser, createHangout, uploadPhoto } = useApp();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [dateLabel, setDateLabel] = useState('11/28/2026');
  const [timeLabel, setTimeLabel] = useState('05:30 PM');
  const [category, setCategory] =
    useState<Exclude<HangoutCategory, 'All plans'>>('Walks & Outdoors');
  const [maxPeople, setMaxPeople] = useState(4);
  const [coverImageUrl, setCoverImageUrl] = useState<string | undefined>(undefined);
  const [previewMode, setPreviewMode] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [detectingLoc, setDetectingLoc] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleUseCurrentLocation = async () => {
    setDetectingLoc(true);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) return;
      const pos =
        (await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        }).catch(() => null)) || (await Location.getLastKnownPositionAsync());
      if (!pos) return;
      const places = await Location.reverseGeocodeAsync({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      });
      const p = places[0];
      const label = [p?.name || p?.street, p?.district || p?.city]
        .filter(Boolean)
        .join(', ');
      if (label) {
        setLocation(sanitizeLimitedText(label, INPUT_LIMITS.hangoutLocation));
      }
    } finally {
      setDetectingLoc(false);
    }
  };

  const handlePickCover = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [16, 9],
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

  const handlePublish = async () => {
    if (!title.trim() || !description.trim() || !location.trim()) {
      setError('Please add a title, description, and location.');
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
              onChangeText={(t) => setTitle(sanitizeLimitedText(t, INPUT_LIMITS.hangoutTitle))}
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
              placeholder="Heading to Sukhna Lake promenade around sunset for a brisk 4 km walk and lemon soda after."
              placeholderTextColor={Colors.textMuted}
              multiline
              numberOfLines={3}
              maxLength={INPUT_LIMITS.hangoutDescription}
              textAlignVertical="top"
              style={styles.textArea}
            />
          </View>

          <View style={styles.field}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={styles.label}>Location</Text>
              <Pressable onPress={handleUseCurrentLocation} disabled={detectingLoc}>
                <Text style={[styles.previewText, { fontSize: 12, marginBottom: Spacing.xs }]}>
                  {detectingLoc ? 'Locating...' : 'Use my GPS'}
                </Text>
              </Pressable>
            </View>
            <View style={styles.iconInput}>
              <Ionicons name="location-outline" size={18} color={Colors.primary} />
              <TextInput
                value={location}
                onChangeText={(t) =>
                  setLocation(sanitizeLimitedText(t, INPUT_LIMITS.hangoutLocation))
                }
                placeholder="Sukhna Lake, Sector 1"
                placeholderTextColor={Colors.textMuted}
                maxLength={INPUT_LIMITS.hangoutLocation}
                style={styles.iconInner}
              />
            </View>
          </View>

          <View style={styles.twoCol}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Date</Text>
              <View style={styles.iconInput}>
                <TextInput
                  value={dateLabel}
                  onChangeText={(t) => setDateLabel(formatDobInput(t))}
                  placeholder="MM/DD/YYYY"
                  keyboardType="number-pad"
                  maxLength={INPUT_LIMITS.hangoutDate}
                  style={styles.iconInner}
                />
                <Ionicons
                  name="calendar-outline"
                  size={16}
                  color={Colors.textSecondary}
                />
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Time</Text>
              <View style={styles.iconInput}>
                <TextInput
                  value={timeLabel}
                  onChangeText={(t) =>
                    setTimeLabel(sanitizeLimitedText(t, INPUT_LIMITS.hangoutTime))
                  }
                  placeholder="05:30 PM"
                  maxLength={INPUT_LIMITS.hangoutTime}
                  style={styles.iconInner}
                />
                <Ionicons
                  name="time-outline"
                  size={16}
                  color={Colors.textSecondary}
                />
              </View>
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
    ...Typography.captionBold,
    color: Colors.primary,
  },
  coverPreview: {
    width: '100%',
    height: '100%',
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
  iconInner: {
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
  previewCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    gap: Spacing.xs,
    ...Shadows.card,
  },
  previewMeta: {
    ...Typography.captionBold,
    color: Colors.primary,
  },
  previewTitle: {
    ...Typography.h2,
    color: Colors.textPrimary,
  },
  previewBody: {
    ...Typography.body,
    color: Colors.textSecondary,
  },
  previewCap: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: Spacing.xs,
  },
  errorText: {
    ...Typography.captionBold,
    color: Colors.error,
  },
});
