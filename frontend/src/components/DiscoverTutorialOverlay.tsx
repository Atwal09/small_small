import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { PrimaryButton } from './Buttons';
import { Colors, Radii, Shadows, Spacing, Typography } from '../theme/tokens';

interface DiscoverTutorialOverlayProps {
  visible: boolean;
  onFinish: () => void;
}

const STEPS = [
  {
    key: 'right',
    title: 'Swipe Right to Like',
    body: 'Drag or flick a card right when someone catches your eye. Mutual likes unlock unlimited chat.',
    badge: 'LIKE ♥',
    badgeColor: '#10B981',
    icon: 'heart' as const,
  },
  {
    key: 'left',
    title: 'Swipe Left to Skip',
    body: 'Not quite the vibe? Glide left to pass—you can always tap Rewind below if you change your mind.',
    badge: 'SKIP ✕',
    badgeColor: '#EF4444',
    icon: 'close' as const,
  },
  {
    key: 'up',
    title: 'Swipe Up for Full Profile',
    body: 'Flick upward from anywhere on the card to open their full bio, prompts, interests, and extra photos.',
    badge: '↑ DETAILS',
    badgeColor: Colors.primary,
    icon: 'arrow-up' as const,
  },
  {
    key: 'double_tap',
    title: 'Double Tap to Like Instantly',
    body: 'Double-tap any card for a heart burst! You can also touch & hold cards to feel them respond.',
    badge: '♥♥ INSTANT LIKE',
    badgeColor: Colors.accent,
    icon: 'sparkles' as const,
  },
];

export function DiscoverTutorialOverlay({
  visible,
  onFinish,
}: DiscoverTutorialOverlayProps) {
  const [stepIdx, setStepIdx] = useState(0);

  const [cardX] = useState(() => new Animated.Value(0));
  const [cardY] = useState(() => new Animated.Value(0));
  const [cardRot] = useState(() => new Animated.Value(0));
  const [cardScale] = useState(() => new Animated.Value(1));
  const [badgeOpacity] = useState(() => new Animated.Value(0));
  const [fingerX] = useState(() => new Animated.Value(0));
  const [fingerY] = useState(() => new Animated.Value(0));
  const [rippleScale] = useState(() => new Animated.Value(0.6));
  const [rippleOpacity] = useState(() => new Animated.Value(0));

  const isFirstOpenRef = useRef(true);
  useEffect(() => {
    if (visible && !isFirstOpenRef.current) {
      setStepIdx(0);
    }
    isFirstOpenRef.current = false;
  }, [visible]);

  useEffect(() => {
    if (!visible) return;

    cardX.setValue(0);
    cardY.setValue(0);
    cardRot.setValue(0);
    cardScale.setValue(1);
    badgeOpacity.setValue(0);
    fingerX.setValue(0);
    fingerY.setValue(0);
    rippleScale.setValue(0.6);
    rippleOpacity.setValue(0);

    const step = STEPS[stepIdx];
    let loop: Animated.CompositeAnimation;

    if (step.key === 'right') {
      loop = Animated.loop(
        Animated.sequence([
          Animated.delay(250),
          Animated.parallel([
            Animated.timing(cardX, {
              toValue: 58,
              duration: 700,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.timing(cardRot, {
              toValue: 1,
              duration: 700,
              useNativeDriver: true,
            }),
            Animated.timing(fingerX, {
              toValue: 52,
              duration: 700,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.timing(badgeOpacity, {
              toValue: 1,
              duration: 400,
              delay: 200,
              useNativeDriver: true,
            }),
          ]),
          Animated.delay(450),
          Animated.parallel([
            Animated.spring(cardX, { toValue: 0, useNativeDriver: true }),
            Animated.spring(cardRot, { toValue: 0, useNativeDriver: true }),
            Animated.spring(fingerX, { toValue: 0, useNativeDriver: true }),
            Animated.timing(badgeOpacity, {
              toValue: 0,
              duration: 200,
              useNativeDriver: true,
            }),
          ]),
        ]),
      );
    } else if (step.key === 'left') {
      loop = Animated.loop(
        Animated.sequence([
          Animated.delay(250),
          Animated.parallel([
            Animated.timing(cardX, {
              toValue: -58,
              duration: 700,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.timing(cardRot, {
              toValue: -1,
              duration: 700,
              useNativeDriver: true,
            }),
            Animated.timing(fingerX, {
              toValue: -52,
              duration: 700,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.timing(badgeOpacity, {
              toValue: 1,
              duration: 400,
              delay: 200,
              useNativeDriver: true,
            }),
          ]),
          Animated.delay(450),
          Animated.parallel([
            Animated.spring(cardX, { toValue: 0, useNativeDriver: true }),
            Animated.spring(cardRot, { toValue: 0, useNativeDriver: true }),
            Animated.spring(fingerX, { toValue: 0, useNativeDriver: true }),
            Animated.timing(badgeOpacity, {
              toValue: 0,
              duration: 200,
              useNativeDriver: true,
            }),
          ]),
        ]),
      );
    } else if (step.key === 'up') {
      loop = Animated.loop(
        Animated.sequence([
          Animated.delay(250),
          Animated.parallel([
            Animated.timing(cardY, {
              toValue: -36,
              duration: 650,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.timing(fingerY, {
              toValue: -46,
              duration: 650,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.timing(badgeOpacity, {
              toValue: 1,
              duration: 380,
              delay: 180,
              useNativeDriver: true,
            }),
          ]),
          Animated.delay(450),
          Animated.parallel([
            Animated.spring(cardY, { toValue: 0, useNativeDriver: true }),
            Animated.spring(fingerY, { toValue: 0, useNativeDriver: true }),
            Animated.timing(badgeOpacity, {
              toValue: 0,
              duration: 200,
              useNativeDriver: true,
            }),
          ]),
        ]),
      );
    } else {
      loop = Animated.loop(
        Animated.sequence([
          Animated.delay(220),
          // Tap 1
          Animated.timing(cardScale, {
            toValue: 0.96,
            duration: 90,
            useNativeDriver: true,
          }),
          Animated.timing(cardScale, {
            toValue: 1.02,
            duration: 90,
            useNativeDriver: true,
          }),
          // Tap 2 -> Heart burst!
          Animated.timing(cardScale, {
            toValue: 0.95,
            duration: 90,
            useNativeDriver: true,
          }),
          Animated.parallel([
            Animated.spring(cardScale, {
              toValue: 1,
              friction: 4,
              useNativeDriver: true,
            }),
            Animated.timing(badgeOpacity, {
              toValue: 1,
              duration: 180,
              useNativeDriver: true,
            }),
            Animated.timing(rippleScale, {
              toValue: 1.5,
              duration: 500,
              useNativeDriver: true,
            }),
            Animated.sequence([
              Animated.timing(rippleOpacity, {
                toValue: 0.8,
                duration: 120,
                useNativeDriver: true,
              }),
              Animated.timing(rippleOpacity, {
                toValue: 0,
                duration: 380,
                useNativeDriver: true,
              }),
            ]),
          ]),
          Animated.delay(550),
          Animated.parallel([
            Animated.timing(badgeOpacity, {
              toValue: 0,
              duration: 220,
              useNativeDriver: true,
            }),
            Animated.timing(rippleScale, {
              toValue: 0.6,
              duration: 100,
              useNativeDriver: true,
            }),
          ]),
        ]),
      );
    }

    loop.start();
    return () => loop.stop();
  }, [
    visible,
    stepIdx,
    cardX,
    cardY,
    cardRot,
    cardScale,
    badgeOpacity,
    fingerX,
    fingerY,
    rippleScale,
    rippleOpacity,
  ]);

  const currentStep = STEPS[stepIdx];
  const rotateDeg = cardRot.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: ['-10deg', '0deg', '10deg'],
  });
  const isLast = stepIdx === STEPS.length - 1;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onFinish}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.headerRow}>
            <Text style={styles.kicker}>
              QUICK GESTURE GUIDE ({stepIdx + 1}/{STEPS.length})
            </Text>
            <Pressable onPress={onFinish} hitSlop={10}>
              <Text style={styles.skipText}>Skip</Text>
            </Pressable>
          </View>

          {/* Animated Mini Deck Stage */}
          <View style={styles.stage}>
            <Animated.View
              style={[
                styles.demoCard,
                {
                  transform: [
                    { translateX: cardX },
                    { translateY: cardY },
                    { rotate: rotateDeg },
                    { scale: cardScale },
                  ],
                },
              ]}
            >
              <View style={styles.demoPhotoPlaceholder}>
                <Ionicons name="person" size={42} color={Colors.primary} />
              </View>
              <View style={styles.demoBioBar}>
                <View style={styles.demoLineLong} />
                <View style={styles.demoLineShort} />
              </View>

              <Animated.View
                style={[
                  styles.demoBadge,
                  {
                    backgroundColor: currentStep.badgeColor,
                    opacity: badgeOpacity,
                  },
                ]}
              >
                <Text style={styles.demoBadgeText}>{currentStep.badge}</Text>
              </Animated.View>

              <Animated.View
                style={[
                  styles.rippleRing,
                  {
                    opacity: rippleOpacity,
                    transform: [{ scale: rippleScale }],
                  },
                ]}
              />
            </Animated.View>

            <Animated.View
              pointerEvents="none"
              style={[
                styles.fingerCursor,
                {
                  transform: [{ translateX: fingerX }, { translateY: fingerY }],
                },
              ]}
            >
              <Ionicons
                name="hand-left-outline"
                size={24}
                color={Colors.textPrimary}
              />
            </Animated.View>
          </View>

          <View style={styles.titleRow}>
            <View
              style={[
                styles.iconBadge,
                { backgroundColor: currentStep.badgeColor },
              ]}
            >
              <Ionicons
                name={currentStep.icon}
                size={18}
                color={Colors.textOnPrimary}
              />
            </View>
            <Text style={styles.title}>{currentStep.title}</Text>
          </View>

          <Text style={styles.body}>{currentStep.body}</Text>

          <View style={styles.dotsRow}>
            {STEPS.map((s, idx) => (
              <View
                key={s.key}
                style={[styles.dot, idx === stepIdx && styles.dotActive]}
              />
            ))}
          </View>

          <PrimaryButton
            title={isLast ? 'Start Discovering' : 'Next Tip'}
            onPress={() => {
              if (isLast) {
                onFinish();
              } else {
                setStepIdx((i) => i + 1);
              }
            }}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(20, 14, 14, 0.78)',
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  sheet: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.lg,
    ...Shadows.elevated,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  kicker: {
    ...Typography.captionBold,
    color: Colors.textSecondary,
    letterSpacing: 0.6,
  },
  skipText: {
    ...Typography.label,
    color: Colors.primary,
  },
  stage: {
    height: 195,
    backgroundColor: Colors.background,
    borderRadius: Radii.lg,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
    marginBottom: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  demoCard: {
    width: 122,
    height: 152,
    borderRadius: Radii.lg,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.xs,
    ...Shadows.card,
  },
  demoPhotoPlaceholder: {
    width: '100%',
    flex: 1,
    borderRadius: Radii.md,
    backgroundColor: Colors.surfaceTinted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  demoBioBar: {
    width: '100%',
    paddingTop: 6,
    gap: 4,
  },
  demoLineLong: {
    height: 7,
    width: '82%',
    borderRadius: 4,
    backgroundColor: Colors.border,
  },
  demoLineShort: {
    height: 6,
    width: '54%',
    borderRadius: 4,
    backgroundColor: Colors.borderSubtle,
  },
  demoBadge: {
    position: 'absolute',
    top: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radii.pill,
  },
  demoBadgeText: {
    ...Typography.captionBold,
    fontSize: 10,
    color: Colors.textOnPrimary,
  },
  rippleRing: {
    position: 'absolute',
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 3,
    borderColor: Colors.accent,
    top: '28%',
  },
  fingerCursor: {
    position: 'absolute',
    bottom: 24,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.card,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    marginBottom: 4,
  },
  iconBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...Typography.h2,
    color: Colors.textPrimary,
    flex: 1,
  },
  body: {
    ...Typography.body,
    color: Colors.textSecondary,
    marginBottom: Spacing.md,
  },
  dotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    marginBottom: Spacing.md,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: Colors.border,
  },
  dotActive: {
    width: 20,
    backgroundColor: Colors.primary,
  },
});
