import React, { useEffect, useState } from 'react';
import {
  Alert,
  BackHandler,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScreenContainer } from '../../components/ScreenContainer';
import { OnboardingHeader } from '../../components/OnboardingHeader';
import { PrimaryButton, SelectableChip } from '../../components/Buttons';
import { HeightPickerModal } from '../../components/WheelPickerModal';
import { useApp } from '../../store/AppContext';
import {
  DIETARY_OPTIONS,
  INTEREST_OPTIONS_MORE,
  INTEREST_OPTIONS_PRIMARY,
  NON_BINARY_SUB_IDENTITIES,
} from '../../services/mockData';
import { GenderPreference, IntentOption } from '../../types/models';
import { Colors, Layout, Radii, Spacing, Typography } from '../../theme/tokens';
import { INPUT_LIMITS, sanitizeLimitedText } from '../../utils/inputValidation';

const GENDER_PREF_OPTIONS: { label: string; value: GenderPreference }[] = [
  { label: 'Female', value: 'Women' },
  { label: 'Male', value: 'Men' },
  { label: 'Non-binary', value: 'Non-binary' },
  { label: 'Everyone', value: 'Everyone' },
];

export default function OnboardingStep2() {
  const { currentUser, safetySettings, updateCurrentUser, setOnboardingStage } =
    useApp();

  const [bio, setBio] = useState(currentUser.bio || '');
  const [openTo, setOpenTo] = useState<IntentOption[]>(currentUser.openTo || []);
  const [genderPreference, setGenderPreference] = useState<GenderPreference | ''>(
    safetySettings.genderPreference && safetySettings.genderPreference !== 'Everyone'
      ? safetySettings.genderPreference
      : '',
  );
  const [interests, setInterests] = useState<string[]>(currentUser.interests || []);
  const [showMoreInterests, setShowMoreInterests] = useState(false);
  const [profession, setProfession] = useState(currentUser.profession ?? '');
  const [education, setEducation] = useState(currentUser.education ?? '');
  const [height, setHeight] = useState(currentUser.height ?? '');
  const [heightModalVisible, setHeightModalVisible] = useState(false);
  const [dietary, setDietary] = useState(currentUser.dietary ?? '');
  const [dietaryOpen, setDietaryOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      router.replace('/onboarding/step1');
      return true;
    });
    return () => sub.remove();
  }, []);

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

  const [showMeIdentities, setShowMeIdentities] = useState<string[]>(
    safetySettings.showMeIdentities || [],
  );
  const [formError, setFormError] = useState<string | null>(null);

  const toggleSubIdentity = (label: string) => {
    setShowMeIdentities((prev) =>
      prev.includes(label) ? prev.filter((i) => i !== label) : [...prev, label],
    );
  };

  const goToStep3 = async () => {
    const trimmedBio = bio.trim();
    if (trimmedBio.length < 8) {
      setFormError('Please write a short bio (at least 8 characters).');
      return;
    }
    if (openTo.length === 0) {
      setFormError('Please select at least one option under "Open to".');
      return;
    }
    if (!genderPreference) {
      setFormError('Please select who you are looking to match with.');
      return;
    }
    if (!height.trim()) {
      setFormError('Please select your height.');
      return;
    }

    setFormError(null);
    setSaving(true);
    try {
      const preferredIntent = openTo.length === 1 ? openTo[0] : 'All';
      await updateCurrentUser({
        bio: trimmedBio,
        openTo,
        interests,
        profession: profession.trim() || undefined,
        education: education.trim() || undefined,
        height: height.trim(),
        dietary: dietary || undefined,
        safetySettings: {
          ...safetySettings,
          genderPreference,
          showMeIdentities:
            genderPreference === 'Non-binary' ? showMeIdentities : [],
          intentPreference: preferredIntent,
        },
        onboardingStage: 3,
      });
      router.replace('/onboarding/step3');
    } catch (err) {
      Alert.alert(
        'Save Failed',
        err instanceof Error ? err.message : 'Unable to save step 2.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScreenContainer scroll constrainFormWidth>
      <OnboardingHeader
        step={2}
        onBack={() => router.replace('/onboarding/step1')}
      />

      <Text style={styles.title}>Your vibe & plans</Text>
      <Text style={styles.subtitle}>
        Complete your bio, intent, match preference, and height so Discover matches you accurately.
      </Text>

      <View style={styles.sectionHeader}>
        <Text style={styles.label}>Short bio *</Text>
        <Text style={styles.optionalTag}>
          {bio.length}/{INPUT_LIMITS.bio} · Required
        </Text>
      </View>
      <TextInput
        value={bio}
        onChangeText={(t) => setBio(sanitizeLimitedText(t, INPUT_LIMITS.bio))}
        placeholder="Share a little about yourself and your weekend plans..."
        placeholderTextColor={Colors.textMuted}
        multiline
        numberOfLines={3}
        maxLength={INPUT_LIMITS.bio}
        style={styles.textArea}
        textAlignVertical="top"
      />

      <Text style={[styles.label, { marginTop: Spacing.md }]}>Open to *</Text>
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

      <Text style={[styles.label, { marginTop: Spacing.md }]}>
        Looking for a match *
      </Text>
      <View style={styles.chipsWrap}>
        {GENDER_PREF_OPTIONS.map((opt) => (
          <SelectableChip
            key={opt.value}
            label={opt.label}
            selected={genderPreference === opt.value}
            onPress={() =>
              setGenderPreference((prev) => (prev === opt.value ? '' : opt.value))
            }
          />
        ))}
      </View>

      {genderPreference === 'Non-binary' ? (
        <View style={styles.moreDrawer}>
          <Text style={[styles.optionalTag, { width: '100%' }]}>
            Non-binary identities to include (optional):
          </Text>
          {NON_BINARY_SUB_IDENTITIES.map((ident) => (
            <SelectableChip
              key={ident}
              label={ident}
              selected={showMeIdentities.includes(ident)}
              onPress={() => toggleSubIdentity(ident)}
            />
          ))}
        </View>
      ) : null}

      <View style={[styles.sectionHeader, { marginTop: Spacing.lg }]}>
        <Text style={styles.label}>Interests & hobbies</Text>
        <Text style={styles.optionalTag}>Pick up to 5 ({interests.length}/5)</Text>
      </View>
      <View style={styles.chipsWrap}>
        {INTEREST_OPTIONS_PRIMARY.map((item) => (
          <SelectableChip
            key={item}
            label={item}
            selected={interests.includes(item)}
            onPress={() => toggleInterest(item)}
          />
        ))}
      </View>

      <Pressable
        onPress={() => setShowMoreInterests((v) => !v)}
        style={styles.morePill}
      >
        <Text style={styles.moreText}>
          {showMoreInterests ? 'Hide more' : 'More interests'}
        </Text>
        <Ionicons
          name={showMoreInterests ? 'chevron-up' : 'chevron-down'}
          size={14}
          color={Colors.primary}
        />
      </Pressable>

      {showMoreInterests && (
        <View style={styles.moreDrawer}>
          {INTEREST_OPTIONS_MORE.map((item) => (
            <SelectableChip
              key={item}
              label={item}
              selected={interests.includes(item)}
              onPress={() => toggleInterest(item)}
            />
          ))}
        </View>
      )}

      <View style={[styles.twoCol, { marginTop: Spacing.lg }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>Profession (Opt.)</Text>
          <TextInput
            value={profession}
            onChangeText={(t) =>
              setProfession(sanitizeLimitedText(t, INPUT_LIMITS.profession))
            }
            placeholder="e.g. Designer"
            placeholderTextColor={Colors.textMuted}
            maxLength={INPUT_LIMITS.profession}
            style={styles.input}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>Education (Opt.)</Text>
          <TextInput
            value={education}
            onChangeText={(t) =>
              setEducation(sanitizeLimitedText(t, INPUT_LIMITS.education))
            }
            placeholder="e.g. University"
            placeholderTextColor={Colors.textMuted}
            maxLength={INPUT_LIMITS.education}
            style={styles.input}
          />
        </View>
      </View>

      <View style={styles.twoCol}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>Height *</Text>
          <Pressable
            onPress={() => setHeightModalVisible(true)}
            style={styles.dropdown}
          >
            <Text
              style={[styles.dropdownText, !height && { color: Colors.textMuted }]}
              numberOfLines={1}
            >
              {height || 'Select ft & in'}
            </Text>
            <Ionicons name="resize-outline" size={16} color={Colors.primary} />
          </Pressable>
        </View>

        <View style={{ flex: 1 }}>
          <Text style={styles.label}>Dietary (Opt.)</Text>
          <Pressable
            onPress={() => setDietaryOpen((v) => !v)}
            style={styles.dropdown}
          >
            <Text
              style={[styles.dropdownText, !dietary && { color: Colors.textMuted }]}
              numberOfLines={1}
            >
              {dietary || 'Select'}
            </Text>
            <Ionicons name="chevron-down" size={16} color={Colors.textSecondary} />
          </Pressable>
        </View>
      </View>

      {dietaryOpen && (
        <View style={styles.dietaryOptions}>
          {DIETARY_OPTIONS.map((opt) => (
            <SelectableChip
              key={opt}
              label={opt}
              selected={dietary === opt}
              onPress={() => {
                setDietary(opt);
                setDietaryOpen(false);
              }}
            />
          ))}
        </View>
      )}

      {formError ? (
        <Text style={{ color: Colors.error, fontSize: 13, fontWeight: '600', marginTop: Spacing.sm }}>
          {formError}
        </Text>
      ) : null}

      <PrimaryButton
        title="Continue"
        onPress={() => void goToStep3()}
        loading={saving}
        style={{ marginTop: Spacing.lg, marginBottom: Spacing.xl }}
      />

      <HeightPickerModal
        visible={heightModalVisible}
        initialValue={height}
        onClose={() => setHeightModalVisible(false)}
        onSelect={setHeight}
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
    marginBottom: Spacing.lg,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    ...Typography.label,
    color: Colors.textPrimary,
    marginBottom: Spacing.xs,
  },
  optionalTag: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginBottom: Spacing.xs,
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
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  morePill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.surfaceTinted,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: Radii.pill,
    marginTop: Spacing.sm,
  },
  moreText: {
    ...Typography.label,
    color: Colors.primary,
  },
  moreDrawer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
    marginTop: Spacing.sm,
    paddingLeft: Spacing.sm,
    borderLeftWidth: 2,
    borderLeftColor: Colors.border,
  },
  twoCol: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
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
  dropdown: {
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
  dropdownText: {
    ...Typography.body,
    color: Colors.textPrimary,
    flex: 1,
  },
  dietaryOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
    marginBottom: Spacing.sm,
  },
});
