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
import * as Location from 'expo-location';
import { ScreenContainer } from '../../components/ScreenContainer';
import { OnboardingHeader } from '../../components/OnboardingHeader';
import { PrimaryButton, SelectableChip } from '../../components/Buttons';
import { useApp } from '../../store/AppContext';
import { GenderOption } from '../../types/models';
import { Colors, Layout, Radii, Spacing, Typography } from '../../theme/tokens';
import {
  formatDobInput,
  INPUT_LIMITS,
  sanitizeCity,
  sanitizeName,
  sanitizeUsername,
  validateDob,
} from '../../utils/inputValidation';

const SAMPLE_PHOTOS = [
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=800&q=80',
  'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=800&q=80',
  'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=800&q=80',
];

export default function OnboardingStep1() {
  const { session, currentUser, updateCurrentUser, uploadPhoto } = useApp();

  const [photos, setPhotos] = useState<string[]>(currentUser.photos);
  const [firstName, setFirstName] = useState(currentUser.firstName);
  const [username, setUsername] = useState(currentUser.username);
  const [dob, setDob] = useState(currentUser.dateOfBirth);
  const [city, setCity] = useState(currentUser.city);
  const [neighborhood, setNeighborhood] = useState(currentUser.neighborhood ?? '');
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(
    typeof currentUser.latitude === 'number' && typeof currentUser.longitude === 'number'
      ? { latitude: currentUser.latitude, longitude: currentUser.longitude }
      : null,
  );
  const [detectingLoc, setDetectingLoc] = useState(false);
  const [gender, setGender] = useState<GenderOption>(currentUser.gender);
  const [uploadingSlot, setUploadingSlot] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dobValidation = dob.length === 10 ? validateDob(dob) : null;

  const isGoogle = session?.provider === 'google';

  const handlePickPhoto = async (slotIndex: number) => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        'Photo Library Permission',
        'Allow photo access in Settings to upload your photos, or add a sample photo to preview.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Use Sample Photo',
            onPress: () => {
              const next = [...photos];
              next[slotIndex] = SAMPLE_PHOTOS[slotIndex % SAMPLE_PHOTOS.length];
              setPhotos(next.filter(Boolean));
            },
          },
        ],
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [4, 5],
      quality: 0.7,
      base64: true,
    });

    if (!result.canceled && result.assets[0]?.uri) {
      const asset = result.assets[0];
      setUploadingSlot(slotIndex);
      setError(null);
      try {
        const finalUrl = asset.base64
          ? await uploadPhoto(asset.base64, asset.mimeType ?? 'image/jpeg')
          : asset.uri;
        const next = [...photos];
        next[slotIndex] = finalUrl;
        setPhotos(next.filter(Boolean));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to upload photo.');
      } finally {
        setUploadingSlot(null);
      }
    }
  };

  const handleDetectCity = async () => {
    setDetectingLoc(true);
    setError(null);
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          'Location Permission Denied',
          'Enable location permission or type your city manually below.',
        );
        return;
      }

      const pos =
        (await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        }).catch(() => null)) || (await Location.getLastKnownPositionAsync());

      if (!pos) {
        Alert.alert(
          'Location Unavailable',
          'Turn on GPS/Location on your device or enter your city below.',
        );
        return;
      }

      setCoords({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      });

      const places = await Location.reverseGeocodeAsync({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
      });
      const place = places[0];
      const detectedCity =
        place?.city || place?.subregion || place?.region || city || 'Chandigarh';
      const detectedArea = place?.district || place?.street || place?.name || '';
      setCity(sanitizeCity(detectedCity));
      if (detectedArea && detectedArea !== detectedCity) {
        setNeighborhood(detectedArea.slice(0, 40));
      }
    } catch {
      Alert.alert(
        'Location Error',
        'Could not fetch GPS coordinates. Enter your city manually.',
      );
    } finally {
      setDetectingLoc(false);
    }
  };

  const handleContinue = async () => {
    if (photos.length < 2) {
      setError('Minimum 2 photos required to continue.');
      return;
    }
    const cleanName = firstName.trim();
    if (cleanName.length < 2) {
      setError('First name must be at least 2 characters.');
      return;
    }
    const cleanUsername = sanitizeUsername(username);
    if (cleanUsername.length < 3) {
      setError('Username must be at least 3 characters (letters, numbers, _ or .).');
      return;
    }
    const dobCheck = validateDob(dob);
    if (!dobCheck.valid) {
      setError(dobCheck.error ?? 'Please enter a valid date of birth (MM/DD/YYYY).');
      return;
    }
    if (city.trim().length < 2) {
      setError('Please enter or detect your city.');
      return;
    }

    setError(null);
    setSaving(true);
    try {
      await updateCurrentUser({
        photos,
        firstName: cleanName,
        username: cleanUsername,
        dateOfBirth: dob.trim(),
        age: dobCheck.age ?? currentUser.age,
        city: city.trim(),
        ...(neighborhood ? { neighborhood } : {}),
        ...(coords ? { latitude: coords.latitude, longitude: coords.longitude } : {}),
        gender,
        onboardingStage: 2,
      });
      router.push('/onboarding/step2');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenContainer scroll constrainFormWidth>
      <OnboardingHeader step={1} onBack={() => router.replace('/auth')} />

      <Text style={styles.title}>The essentials</Text>
      <Text style={styles.subtitle}>
        Tell people who you are. You stay in control of what’s published.
      </Text>

      {isGoogle && (
        <View style={styles.googleBanner}>
          <Ionicons name="information-circle-outline" size={18} color={Colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.googleTitle}>Confirm your Google details</Text>
            <Text style={styles.googleBody}>
              We pre-filled your name and photo from Google. Review and approve before publishing.
            </Text>
          </View>
        </View>
      )}

      <View style={styles.avatarRow}>
        <Pressable onPress={() => handlePickPhoto(0)} style={styles.avatarCircle}>
          {photos[0] ? (
            <Image source={{ uri: photos[0] }} style={styles.avatarImage} />
          ) : (
            <Ionicons name="person-add-outline" size={26} color={Colors.textSecondary} />
          )}
          <View style={styles.cameraBadge}>
            <Ionicons name="camera" size={14} color={Colors.textOnPrimary} />
          </View>
        </Pressable>

        <View style={{ flex: 1 }}>
          <Text style={styles.photoHeading}>
            {photos[0] ? 'Profile photo' : 'Add a profile photo'}
          </Text>
          <Text style={styles.photoSub}>
            Clear face photo works best. Tap a slot to upload.
          </Text>
        </View>
      </View>

      <View style={styles.slotsRow}>
        {[0, 1, 2].map((slot) => {
          const uri = photos[slot];
          const isBusy = uploadingSlot === slot;
          return (
            <Pressable
              key={slot}
              onPress={() => handlePickPhoto(slot)}
              disabled={isBusy}
              style={styles.photoSlot}
            >
              {isBusy ? (
                <ActivityIndicator color={Colors.primary} />
              ) : uri ? (
                <Image source={{ uri }} style={styles.slotImage} />
              ) : (
                <Ionicons name="add" size={22} color={Colors.textSecondary} />
              )}
            </Pressable>
          );
        })}
      </View>

      <View style={styles.minPhotosRow}>
        <Ionicons name="information-circle-outline" size={14} color={Colors.primary} />
        <Text style={styles.minPhotosText}>
          Minimum 2 photos required to continue. ({photos.length}/2 added)
        </Text>
      </View>

      <View style={styles.fieldGroup}>
        <View style={styles.cityLabelRow}>
          <Text style={styles.label}>First name</Text>
          <Text style={styles.detectLink}>
            {firstName.length}/{INPUT_LIMITS.firstName}
          </Text>
        </View>
        <TextInput
          value={firstName}
          onChangeText={(t) => setFirstName(sanitizeName(t))}
          placeholder="Enter your first name"
          placeholderTextColor={Colors.textMuted}
          maxLength={INPUT_LIMITS.firstName}
          style={styles.input}
        />
      </View>

      <View style={styles.fieldGroup}>
        <View style={styles.cityLabelRow}>
          <Text style={styles.label}>Username</Text>
          <Text style={styles.detectLink}>
            {username.length}/{INPUT_LIMITS.username}
          </Text>
        </View>
        <View style={styles.prefixInput}>
          <Text style={styles.prefixAt}>@</Text>
          <TextInput
            value={username}
            onChangeText={(t) => setUsername(sanitizeUsername(t))}
            placeholder="hangout_482"
            placeholderTextColor={Colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={INPUT_LIMITS.username}
            style={styles.prefixInner}
          />
        </View>
      </View>

      <View style={styles.twoCol}>
        <View style={{ flex: 1 }}>
          <View style={styles.cityLabelRow}>
            <Text style={styles.label}>Date of birth</Text>
            {dobValidation?.valid && dobValidation.age !== null ? (
              <Text style={[styles.detectLink, { color: Colors.success }]}>
                Age {dobValidation.age}
              </Text>
            ) : null}
          </View>
          <View style={styles.iconInput}>
            <TextInput
              value={dob}
              onChangeText={(t) => setDob(formatDobInput(t))}
              placeholder="MM/DD/YYYY"
              placeholderTextColor={Colors.textMuted}
              keyboardType="number-pad"
              maxLength={INPUT_LIMITS.dob}
              style={styles.iconInner}
            />
            <Ionicons name="calendar-outline" size={16} color={Colors.textSecondary} />
          </View>
        </View>

        <View style={{ flex: 1 }}>
          <View style={styles.cityLabelRow}>
            <Text style={styles.label}>Location</Text>
            <Pressable onPress={handleDetectCity} disabled={detectingLoc}>
              <Text style={styles.detectLink}>
                {detectingLoc ? 'Locating...' : coords ? 'GPS ✓ Update' : 'Detect GPS'}
              </Text>
            </Pressable>
          </View>
          <TextInput
            value={city}
            onChangeText={(t) => setCity(sanitizeCity(t))}
            placeholder="Your city"
            placeholderTextColor={Colors.textMuted}
            maxLength={INPUT_LIMITS.city}
            style={styles.input}
          />
        </View>
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.label}>Gender</Text>
        <View style={styles.genderRow}>
          {(['Woman', 'Man', 'Non-binary'] as GenderOption[]).map((g) => (
            <SelectableChip
              key={g}
              label={g}
              selected={gender === g}
              onPress={() => setGender(g)}
            />
          ))}
        </View>
      </View>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <PrimaryButton
        title={isGoogle ? 'Confirm & Continue' : 'Continue'}
        onPress={handleContinue}
        loading={saving}
        disabled={uploadingSlot !== null}
        style={{ marginTop: Spacing.md, marginBottom: Spacing.xl }}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  title: {
    ...Typography.h1,
    color: Colors.textPrimary,
    marginBottom: Spacing.xxs,
  },
  subtitle: {
    ...Typography.body,
    color: Colors.textSecondary,
    marginBottom: Spacing.md,
  },
  googleBanner: {
    flexDirection: 'row',
    gap: Spacing.sm,
    backgroundColor: Colors.surfaceTinted,
    borderRadius: Radii.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  googleTitle: {
    ...Typography.label,
    color: Colors.textPrimary,
    marginBottom: 2,
  },
  googleBody: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  avatarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    marginBottom: Spacing.md,
  },
  avatarCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: Colors.surfaceTinted,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
    borderRadius: 36,
  },
  cameraBadge: {
    position: 'absolute',
    right: -2,
    top: -2,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: Colors.background,
  },
  photoHeading: {
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
  },
  photoSub: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  slotsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.xs,
  },
  photoSlot: {
    flex: 1,
    aspectRatio: 1,
    borderRadius: Radii.lg,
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
  minPhotosRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: Spacing.lg,
  },
  minPhotosText: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  fieldGroup: {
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
  prefixInput: {
    minHeight: Layout.minTouchTarget,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  prefixAt: {
    ...Typography.bodyMedium,
    color: Colors.textSecondary,
  },
  prefixInner: {
    flex: 1,
    ...Typography.body,
    color: Colors.textPrimary,
  },
  twoCol: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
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
    justifyContent: 'space-between',
  },
  iconInner: {
    flex: 1,
    ...Typography.body,
    color: Colors.textPrimary,
  },
  cityLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  detectLink: {
    ...Typography.captionBold,
    color: Colors.primary,
    marginBottom: Spacing.xs,
  },
  genderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  errorText: {
    ...Typography.captionBold,
    color: Colors.error,
    marginBottom: Spacing.xs,
  },
});
