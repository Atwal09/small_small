import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as ImagePicker from 'expo-image-picker';
import { ScreenContainer } from '../../components/ScreenContainer';
import { OnboardingHeader } from '../../components/OnboardingHeader';
import {
  PrimaryButton,
  SecondaryButton,
  SelectableChip,
} from '../../components/Buttons';
import { DatePickerModal } from '../../components/DatePickerModal';
import {
  LocationPickerModal,
  SelectedLocation,
} from '../../components/LocationPickerModal';
import { useApp } from '../../store/AppContext';
import { NON_BINARY_SUB_IDENTITIES } from '../../services/mockData';
import { GenderOption } from '../../types/models';
import { Colors, Layout, Radii, Shadows, Spacing, Typography } from '../../theme/tokens';
import {
  INPUT_LIMITS,
  sanitizeName,
  sanitizeUsername,
  validateDob,
} from '../../utils/inputValidation';

const NON_BINARY_IDENTITIES = [
  'Non-binary',
  'Genderqueer',
  'Genderfluid',
  'Agender',
  'Bigender',
  'Trans Woman',
  'Trans Man',
  'Gay',
  'Lesbian',
  'Queer',
];

export default function OnboardingStep1() {
  const { session, currentUser, safetySettings, updateCurrentUser, uploadPhoto, logout } =
    useApp();

  const handleStep1Back = useCallback(() => {
    Alert.alert(
      'Switch account?',
      'Your session is active. Do you want to sign out and return to Sign In?',
      [
        { text: 'Stay here', style: 'cancel' },
        {
          text: 'Sign out',
          style: 'destructive',
          onPress: async () => {
            await logout();
            router.replace('/auth');
          },
        },
      ],
    );
    return true;
  }, [logout]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', handleStep1Back);
    return () => sub.remove();
  }, [handleStep1Back]);

  const [photos, setPhotos] = useState<string[]>(currentUser.photos);
  const [firstName, setFirstName] = useState(currentUser.firstName);
  const [username, setUsername] = useState(currentUser.username);
  const [dob, setDob] = useState(currentUser.dateOfBirth);
  const [city, setCity] = useState(currentUser.city || '');
  const [neighborhood, setNeighborhood] = useState(currentUser.neighborhood ?? '');
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(
    typeof currentUser.latitude === 'number' && typeof currentUser.longitude === 'number'
      ? { latitude: currentUser.latitude, longitude: currentUser.longitude }
      : null,
  );
  const [gender, setGender] = useState<GenderOption | ''>(
    currentUser.gender === 'Woman' ||
      currentUser.gender === 'Man' ||
      currentUser.gender === 'Non-binary'
      ? currentUser.gender
      : '',
  );
  const [genderIdentityLabel, setGenderIdentityLabel] = useState(
    currentUser.subGender || safetySettings.genderIdentityLabel || 'Non-binary',
  );

  const [dobModalVisible, setDobModalVisible] = useState(false);
  const [locationModalVisible, setLocationModalVisible] = useState(false);
  const [pendingAsset, setPendingAsset] = useState<{
    slotIndex: number;
    uri: string;
    base64?: string | null;
    mimeType?: string;
  } | null>(null);
  const [uploadingSlot, setUploadingSlot] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isGoogle = session?.provider === 'google';
  const dobValidation = dob.length === 10 ? validateDob(dob) : null;

  const handlePickPhoto = async (slotIndex: number, allowsEditing = false) => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert(
        'Photo Permission Required',
        'Please allow photo library access in Settings to add your photos.',
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing,
      ...(allowsEditing ? { aspect: [4, 5] as [number, number] } : {}),
      quality: 0.78,
      base64: true,
    });

    if (!result.canceled && result.assets[0]?.uri) {
      const asset = result.assets[0];
      setPendingAsset({
        slotIndex,
        uri: asset.uri,
        base64: asset.base64,
        mimeType: asset.mimeType ?? 'image/jpeg',
      });
    }
  };

  const handleConfirmPhotoDone = async () => {
    if (!pendingAsset) return;
    const { slotIndex, base64, mimeType } = pendingAsset;
    if (!base64) {
      Alert.alert(
        'Photo Read Error',
        'Could not process this image file. Please select a JPG or PNG photo.',
      );
      return;
    }
    setPendingAsset(null);
    setUploadingSlot(slotIndex);
    setError(null);
    try {
      const finalUrl = await uploadPhoto(base64, mimeType ?? 'image/jpeg');
      const next = [...photos];
      next[slotIndex] = finalUrl;
      setPhotos(next.filter((u) => typeof u === 'string' && u.length > 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload photo.');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleLocationSelected = (loc: SelectedLocation) => {
    setCity(loc.city);
    setNeighborhood(loc.neighborhood ?? '');
    if (typeof loc.latitude === 'number' && typeof loc.longitude === 'number') {
      setCoords({ latitude: loc.latitude, longitude: loc.longitude });
    }
    if (error) setError(null);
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
      setError('Please select your date of birth from the calendar (18+ required).');
      return;
    }
    if (city.trim().length < 2) {
      setError('Please select your city or detect location.');
      return;
    }
    if (!gender) {
      setError('Please select your gender to continue.');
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
        ...(gender === 'Non-binary'
          ? {
              subGender: genderIdentityLabel,
              safetySettings: {
                ...safetySettings,
                genderIdentityLabel,
              },
            }
          : { subGender: undefined }),
        onboardingStage: 2,
      });
      router.replace('/onboarding/step2');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenContainer scroll constrainFormWidth>
      <OnboardingHeader step={1} onBack={handleStep1Back} />

      <Text style={styles.title}>The essentials</Text>
      <Text style={styles.subtitle}>
        Tell people who you are. You stay in control of what’s published.
      </Text>

      {isGoogle && (
        <View style={styles.googleBanner}>
          <Ionicons name="logo-google" size={18} color={Colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={styles.googleTitle}>Google details pre-filled</Text>
            <Text style={styles.googleBody}>
              Your Google name and photo are ready. Add 1 more photo and review below.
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
            Clear face photo works best. Tap any slot below.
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
          Minimum 2 photos required ({Math.min(photos.length, 2)}/2 added)
        </Text>
      </View>

      <View style={styles.fieldGroup}>
        <View style={styles.labelRow}>
          <Text style={styles.label}>First name</Text>
          <Text style={styles.charCount}>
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
        <View style={styles.labelRow}>
          <Text style={styles.label}>Username</Text>
          <Text style={styles.charCount}>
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
          <View style={styles.labelRow}>
            <Text style={styles.label}>Date of birth</Text>
            {dobValidation?.valid && dobValidation.age !== null ? (
              <Text style={[styles.charCount, { color: Colors.success }]}>
                Age {dobValidation.age}
              </Text>
            ) : null}
          </View>
          <Pressable
            onPress={() => setDobModalVisible(true)}
            style={styles.iconInput}
          >
            <Text style={[styles.iconInnerText, !dob && { color: Colors.textMuted }]}>
              {dob || 'Select date'}
            </Text>
            <Ionicons name="calendar-outline" size={16} color={Colors.primary} />
          </Pressable>
        </View>

        <View style={{ flex: 1 }}>
          <View style={styles.labelRow}>
            <Text style={styles.label}>Location</Text>
          </View>
          <Pressable
            onPress={() => setLocationModalVisible(true)}
            style={styles.iconInput}
          >
            <Text
              numberOfLines={1}
              style={[styles.iconInnerText, !city && { color: Colors.textMuted }]}
            >
              {city || 'Choose city'}
            </Text>
            <Ionicons name="location-outline" size={16} color={Colors.primary} />
          </Pressable>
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

        {gender === 'Non-binary' ? (
          <View style={styles.nonBinaryBox}>
            <Text style={styles.nonBinaryPrompt}>
              Didn’t find a match above? Select how you identify:
            </Text>
            <View style={styles.genderRow}>
              {NON_BINARY_IDENTITIES.map((opt) => (
                <SelectableChip
                  key={opt}
                  label={opt}
                  selected={genderIdentityLabel === opt}
                  onPress={() => setGenderIdentityLabel(opt)}
                />
              ))}
            </View>
          </View>
        ) : null}
      </View>

      {error ? <Text style={styles.errorText}>{error}</Text> : null}

      <PrimaryButton
        title={isGoogle ? 'Confirm & Continue' : 'Continue'}
        onPress={handleContinue}
        loading={saving}
        disabled={uploadingSlot !== null}
        style={{ marginTop: Spacing.md, marginBottom: Spacing.xl }}
      />

      <DatePickerModal
        visible={dobModalVisible}
        mode="dob"
        initialValue={dob}
        onClose={() => setDobModalVisible(false)}
        onSelect={(formatted) => {
          setDob(formatted);
          if (error) setError(null);
        }}
      />

      <LocationPickerModal
        visible={locationModalVisible}
        currentCity={city}
        onClose={() => setLocationModalVisible(false)}
        onSelect={handleLocationSelected}
      />

      {/* Clean Photo Confirmation Sheet with "Done" instead of "Crop" */}
      <Modal
        visible={Boolean(pendingAsset)}
        transparent
        animationType="fade"
        onRequestClose={() => setPendingAsset(null)}
      >
        <View style={styles.previewBackdrop}>
          <View style={styles.previewCard}>
            <View style={styles.previewHeader}>
              <Text style={styles.previewTitle}>Preview Photo</Text>
              <Pressable
                onPress={() => {
                  const slot = pendingAsset?.slotIndex ?? 0;
                  setPendingAsset(null);
                  void handlePickPhoto(slot, true);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
              >
                <Ionicons name="crop-outline" size={16} color={Colors.primary} />
                <Text style={styles.doneLink}>Edit</Text>
              </Pressable>
            </View>
            {pendingAsset ? (
              <Image
                source={{ uri: pendingAsset.uri }}
                style={styles.previewImage}
                resizeMode="cover"
              />
            ) : null}
            <View style={styles.previewActions}>
              <SecondaryButton
                title="Choose Another"
                onPress={() => {
                  const slot = pendingAsset?.slotIndex ?? 0;
                  setPendingAsset(null);
                  void handlePickPhoto(slot);
                }}
                compact
                style={{ flex: 1 }}
              />
              <PrimaryButton
                title="Done"
                onPress={() => void handleConfirmPhotoDone()}
                compact
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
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
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 22,
    marginBottom: Spacing.xs,
  },
  label: {
    ...Typography.label,
    color: Colors.textPrimary,
  },
  charCount: {
    ...Typography.caption,
    color: Colors.textMuted,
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
    gap: 6,
  },
  iconInnerText: {
    flex: 1,
    ...Typography.body,
    color: Colors.textPrimary,
  },
  genderRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  nonBinaryBox: {
    marginTop: Spacing.sm,
    backgroundColor: Colors.surface,
    borderRadius: Radii.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  nonBinaryPrompt: {
    ...Typography.captionBold,
    color: Colors.textSecondary,
    marginBottom: Spacing.xs,
  },
  errorText: {
    ...Typography.captionBold,
    color: Colors.error,
    marginBottom: Spacing.xs,
  },
  previewBackdrop: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  previewCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.lg,
    gap: Spacing.md,
    ...Shadows.elevated,
  },
  previewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  previewTitle: {
    ...Typography.h3,
    color: Colors.textPrimary,
  },
  doneLink: {
    ...Typography.bodyMedium,
    color: Colors.primary,
  },
  previewImage: {
    width: '100%',
    height: 300,
    borderRadius: Radii.lg,
    backgroundColor: Colors.surfaceTinted,
  },
  previewActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
});
