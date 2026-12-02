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
    icon: 'heart' as const,
    iconColor: Colors.accent,
    title: 'Swipe Right to Like',
    body: 'See someone interesting? Drag the card right — or double-tap — to send a quiet like.',
    anim: 'right' as const,
  },
  {
    icon: 'close' as const,
    iconColor: Colors.textPrimary,
    title: 'Swipe Left to Skip',
    body: 'Not the right match right now? Drag left to skip cleanly and move to the next profile.',
    anim: 'left' as const,
  },
  {
    icon: 'arrow-up' as const,
    iconColor: Colors.primary,
    title: 'Swipe Up for Full Profile',
    body: 'Drag upward on any card to read their full bio, interests, prompts, and height.',
    anim: 'up' as const,
  },
  {
    icon: 'images-outline' as const,
    iconColor: Colors.primary,
    title: 'Tap Sides for More Photos',
    body: 'Tap the left or right edge of a photo card to flip through all uploaded photos.',
    anim: 'tap' as const,
  },
  {
    icon: 'apps-outline' as const,
    iconColor: Colors.accent,
    title: 'Quick Action Buttons',
    body: 'Below every card, use these 4 quick buttons anytime — Rewind (3 free), Skip, Like, or View Info.',
    anim: 'buttons' as const,
  },
];

const QUICK_BUTTONS = [
  { icon: 'refresh' as const, label: 'Rewind', desc: 'Bring back last skipped card (3 free)', bg: Colors.surface, color: Colors.textSecondary },
  { icon: 'close' as const, label: 'Skip', desc: 'Pass this profile', bg: Colors.surface, color: Colors.textPrimary },
  { icon: 'heart' as const, label: 'Like', desc: 'Send a like', bg: Colors.accent, color: Colors.textOnPrimary },
  { icon: 'information-circle-outline' as const, label: 'Full Bio', desc: 'Open full profile details', bg: Colors.surface, color: Colors.textPrimary },
];

export function DiscoverTutorialOverlay({
  visible,
  onFinish,
}: DiscoverTutorialOverlayProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const [highlightBtn, setHighlightBtn] = useState(0);
  const motion = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) {
      setStepIdx(0);
      setHighlightBtn(0);
      return;
    }

    const current = STEPS[stepIdx];
    motion.setValue(0);

    if (current.anim === 'buttons') {
      const iv = setInterval(() => {
        setHighlightBtn((prev) => (prev + 1) % 4);
      }, 950);
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(motion, {
            toValue: 1,
            duration: 460,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(motion, {
            toValue: 0,
            duration: 460,
            easing: Easing.in(Easing.cubic),
            useNativeDriver: true,
          }),
        ]),
      );
      pulse.start();
      return () => {
        clearInterval(iv);
        pulse.stop();
      };
    }

    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(motion, {
          toValue: 1,
          duration: 680,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(motion, {
          toValue: 0,
          duration: 480,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [visible, stepIdx, motion]);

  if (!visible) return null;

  const step = STEPS[stepIdx];
  const isLast = stepIdx === STEPS.length - 1;

  const translateX =
    step.anim === 'right'
      ? motion.interpolate({ inputRange: [0, 1], outputRange: [0, 28] })
      : step.anim === 'left'
        ? motion.interpolate({ inputRange: [0, 1], outputRange: [0, -28] })
        : 0;
  const translateY =
    step.anim === 'up'
      ? motion.interpolate({ inputRange: [0, 1], outputRange: [0, -22] })
      : 0;
  const scale =
    step.anim === 'tap' || step.anim === 'buttons'
      ? motion.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] })
      : 1;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onFinish}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.topRow}>
            <Text style={styles.counter}>
              Guide {stepIdx + 1} of {STEPS.length}
            </Text>
            <Pressable onPress={onFinish} hitSlop={8}>
              <Text style={styles.skip}>Skip</Text>
            </Pressable>
          </View>

          {step.anim === 'buttons' ? (
            <View style={styles.quickShowcase}>
              <View style={styles.quickButtonsRow}>
                {QUICK_BUTTONS.map((btn, idx) => {
                  const isFocused = highlightBtn === idx;
                  return (
                    <Animated.View
                      key={btn.label}
                      style={[
                        styles.quickDemoItem,
                        isFocused && {
                          transform: [{ scale }],
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.quickCircle,
                          { backgroundColor: btn.bg },
                          isFocused && styles.quickCircleActive,
                        ]}
                      >
                        <Ionicons name={btn.icon} size={22} color={btn.color} />
                      </View>
                      <Text
                        style={[
                          styles.quickLabel,
                          isFocused && { color: Colors.primary, fontWeight: '700' },
                        ]}
                      >
                        {btn.label}
                      </Text>
                    </Animated.View>
                  );
                })}
              </View>
              <View style={styles.activeCaptionBox}>
                <Text style={styles.activeCaptionText}>
                  {QUICK_BUTTONS[highlightBtn].label}: {QUICK_BUTTONS[highlightBtn].desc}
                </Text>
              </View>
            </View>
          ) : (
            <View style={styles.stage}>
              <Animated.View
                style={[
                  styles.demoCircle,
                  { transform: [{ translateX }, { translateY }, { scale }] },
                ]}
              >
                <Ionicons name={step.icon} size={34} color={step.iconColor} />
              </Animated.View>
            </View>
          )}

          <Text style={styles.title}>{step.title}</Text>
          <Text style={styles.body}>{step.body}</Text>

          <View style={styles.dotsRow}>
            {STEPS.map((_, idx) => (
              <View
                key={idx}
                style={[styles.dot, idx === stepIdx && styles.dotActive]}
              />
            ))}
          </View>

          <PrimaryButton
            title={isLast ? 'Start Discovering' : 'Next'}
            onPress={() => {
              if (isLast) {
                onFinish();
              } else {
                setStepIdx((i) => i + 1);
              }
            }}
            style={{ width: '100%' }}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: Colors.overlay,
    justifyContent: 'center',
    padding: Spacing.lg,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.lg,
    alignItems: 'center',
    gap: Spacing.sm,
    ...Shadows.elevated,
  },
  topRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  counter: {
    ...Typography.captionBold,
    color: Colors.primary,
  },
  skip: {
    ...Typography.captionBold,
    color: Colors.textSecondary,
  },
  stage: {
    width: 120,
    height: 110,
    borderRadius: Radii.xl,
    backgroundColor: Colors.surfaceTinted,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: Spacing.sm,
  },
  demoCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.card,
  },
  quickShowcase: {
    width: '100%',
    backgroundColor: Colors.surfaceTinted,
    borderRadius: Radii.lg,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.sm,
    marginVertical: Spacing.xs,
    gap: Spacing.sm,
  },
  quickButtonsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  quickDemoItem: {
    alignItems: 'center',
    gap: 4,
  },
  quickCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.card,
  },
  quickCircleActive: {
    borderColor: Colors.primary,
    borderWidth: 2,
  },
  quickLabel: {
    fontSize: 11,
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  activeCaptionBox: {
    backgroundColor: Colors.surface,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: Radii.md,
    alignItems: 'center',
  },
  activeCaptionText: {
    ...Typography.captionBold,
    color: Colors.primary,
    textAlign: 'center',
  },
  title: {
    ...Typography.h2,
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  body: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 6,
    marginVertical: Spacing.xs,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: Colors.border,
  },
  dotActive: {
    width: 20,
    backgroundColor: Colors.primary,
  },
});
