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
    title: 'Swipe Right to Like',
    body: 'Hold and drag any profile card to the right — or double-tap — to send a quiet like.',
    anim: 'right' as const,
  },
  {
    title: 'Swipe Left to Skip',
    body: 'Hold and drag left to cleanly skip and move to the next person nearby.',
    anim: 'left' as const,
  },
  {
    title: 'Swipe Up for Full Bio',
    body: 'Push the card upward so their full description and story slide smoothly up from beneath.',
    anim: 'up' as const,
  },
  {
    title: 'Touch Left or Right for Photos',
    body: 'Tap the left or right side of a card to flip photos — try tapping either side of this preview!',
    anim: 'tap' as const,
  },
  {
    title: 'Quick Action Buttons',
    body: 'Below every card, use these 4 quick buttons anytime — Rewind (3 free), Skip, Like, or Full Bio.',
    anim: 'buttons' as const,
  },
];

const QUICK_BUTTONS = [
  { icon: 'refresh' as const, label: 'Rewind', desc: 'Bring back last skipped card (3 free)', bg: Colors.surface, color: Colors.textSecondary },
  { icon: 'close' as const, label: 'Skip', desc: 'Pass this profile', bg: Colors.surface, color: Colors.textPrimary },
  { icon: 'heart' as const, label: 'Like', desc: 'Send a like', bg: Colors.accent, color: Colors.textOnPrimary },
  { icon: 'information-circle-outline' as const, label: 'Full Bio', desc: 'Open full profile details', bg: Colors.surface, color: Colors.textPrimary },
];

const DEMO_SLIDE_COLORS = ['#FAD4D8', '#FCE6CC', '#DDF0E4'] as const;

export function DiscoverTutorialOverlay({
  visible,
  onFinish,
}: DiscoverTutorialOverlayProps) {
  const [stepIdx, setStepIdx] = useState(0);
  const [demoPhotoIdx, setDemoPhotoIdx] = useState(0);
  const [tapSide, setTapSide] = useState<'left' | 'right'>('right');
  const [highlightBtn, setHighlightBtn] = useState(0);
  const motion = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) {
      setStepIdx(0);
      setDemoPhotoIdx(0);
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

    if (current.anim === 'tap') {
      const iv = setInterval(() => {
        setTapSide((prev) => {
          const next = prev === 'right' ? 'left' : 'right';
          setDemoPhotoIdx((p) => (next === 'right' ? (p + 1) % 3 : (p + 2) % 3));
          return next;
        });
      }, 1450);
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.timing(motion, {
            toValue: 1,
            duration: 620,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(motion, {
            toValue: 0,
            duration: 620,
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
          duration: 850,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.delay(250),
        Animated.timing(motion, {
          toValue: 0,
          duration: 550,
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

  const cardX =
    step.anim === 'right'
      ? motion.interpolate({ inputRange: [0, 1], outputRange: [0, 44] })
      : step.anim === 'left'
        ? motion.interpolate({ inputRange: [0, 1], outputRange: [0, -44] })
        : 0;
  const cardY =
    step.anim === 'up'
      ? motion.interpolate({ inputRange: [0, 1], outputRange: [0, -46] })
      : 0;
  const cardRot =
    step.anim === 'right'
      ? motion.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '8deg'] })
      : step.anim === 'left'
        ? motion.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-8deg'] })
        : '0deg';

  const actionOpacity = motion.interpolate({ inputRange: [0.25, 0.9], outputRange: [0, 1], extrapolate: 'clamp' });
  const bioPeekY = motion.interpolate({ inputRange: [0, 1], outputRange: [44, 0] });
  const scale = motion.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] });
  const handTapScale = motion.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.84, 1] });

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
          ) : step.anim === 'tap' ? (
            <View style={styles.stageCardStage}>
              <View
                style={[
                  styles.miniProfileCard,
                  { backgroundColor: DEMO_SLIDE_COLORS[demoPhotoIdx] },
                ]}
              >
                <View style={styles.miniBarsRow}>
                  {[0, 1, 2].map((b) => (
                    <View
                      key={b}
                      style={[
                        styles.miniBar,
                        b === demoPhotoIdx && { backgroundColor: Colors.primary },
                      ]}
                    />
                  ))}
                </View>

                <Text style={styles.miniPhotoLabel}>Photo {demoPhotoIdx + 1} of 3</Text>

                {/* Interactive left & right touch zones */}
                <View style={styles.tapSplitRow}>
                  <Pressable
                    onPress={() => {
                      setTapSide('left');
                      setDemoPhotoIdx((p) => (p + 2) % 3);
                    }}
                    style={[styles.tapHalf, tapSide === 'left' && styles.tapHalfActive]}
                  >
                    <Ionicons name="chevron-back" size={18} color={Colors.primary} />
                    <Text style={styles.tapHint}>Prev</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setTapSide('right');
                      setDemoPhotoIdx((p) => (p + 1) % 3);
                    }}
                    style={[styles.tapHalf, tapSide === 'right' && styles.tapHalfActive]}
                  >
                    <Text style={styles.tapHint}>Next</Text>
                    <Ionicons name="chevron-forward" size={18} color={Colors.primary} />
                  </Pressable>
                </View>

                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.handPointerTap,
                    tapSide === 'left' ? { left: 16 } : { right: 16 },
                    { transform: [{ scale: handTapScale }] },
                  ]}
                >
                  <Ionicons name="hand-left" size={22} color={Colors.textPrimary} />
                </Animated.View>
              </View>
            </View>
          ) : (
            <View style={styles.stageCardStage}>
              {/* Underneath bio sheet rising on Step 3 (swipe up) */}
              {step.anim === 'up' ? (
                <Animated.View
                  style={[
                    styles.miniBehindBio,
                    {
                      opacity: actionOpacity,
                      transform: [{ translateY: bioPeekY }],
                    },
                  ]}
                >
                  <Text style={styles.miniBehindTitle}>Full Bio & Interests</Text>
                  <Text style={styles.miniBehindSub}>Height · Intent · About</Text>
                </Animated.View>
              ) : null}

              <Animated.View
                style={[
                  styles.miniProfileCard,
                  {
                    transform: [
                      { translateX: cardX },
                      { translateY: cardY },
                      { rotate: cardRot },
                    ],
                  },
                ]}
              >
                <View style={styles.miniAvatarCircle}>
                  <Ionicons name="person" size={26} color={Colors.primary} />
                </View>
                <View style={styles.miniTextLine} />
                <View style={[styles.miniTextLine, { width: 52, opacity: 0.55 }]} />

                {step.anim === 'right' ? (
                  <Animated.View style={[styles.miniBadge, { opacity: actionOpacity }]}>
                    <Ionicons name="heart" size={20} color={Colors.accent} />
                    <Text style={styles.miniLikeTxt}>Like</Text>
                  </Animated.View>
                ) : null}

                {step.anim === 'left' ? (
                  <Animated.View style={[styles.miniBadge, { opacity: actionOpacity }]}>
                    <Ionicons name="close" size={20} color={Colors.textPrimary} />
                    <Text style={styles.miniSkipTxt}>Skip</Text>
                  </Animated.View>
                ) : null}

                {/* Hand holding card while dragging */}
                <Animated.View style={styles.handHoldIcon}>
                  <Ionicons name="hand-left" size={24} color={Colors.textPrimary} />
                </Animated.View>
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
  stageCardStage: {
    width: '100%',
    height: 162,
    borderRadius: Radii.lg,
    backgroundColor: Colors.surfaceTinted,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
    marginVertical: Spacing.xs,
  },
  miniProfileCard: {
    width: 150,
    height: 132,
    borderRadius: Radii.lg,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.sm,
    position: 'relative',
    ...Shadows.card,
  },
  miniAvatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.surfaceTinted,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  miniTextLine: {
    width: 76,
    height: 7,
    borderRadius: 4,
    backgroundColor: Colors.border,
    marginBottom: 4,
  },
  miniBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: Colors.surface,
    borderRadius: Radii.pill,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.card,
  },
  miniLikeTxt: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.accent,
  },
  miniSkipTxt: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  handHoldIcon: {
    position: 'absolute',
    bottom: -6,
    right: 12,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.card,
  },
  miniBehindBio: {
    position: 'absolute',
    bottom: 12,
    width: 158,
    backgroundColor: Colors.surface,
    borderRadius: Radii.md,
    padding: 8,
    borderWidth: 1,
    borderColor: Colors.primary,
    alignItems: 'center',
  },
  miniBehindTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.primary,
  },
  miniBehindSub: {
    fontSize: 10,
    color: Colors.textSecondary,
  },
  miniBarsRow: {
    position: 'absolute',
    top: 8,
    left: 10,
    right: 10,
    flexDirection: 'row',
    gap: 4,
  },
  miniBar: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(28,21,21,0.18)',
  },
  miniPhotoLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.textPrimary,
    marginBottom: 8,
  },
  tapSplitRow: {
    flexDirection: 'row',
    width: '100%',
    gap: 6,
  },
  tapHalf: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: Radii.md,
    backgroundColor: 'rgba(255,255,255,0.65)',
  },
  tapHalfActive: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.primary,
  },
  tapHint: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.primary,
  },
  handPointerTap: {
    position: 'absolute',
    bottom: -6,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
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
