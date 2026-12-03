import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  ViewStyle,
} from 'react-native';
import { Colors, Layout, Radii, Shadows, Spacing, Typography } from '../theme/tokens';

interface ButtonProps {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  leftIcon?: React.ReactNode;
  style?: ViewStyle;
  compact?: boolean;
}

export function PrimaryButton({
  title,
  onPress,
  disabled = false,
  loading = false,
  leftIcon,
  style,
  compact = false,
}: ButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.basePill,
        compact && styles.compactPill,
        {
          backgroundColor: disabled
            ? Colors.disabled
            : pressed
              ? Colors.primaryPressed
              : Colors.primary,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={Colors.textOnPrimary} />
      ) : (
        <View style={styles.row}>
          {leftIcon}
          <Text
            style={styles.primaryText}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.82}
          >
            {title}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export function SecondaryButton({
  title,
  onPress,
  disabled = false,
  leftIcon,
  style,
  compact = false,
}: ButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.basePill,
        compact && styles.compactPill,
        styles.secondaryPill,
        pressed && { backgroundColor: Colors.borderSubtle },
        disabled && { opacity: 0.5 },
        style,
      ]}
    >
      <View style={styles.row}>
        {leftIcon}
        <Text
          style={styles.secondaryText}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.82}
        >
          {title}
        </Text>
      </View>
    </Pressable>
  );
}

export function TintedButton({
  title,
  onPress,
  disabled = false,
  leftIcon,
  style,
  compact = false,
}: ButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.basePill,
        compact && styles.compactPill,
        styles.tintedPill,
        pressed && { opacity: 0.85 },
        disabled && { opacity: 0.5 },
        style,
      ]}
    >
      <View style={styles.row}>
        {leftIcon}
        <Text
          style={styles.tintedText}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.82}
        >
          {title}
        </Text>
      </View>
    </Pressable>
  );
}

interface IconCircleButtonProps {
  icon: React.ReactNode;
  onPress: () => void;
  accessibilityLabel: string;
  size?: number;
  backgroundColor?: string;
  bordered?: boolean;
  elevated?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}

export function IconCircleButton({
  icon,
  onPress,
  accessibilityLabel,
  size = 44,
  backgroundColor = Colors.surface,
  bordered = true,
  elevated = false,
  disabled = false,
  style,
}: IconCircleButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: bordered ? 1 : 0,
          borderColor: Colors.border,
          opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
        },
        elevated && Shadows.card,
        style,
      ]}
    >
      {icon}
    </Pressable>
  );
}

interface SelectableChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  tintedWhenInactive?: boolean;
}

export function SelectableChip({
  label,
  selected,
  onPress,
  tintedWhenInactive = false,
}: SelectableChipProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.chip,
        selected
          ? styles.chipSelected
          : tintedWhenInactive
            ? styles.chipTinted
            : styles.chipUnselected,
        pressed && { opacity: 0.85 },
      ]}
    >
      <Text
        style={[
          styles.chipText,
          selected ? styles.chipTextSelected : styles.chipTextUnselected,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  basePill: {
    minHeight: Layout.minTouchTarget,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactPill: {
    minHeight: 40,
    paddingHorizontal: Spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
  },
  primaryText: {
    ...Typography.bodyMedium,
    color: Colors.textOnPrimary,
  },
  secondaryPill: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  secondaryText: {
    ...Typography.bodyMedium,
    color: Colors.textPrimary,
  },
  tintedPill: {
    backgroundColor: Colors.surfaceTinted,
  },
  tintedText: {
    ...Typography.bodyMedium,
    color: Colors.primary,
  },
  chip: {
    minHeight: 38,
    borderRadius: Radii.pill,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  chipSelected: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  chipUnselected: {
    backgroundColor: Colors.surface,
    borderColor: Colors.border,
  },
  chipTinted: {
    backgroundColor: Colors.surfaceTinted,
    borderColor: Colors.surfaceTinted,
  },
  chipText: {
    ...Typography.label,
  },
  chipTextSelected: {
    color: Colors.textOnPrimary,
  },
  chipTextUnselected: {
    color: Colors.textPrimary,
  },
});

