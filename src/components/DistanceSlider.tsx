import React, { useState } from 'react';
import { GestureResponderEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import { Colors, Radii, Spacing, Typography } from '../theme/tokens';

interface DistanceSliderProps {
  value: number;
  min?: number;
  max?: number;
  onChange: (km: number) => void;
}

export function DistanceSlider({
  value,
  min = 1,
  max = 200,
  onChange,
}: DistanceSliderProps) {
  const [trackWidth, setTrackWidth] = useState(260);

  const clamped = Math.max(min, Math.min(max, value));
  const ratio = (clamped - min) / Math.max(1, max - min);

  const updateFromX = (evt: GestureResponderEvent) => {
    const x = evt.nativeEvent.locationX;
    const width = Math.max(1, trackWidth);
    const nextRatio = Math.max(0, Math.min(1, x / width));
    onChange(Math.round(min + nextRatio * Math.max(1, max - min)));
  };

  return (
    <View>
      <View
        onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={updateFromX}
        onResponderMove={updateFromX}
        style={styles.trackTouchArea}
      >
        <View pointerEvents="none" style={styles.trackBg}>
          <View style={[styles.trackFill, { width: `${ratio * 100}%` }]} />
        </View>
        <View
          pointerEvents="none"
          style={[styles.thumb, { left: `${ratio * 100}%` }]}
        />
      </View>

      <View style={styles.ticksRow}>
        {[1, 25, 50, 100, 200].map((km) => (
          <Pressable key={km} onPress={() => onChange(km)} hitSlop={6}>
            <Text style={[styles.tickText, clamped === km && styles.tickTextActive]}>
              {km} km
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  trackTouchArea: {
    height: 36,
    justifyContent: 'center',
    position: 'relative',
  },
  trackBg: {
    height: 6,
    borderRadius: Radii.pill,
    backgroundColor: Colors.surfaceTinted,
    overflow: 'hidden',
  },
  trackFill: {
    height: '100%',
    backgroundColor: Colors.primary,
    borderRadius: Radii.pill,
  },
  thumb: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderRadius: 11,
    marginLeft: -11,
    backgroundColor: Colors.surface,
    borderWidth: 3,
    borderColor: Colors.primary,
  },
  ticksRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: Spacing.xxs,
  },
  tickText: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  tickTextActive: {
    ...Typography.captionBold,
    color: Colors.primary,
  },
});
