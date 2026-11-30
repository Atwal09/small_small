import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import { ScreenContainer } from '../components/ScreenContainer';
import {
  IconCircleButton,
  PrimaryButton,
  SelectableChip,
} from '../components/Buttons';
import { HeightPickerModal } from '../components/WheelPickerModal';
import {
  LocationPickerModal,
  SelectedLocation,
} from '../components/LocationPickerModal';
import { useApp } from '../store/AppContext';
import {
  INTEREST_OPTIONS_MORE,
  INTEREST_OPTIONS_PRIMARY,
} from '../services/mockData';
import { IntentOption } from '../types/models';
import { Colors, Layout, Radii, Spacing, Typography } from '../theme/tokens';
import {
  INPUT_LIMITS,
  sanitizeLimitedText,
  sanitizeName,
} from '../utils/inputValidation';

const ALL_INTERESTS = [...INTEREST_OPTIONS_PRIMARY, ...INTEREST_OPTIONS_MORE];

export default function EditProfileScreen() {
  const { currentUser, updateCurrentUser, uploadPhoto } = useApp();

  const [photos, setPhotos] = useState<string[]>(currentUser.photos);
  const [firstName, setFirstName] = useState(currentUser.firstName);
  const [city, setCity] = useState(currentUser.city);
  const [bio, setBio] = useState(currentUser.bio);
  const [profession, setProfession] = useState(currentUser.profession ?? '');
  const [education, setEducation] = useState(currentUser.education ?? '');
  const [height, setHeight] = useState(currentUser.height ?? '');
  const [openTo, setOpenTo] = useState<IntentOption[]>(currentUser.openTo);
  const [interests, setInterests] = useState<string[]>(currentUser.interests);
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [heightModalVisible, setHeightModalVisible] = useState(false);
  const [locationModalVisible, setLocationModalVisible] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const handlePickPhoto = async (slotIndex: number) => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        'Permission Required',
        'Please allow photo library access in Settings to update your photos.',
      );
      return;
    }

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: false,
      quality: 0.72,
      base64: true,
    });

    if (!res.canceled && res.assets[0]?.uri) {
      const asset = res.assets[0];
      setUploadingSlot(slotIndex);
      try {
        const hosted = asset.base64
          ? await uploadPhoto(asset.base64, asset.mimeType ?? 'image/jpeg')
          : asset.uri;
        const next = [...photos];
        next[slotIndex] = hosted;
        setPhotos(next.filter(Boolean));
      } catch (err) {
        Alert.alert(
          'Upload Failed',
          err instanceof Error ? err.message : 'Unable to upload photo.',
        );
      } finally {
        setUploadingSlot(null);
      }
    }
  };

  const removePhoto = (index: number) => {
    if (photos.length <= 2) {
      Alert.alert('Minimum 2 Photos', 'Your profile requires at least 2 photos.');
      return;
    }
    setPhotos((prev) => prev.filter((_, i) => i !== index));
  };

  const toggleIntent = (intent: IntentOption) => {
    setOpenTo((prev) =>
      prev.includes(intent) ? prev.filter((i) => i !== intent) : [...prev, intent],
    );
  };

  const toggleInterest = (item: string) => {
    setInterests((prev) => {
      if (prev.includes(item)) return prev.filter((i) => i !== item);
      if (prev.length >= 5) return prev;
      return [...prev, item];
    });
  };

  const handleSave = async () => {
    if (photos.length < 2) {
      Alert.alert('Minimum 2 Photos', 'Please keep at least 2 profile photos.');
      return;
    }
    setSaving(true);
    try {
      await updateCurrentUser({
        photos,
        firstName: firstName.trim() || currentUser.firstName,
        city: city.trim() || currentUser.city,
        ...(coords ? { latitude: coords.latitude, longitude: coords.longitude } : {}),
        bio: bio.trim(),
        profession: profession.trim() || undefined,
        education: education.trim() || undefined,
        height: height.trim() || undefined,
        openTo,
        interests,
      });
      router.back();
    } catch (err) {
      Alert.alert(
        'Save Failed',
        err instanceof Error ? err.message : 'Could not update profile.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenContainer scroll edges={['top', 'bottom']} constrainFormWidth>
      <View style={styles.topBar}>
        <IconCircleButton
          icon={<Ionicons name="arrow-back" size={20} color={Colors.textPrimary} />}
          onPress={() => router.back()}
          accessibilityLabel="Back"
          size={40}
        />
        <Text style={styles.title}>Edit Profile</Text>
        <View style={{ width: 40 }} />
      </View>

      <Text style={styles.label}>Photos (min 2)</Text>
      <View style={styles.slotsRow}>
        {[0, 1, 2, 3].map((slot) => {
          const uri = photos[slot];
          const isBusy = uploadingSlot === slot;
          return (
            <Pressable
              key={slot}
              onPress={() => handlePickPhoto(slot)}
              onLongPress={() => uri && removePhoto(slot)}
              style={styles.photoSlot}
            >
              {isBusy ? (
                <ActivityIndicator color={Colors.primary} />
              ) : uri ? (
                <Image source={{ uri }} style={styles.slotImage} />
              ) : (
                <Ionicons name="add" size={20} color={Colors.textSecondary} />
              )}
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.photoHint}>Tap to add/replace · Long-press to remove</Text>

      <View style={styles.field}>
        <Text style={styles.label}>First name</Text>
        <TextInput
          value={firstName}
          onChangeText={(t) => setFirstName(sanitizeName(t))}
          maxLength={INPUT_LIMITS.firstName}
          style={styles.input}
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>City</Text>
        <Pressable
          onPress={() => setLocationModalVisible(true)}
          style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
        >
          <Text style={{ ...Typography.body, color: Colors.textPrimary }}>
            {city || 'Choose city'}
          </Text>
          <Ionicons name="location-outline" size={16} color={Colors.primary} />
        </Pressable>
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>
          About me ({bio.length}/{INPUT_LIMITS.bio})
        </Text>
        <TextInput
          value={bio}
          onChangeText={(t) => setBio(sanitizeLimitedText(t, INPUT_LIMITS.bio))}
          multiline
          numberOfLines={3}
          maxLength={INPUT_LIMITS.bio}
          textAlignVertical="top"
          style={styles.textArea}
        />
      </View>

      <View style={styles.twoCol}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>Profession</Text>
          <TextInput
            value={profession}
            onChangeText={(t) => setProfession(sanitizeLimitedText(t, INPUT_LIMITS.profession))}
            maxLength={INPUT_LIMITS.profession}
            style={styles.input}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>Education</Text>
          <TextInput
            value={education}
            onChangeText={(t) => setEducation(sanitizeLimitedText(t, INPUT_LIMITS.education))}
            maxLength={INPUT_LIMITS.education}
            style={styles.input}
          />
        </View>
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Height</Text>
        <Pressable
          onPress={() => setHeightModalVisible(true)}
          style={[styles.input, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
        >
          <Text style={{ ...Typography.body, color: height ? Colors.textPrimary : Colors.textMuted }}>
            {height || 'Select ft & in'}
          </Text>
          <Ionicons name="resize-outline" size={16} color={Colors.primary} />
        </Pressable>
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Open to</Text>
        <View style={styles.chipsWrap}>
          {(['Dating', 'New friends', 'Activity buddies'] as IntentOption[]).map((item) => (
            <SelectableChip
              key={item}
              label={item}
              selected={openTo.includes(item)}
              onPress={() => toggleIntent(item)}
            />
          ))}
        </View>
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Interests (up to 5)</Text>
        <View style={styles.chipsWrap}>
          {ALL_INTERESTS.map((item) => (
            <SelectableChip
              key={item}
              label={item}
              selected={interests.includes(item)}
              onPress={() => toggleInterest(item)}
            />
          ))}
        </View>
      </View>

      <PrimaryButton
        title="Save Changes"
        onPress={handleSave}
        loading={saving}
        disabled={uploadingSlot !== null}
        style={{ marginTop: Spacing.md, marginBottom: Spacing.xl }}
      />

      <HeightPickerModal
        visible={heightModalVisible}
        initialValue={height}
        onClose={() => setHeightModalVisible(false)}
        onSelect={setHeight}
      />

      <LocationPickerModal
        visible={locationModalVisible}
        currentCity={city}
        onClose={() => setLocationModalVisible(false)}
        onSelect={(loc: SelectedLocation) => {
          setCity(loc.city);
          if (typeof loc.latitude === 'number' && typeof loc.longitude === 'number') {
            setCoords({ latitude: loc.latitude, longitude: loc.longitude });
          }
        }}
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
    marginBottom: Spacing.sm,
  },
  title: {
    ...Typography.h2,
    color: Colors.textPrimary,
  },
  slotsRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
    marginBottom: 4,
  },
  photoSlot: {
    flex: 1,
    aspectRatio: 0.9,
    borderRadius: Radii.md,
    backgroundColor: Colors.surfaceTinted,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  slotImage: {
    width: '100%',
    height: '100%',
  },
  photoHint: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginBottom: Spacing.md,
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
});
