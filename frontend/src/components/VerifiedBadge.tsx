import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Colors, Radii, Spacing, Typography } from '../theme/tokens';

interface VerifiedBadgeProps {
  label?: string;
}

export function VerifiedBadge({ label = 'Verified' }: VerifiedBadgeProps) {
  return (
    <View style={styles.badge}>
      <Ionicons name="checkmark-circle" size={14} color={Colors.success} />
      <Text style={styles.text}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.successSurface,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  text: {
    ...Typography.captionBold,
    color: Colors.success,
  },
});

