import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Colors, Radii, Spacing, Typography } from '../theme/tokens';
import { IconCircleButton } from './Buttons';

interface OnboardingHeaderProps {
  step: 1 | 2 | 3;
  totalSteps?: number;
  onBack: () => void;
  rightLabel?: string;
  onRightPress?: () => void;
}

export function OnboardingHeader({
  step,
  totalSteps = 3,
  onBack,
  rightLabel,
  onRightPress,
}: OnboardingHeaderProps) {
  const progressPct = Math.min(100, Math.round((step / totalSteps) * 100));

  return (
    <View style={styles.container}>
      <View style={styles.topRow}>
        <IconCircleButton
          icon={<Ionicons name="arrow-back" size={20} color={Colors.textPrimary} />}
          onPress={onBack}
          accessibilityLabel="Go back"
        />
        {rightLabel && onRightPress ? (
          <Pressable onPress={onRightPress} hitSlop={10}>
            <Text style={styles.rightLink}>{rightLabel}</Text>
          </Pressable>
        ) : (
          <View style={styles.spacer} />
        )}
      </View>

      <Text style={styles.stepLabel}>
        Step {step} of {totalSteps}
      </Text>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${progressPct}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingTop: Spacing.xs,
    paddingBottom: Spacing.md,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.sm,
  },
  rightLink: {
    ...Typography.label,
    color: Colors.primary,
  },
  spacer: {
    width: 44,
  },
  stepLabel: {
    ...Typography.captionBold,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginBottom: Spacing.xs,
  },
  progressTrack: {
    height: 4,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surfaceTinted,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: Colors.primary,
    borderRadius: Radii.pill,
  },
});

