import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Colors, Spacing, Typography } from '../theme/tokens';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  wordmarkSize?: number;
}

export function BrandLogo({
  size = 'sm',
  showWordmark = true,
  wordmarkSize,
}: BrandLogoProps) {
  const boxSize = size === 'lg' ? 76 : size === 'md' ? 40 : 32;
  const bubbleSize = size === 'lg' ? 38 : size === 'md' ? 20 : 16;
  const pinSize = size === 'lg' ? 18 : size === 'md' ? 10 : 8;
  const radius = size === 'lg' ? 20 : 10;

  return (
    <View style={styles.row}>
      <View
        style={[
          styles.iconBox,
          {
            width: boxSize,
            height: boxSize,
            borderRadius: radius,
          },
        ]}
      >
        <View
          style={[
            styles.bubble,
            {
              width: bubbleSize,
              height: bubbleSize * 0.88,
              borderRadius: bubbleSize / 2,
            },
          ]}
        >
          <Ionicons name="location" size={pinSize} color={Colors.accent} />
        </View>
      </View>
      {showWordmark && (
        <Text
          style={[
            styles.wordmark,
            wordmarkSize ? { fontSize: wordmarkSize } : null,
          ]}
        >
          Affordating
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  iconBox: {
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Colors.accent,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.24,
    shadowRadius: 8,
    elevation: 4,
  },
  bubble: {
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wordmark: {
    ...Typography.h3,
    color: Colors.textPrimary,
    fontWeight: '800',
  },
});

