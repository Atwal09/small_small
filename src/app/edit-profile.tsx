import React, { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { ScreenContainer } from '../components/ScreenContainer';
import {
  IconCircleButton,
  PrimaryButton,
  SelectableChip,
} from '../components/Buttons';
import { useApp } from '../store/AppContext';
import {
  INTEREST_OPTIONS_MORE,
  INTEREST_OPTIONS_PRIMARY,
} from '../services/mockData';
import { IntentOption } from '../types/models';
import { Colors, Layout, Radii, Spacing, Typography } from '../theme/tokens';

const ALL_INTERESTS = [...INTEREST_OPTIONS_PRIMARY, ...INTEREST_OPTIONS_MORE];

export default function EditProfileScreen() {
  const { currentUser, updateCurrentUser } = useApp();

  const [firstName, setFirstName] = useState(currentUser.firstName);
  const [city, setCity] = useState(currentUser.city);
  const [bio, setBio] = useState(currentUser.bio);
  const [profession, setProfession] = useState(currentUser.profession ?? '');
  const [education, setEducation] = useState(currentUser.education ?? '');
  const [openTo, setOpenTo] = useState<IntentOption[]>(currentUser.openTo);
  const [interests, setInterests] = useState<string[]>(currentUser.interests);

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

  const handleSave = () => {
    updateCurrentUser({
      firstName: firstName.trim() || currentUser.firstName,
      city: city.trim() || currentUser.city,
      bio: bio.trim(),
      profession: profession.trim() || undefined,
      education: education.trim() || undefined,
      openTo,
      interests,
    });
    router.back();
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

      <View style={styles.field}>
        <Text style={styles.label}>First name</Text>
        <TextInput value={firstName} onChangeText={setFirstName} style={styles.input} />
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>City</Text>
        <TextInput value={city} onChangeText={setCity} style={styles.input} />
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>About me</Text>
        <TextInput
          value={bio}
          onChangeText={setBio}
          multiline
          numberOfLines={3}
          textAlignVertical="top"
          style={styles.textArea}
        />
      </View>

      <View style={styles.twoCol}>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>Profession</Text>
          <TextInput value={profession} onChangeText={setProfession} style={styles.input} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.label}>Education</Text>
          <TextInput value={education} onChangeText={setEducation} style={styles.input} />
        </View>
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
        style={{ marginTop: Spacing.md, marginBottom: Spacing.xl }}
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

