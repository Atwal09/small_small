import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Image,
  PanResponder,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { IconCircleButton } from './Buttons';
import { VerifiedBadge } from './VerifiedBadge';
import { UserProfile } from '../types/models';
import { Colors, Radii, Shadows, Spacing, Typography } from '../theme/tokens';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const SWIPE_X_THRESHOLD = Math.min(115, SCREEN_WIDTH * 0.28);
const SWIPE_UP_THRESHOLD = 85;

export interface DiscoverSwipeDeckHandle {
  triggerLike: () => void;
  triggerPass: () => void;
  triggerExpand: () => void;
}

interface DiscoverSwipeDeckProps {
  profiles: UserProfile[];
  cardHeight: number;
  onLike: (profileId: string) => void;
  onPass: (profileId: string) => void;
  onOpenProfile: (profile: UserProfile) => void;
}

export const DiscoverSwipeDeck = forwardRef<
  DiscoverSwipeDeckHandle,
  DiscoverSwipeDeckProps
>(function DiscoverSwipeDeck(
  { profiles, cardHeight, onLike, onPass, onOpenProfile },
  ref,
) {
  const activeProfile = profiles[0];
  const nextProfile = profiles[1];

  const [photoIndex, setPhotoIndex] = useState(0);
  const [flyOverlayText, setFlyOverlayText] = useState<string | null>(null);

  const [pan] = useState(() => new Animated.ValueXY());
  const [pressScale] = useState(() => new Animated.Value(1));
  const [jiggleRot] = useState(() => new Animated.Value(0));
  const [heartBurstScale] = useState(() => new Animated.Value(0));
  const [heartBurstOpacity] = useState(() => new Animated.Value(0));
  const [floatHeartY] = useState(() => new Animated.Value(0));
  const [floatHeartOpacity] = useState(() => new Animated.Value(0));

  const isAnimatingOutRef = useRef(false);
  const lastTapRef = useRef(0);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdLoopRef = useRef<Animated.CompositeAnimation | null>(null);

  const activeProfileRef = useRef(activeProfile);
  const onLikeRef = useRef(onLike);
  const onPassRef = useRef(onPass);
  const onOpenProfileRef = useRef(onOpenProfile);

  useEffect(() => {
    activeProfileRef.current = activeProfile;
    onLikeRef.current = onLike;
    onPassRef.current = onPass;
    onOpenProfileRef.current = onOpenProfile;
  }, [activeProfile, onLike, onPass, onOpenProfile]);

  useEffect(() => {
    setPhotoIndex(0);
    pan.setValue({ x: 0, y: 0 });
    pressScale.setValue(1);
    jiggleRot.setValue(0);
    isAnimatingOutRef.current = false;
  }, [activeProfile?.id, pan, pressScale, jiggleRot]);

  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
      if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
      holdLoopRef.current?.stop();
    };
  }, []);

  const stopHoldJiggle = useCallback(() => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (holdLoopRef.current) {
      holdLoopRef.current.stop();
      holdLoopRef.current = null;
    }
    Animated.parallel([
      Animated.spring(pressScale, {
        toValue: 1,
        friction: 6,
        useNativeDriver: true,
      }),
      Animated.timing(jiggleRot, {
        toValue: 0,
        duration: 120,
        useNativeDriver: true,
      }),
    ]).start();
  }, [pressScale, jiggleRot]);

  const startTouchJiggle = useCallback(() => {
    Animated.sequence([
      Animated.spring(pressScale, {
        toValue: 1.022,
        friction: 5,
        tension: 140,
        useNativeDriver: true,
      }),
    ]).start();

    // Immediate crisp tactile jiggle when finger touches card
    Animated.sequence([
      Animated.timing(jiggleRot, {
        toValue: 1.4,
        duration: 65,
        useNativeDriver: true,
      }),
      Animated.timing(jiggleRot, {
        toValue: -1.4,
        duration: 75,
        useNativeDriver: true,
      }),
      Animated.timing(jiggleRot, {
        toValue: 0.7,
        duration: 65,
        useNativeDriver: true,
      }),
      Animated.timing(jiggleRot, {
        toValue: 0,
        duration: 65,
        useNativeDriver: true,
      }),
    ]).start();

    // If user keeps holding the card steady, gently giggle continuously
    if (holdTimerRef.current) clearTimeout(holdTimerRef.current);
    holdTimerRef.current = setTimeout(() => {
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(jiggleRot, {
            toValue: 1.1,
            duration: 95,
            useNativeDriver: true,
          }),
          Animated.timing(jiggleRot, {
            toValue: -1.1,
            duration: 95,
            useNativeDriver: true,
          }),
          Animated.timing(jiggleRot, {
            toValue: 0,
            duration: 85,
            useNativeDriver: true,
          }),
        ]),
      );
      holdLoopRef.current = loop;
      loop.start();
    }, 260);
  }, [pressScale, jiggleRot]);

  const playHeartBurst = useCallback(() => {
    heartBurstScale.setValue(0.2);
    heartBurstOpacity.setValue(1);
    floatHeartY.setValue(0);
    floatHeartOpacity.setValue(1);

    Animated.parallel([
      Animated.sequence([
        Animated.spring(heartBurstScale, {
          toValue: 1.25,
          friction: 4,
          tension: 120,
          useNativeDriver: true,
        }),
        Animated.timing(heartBurstOpacity, {
          toValue: 0,
          duration: 240,
          delay: 120,
          useNativeDriver: true,
        }),
      ]),
      Animated.timing(floatHeartY, {
        toValue: -90,
        duration: 520,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(floatHeartOpacity, {
        toValue: 0,
        duration: 520,
        useNativeDriver: true,
      }),
    ]).start();
  }, [heartBurstScale, heartBurstOpacity, floatHeartY, floatHeartOpacity]);

  const flyOutRight = useCallback(
    (withBurst = false) => {
      const profile = activeProfileRef.current;
      if (!profile || isAnimatingOutRef.current) return;
      isAnimatingOutRef.current = true;
      stopHoldJiggle();

      setFlyOverlayText(`Liked ${profile.firstName}!`);
      if (withBurst) {
        playHeartBurst();
      }

      Animated.timing(pan, {
        toValue: { x: SCREEN_WIDTH + 150, y: -35 },
        duration: withBurst ? 360 : 250,
        delay: withBurst ? 190 : 0,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(() => {
        setFlyOverlayText(null);
        isAnimatingOutRef.current = false;
        onLikeRef.current(profile.id);
      });
    },
    [pan, stopHoldJiggle, playHeartBurst],
  );

  const flyOutLeft = useCallback(() => {
    const profile = activeProfileRef.current;
    if (!profile || isAnimatingOutRef.current) return;
    isAnimatingOutRef.current = true;
    stopHoldJiggle();

    setFlyOverlayText('Skipped');
    Animated.timing(pan, {
      toValue: { x: -SCREEN_WIDTH - 150, y: 20 },
      duration: 240,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      setFlyOverlayText(null);
      isAnimatingOutRef.current = false;
      onPassRef.current(profile.id);
    });
  }, [pan, stopHoldJiggle]);

  const triggerUpExpand = useCallback(() => {
    const profile = activeProfileRef.current;
    if (!profile || isAnimatingOutRef.current) return;
    stopHoldJiggle();

    Animated.sequence([
      Animated.timing(pan, {
        toValue: { x: 0, y: -36 },
        duration: 130,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(pan, {
        toValue: { x: 0, y: 0 },
        friction: 6,
        useNativeDriver: true,
      }),
    ]).start();
    onOpenProfileRef.current(profile);
  }, [pan, stopHoldJiggle]);

  useImperativeHandle(
    ref,
    () => ({
      triggerLike: () => flyOutRight(true),
      triggerPass: () => flyOutLeft(),
      triggerExpand: () => triggerUpExpand(),
    }),
    [flyOutRight, flyOutLeft, triggerUpExpand],
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !isAnimatingOutRef.current,
        onMoveShouldSetPanResponder: (_, gesture) =>
          !isAnimatingOutRef.current &&
          (Math.abs(gesture.dx) > 4 || Math.abs(gesture.dy) > 4),
        onPanResponderGrant: () => {
          startTouchJiggle();
        },
        onPanResponderMove: (_, gesture) => {
          if (Math.abs(gesture.dx) > 8 || Math.abs(gesture.dy) > 8) {
            if (holdTimerRef.current) {
              clearTimeout(holdTimerRef.current);
              holdTimerRef.current = null;
            }
            if (holdLoopRef.current) {
              holdLoopRef.current.stop();
              holdLoopRef.current = null;
              jiggleRot.setValue(0);
            }
          }
          pan.setValue({ x: gesture.dx, y: gesture.dy });
        },
        onPanResponderRelease: (evt, gesture) => {
          stopHoldJiggle();
          const profile = activeProfileRef.current;
          if (!profile || isAnimatingOutRef.current) return;

          const absX = Math.abs(gesture.dx);
          const absY = Math.abs(gesture.dy);

          // Tap vs Drag
          if (absX < 8 && absY < 8) {
            const now = Date.now();
            if (now - lastTapRef.current < 280) {
              if (singleTapTimerRef.current) {
                clearTimeout(singleTapTimerRef.current);
                singleTapTimerRef.current = null;
              }
              lastTapRef.current = 0;
              flyOutRight(true);
              return;
            }
            lastTapRef.current = now;
            const tapX = evt.nativeEvent.locationX;
            singleTapTimerRef.current = setTimeout(() => {
              const total = activeProfileRef.current?.photos.length || 1;
              if (total > 1) {
                setPhotoIndex((idx) =>
                  tapX < SCREEN_WIDTH * 0.42
                    ? (idx - 1 + total) % total
                    : (idx + 1) % total,
                );
              }
            }, 250);
            return;
          }

          // Swipe Right -> Like
          if (gesture.dx > SWIPE_X_THRESHOLD || (gesture.vx > 0.65 && gesture.dx > 45)) {
            flyOutRight(false);
            return;
          }

          // Swipe Left -> Skip
          if (gesture.dx < -SWIPE_X_THRESHOLD || (gesture.vx < -0.65 && gesture.dx < -45)) {
            flyOutLeft();
            return;
          }

          // Swipe Up -> Open Full Description
          if (
            gesture.dy < -SWIPE_UP_THRESHOLD &&
            absY > absX * 1.1
          ) {
            triggerUpExpand();
            return;
          }

          // Spring snap back
          Animated.spring(pan, {
            toValue: { x: 0, y: 0 },
            friction: 6,
            tension: 75,
            useNativeDriver: true,
          }).start();
        },
        onPanResponderTerminate: () => {
          stopHoldJiggle();
          Animated.spring(pan, {
            toValue: { x: 0, y: 0 },
            friction: 6,
            useNativeDriver: true,
          }).start();
        },
      }),
    [pan, jiggleRot, startTouchJiggle, stopHoldJiggle, flyOutRight, flyOutLeft, triggerUpExpand],
  );

  if (!activeProfile) return null;

  const dragRotate = pan.x.interpolate({
    inputRange: [-SCREEN_WIDTH / 2, 0, SCREEN_WIDTH / 2],
    outputRange: ['-11deg', '0deg', '11deg'],
    extrapolate: 'clamp',
  });
  const jiggleDeg = jiggleRot.interpolate({
    inputRange: [-2, 0, 2],
    outputRange: ['-2deg', '0deg', '2deg'],
  });

  // Directional feedback opacities & scales
  const likeOpacity = pan.x.interpolate({
    inputRange: [15, 100],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  const likeScale = pan.x.interpolate({
    inputRange: [15, 110],
    outputRange: [0.78, 1.06],
    extrapolate: 'clamp',
  });
  const passOpacity = pan.x.interpolate({
    inputRange: [-100, -15],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });
  const passScale = pan.x.interpolate({
    inputRange: [-110, -15],
    outputRange: [1.06, 0.78],
    extrapolate: 'clamp',
  });
  const upOpacity = pan.y.interpolate({
    inputRange: [-105, -25],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });

  // Back card scale-up as top card moves
  const nextScale = pan.x.interpolate({
    inputRange: [-180, 0, 180],
    outputRange: [1, 0.94, 1],
    extrapolate: 'clamp',
  });
  const nextTranslateY = pan.x.interpolate({
    inputRange: [-180, 0, 180],
    outputRange: [0, 10, 0],
    extrapolate: 'clamp',
  });

  const activePhotoUri =
    activeProfile.photos[photoIndex] || activeProfile.photos[0];

  return (
    <View style={[styles.stackWrapper, { height: cardHeight }]}>
      {/* Background next card preview */}
      {nextProfile ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.card,
            styles.backCard,
            {
              height: cardHeight,
              transform: [{ scale: nextScale }, { translateY: nextTranslateY }],
            },
          ]}
        >
          <Image
            source={{ uri: nextProfile.photos[0] }}
            style={styles.cardImage}
            resizeMode="cover"
          />
          <LinearGradient
            colors={[Colors.cardOverlayStart, Colors.cardOverlayEnd]}
            style={styles.cardGradient}
          >
            <Text style={styles.cardName}>
              {nextProfile.firstName}, {nextProfile.age}
            </Text>
          </LinearGradient>
        </Animated.View>
      ) : null}

      {/* Interactive Top Card */}
      <Animated.View
        {...panResponder.panHandlers}
        style={[
          styles.card,
          {
            height: cardHeight,
            transform: [
              { translateX: pan.x },
              { translateY: pan.y },
              { rotate: dragRotate },
              { rotate: jiggleDeg },
              { scale: pressScale },
            ],
          },
        ]}
      >
        <Image
          source={{ uri: activePhotoUri }}
          style={styles.cardImage}
          resizeMode="cover"
        />

        {/* Photo Progress Bars */}
        {activeProfile.photos.length > 1 ? (
          <View style={styles.photoBarsRow}>
            {activeProfile.photos.map((_, idx) => (
              <View
                key={idx}
                style={[
                  styles.photoBar,
                  idx === photoIndex ? styles.photoBarActive : styles.photoBarIdle,
                ]}
              />
            ))}
          </View>
        ) : null}

        {/* Top Badges */}
        <View style={styles.cardTopBadges}>
          <View style={styles.intentPill}>
            <Text style={styles.intentPillText}>
              {activeProfile.openTo.join(' & ')}
            </Text>
          </View>
          {activeProfile.isVerified && <VerifiedBadge />}
        </View>

        {/* Right Edge LIKE Aura + Classic Circle Stamp */}
        <Animated.View
          pointerEvents="none"
          style={[styles.edgeGlowRight, { opacity: likeOpacity }]}
        >
          <LinearGradient
            colors={['rgba(16,122,77,0)', 'rgba(16,122,77,0.32)']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
          <Animated.View
            style={[styles.stampLikeCircle, { transform: [{ scale: likeScale }] }]}
          >
            <Ionicons name="heart" size={32} color="#10B981" />
            <Text style={styles.stampLikeText}>LIKE</Text>
          </Animated.View>
        </Animated.View>

        {/* Left Edge SKIP Aura + Classic Circle Stamp */}
        <Animated.View
          pointerEvents="none"
          style={[styles.edgeGlowLeft, { opacity: passOpacity }]}
        >
          <LinearGradient
            colors={['rgba(220,38,38,0.32)', 'rgba(220,38,38,0)']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
          <Animated.View
            style={[styles.stampSkipCircle, { transform: [{ scale: passScale }] }]}
          >
            <Ionicons name="close" size={34} color="#EF4444" />
            <Text style={styles.stampSkipText}>SKIP</Text>
          </Animated.View>
        </Animated.View>

        {/* Top Edge SWIPE UP Profile Open Indicator */}
        <Animated.View
          pointerEvents="none"
          style={[styles.edgeGlowTop, { opacity: upOpacity }]}
        >
          <LinearGradient
            colors={['rgba(169,29,46,0.65)', 'rgba(169,29,46,0)']}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.upBadge}>
            <Ionicons name="arrow-up" size={16} color={Colors.textOnPrimary} />
            <Text style={styles.upBadgeText}>Open Full Description</Text>
          </View>
        </Animated.View>

        {/* Double-Tap Heart Burst Center Animation */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.heartBurstWrap,
            {
              opacity: heartBurstOpacity,
              transform: [{ scale: heartBurstScale }],
            },
          ]}
        >
          <View style={styles.heartBurstCircle}>
            <Ionicons name="heart" size={56} color={Colors.accent} />
          </View>
        </Animated.View>

        <Animated.View
          pointerEvents="none"
          style={[
            styles.floatingMiniHeart,
            {
              opacity: floatHeartOpacity,
              transform: [{ translateY: floatHeartY }],
            },
          ]}
        >
          <Ionicons name="heart" size={24} color={Colors.textOnPrimary} />
        </Animated.View>

        {/* Fly-out confirmation pill */}
        {flyOverlayText ? (
          <View style={styles.flyToast}>
            <Text style={styles.flyToastText}>{flyOverlayText}</Text>
          </View>
        ) : null}

        {/* Bottom Info Gradient */}
        <LinearGradient
          colors={[Colors.cardOverlayStart, Colors.cardOverlayEnd]}
          style={styles.cardGradient}
        >
          <View style={styles.cardNameRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardName}>
                {activeProfile.firstName}, {activeProfile.age}
              </Text>
              <View style={styles.distanceRow}>
                <Ionicons name="navigate-outline" size={13} color={Colors.surface} />
                <Text style={styles.distanceText}>
                  {activeProfile.neighborhood || activeProfile.city}
                  {activeProfile.distanceKm !== undefined
                    ? ` · ${activeProfile.distanceKm} km away`
                    : ''}
                </Text>
              </View>
            </View>

            <IconCircleButton
              icon={<Ionicons name="chevron-up" size={20} color={Colors.surface} />}
              onPress={triggerUpExpand}
              accessibilityLabel="Expand profile"
              size={40}
              backgroundColor="rgba(255,255,255,0.22)"
              bordered={false}
            />
          </View>

          <Text style={styles.cardBio} numberOfLines={2}>
            {activeProfile.bio}
          </Text>

          <View style={styles.cardChips}>
            {activeProfile.interests.slice(0, 3).map((tag) => (
              <View key={tag} style={styles.darkChip}>
                <Text style={styles.darkChipText}>{tag}</Text>
              </View>
            ))}
          </View>
        </LinearGradient>
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  stackWrapper: {
    width: '100%',
    position: 'relative',
  },
  card: {
    width: '100%',
    borderRadius: Radii.xl,
    overflow: 'hidden',
    backgroundColor: Colors.surfaceTinted,
    position: 'relative',
    ...Shadows.elevated,
  },
  backCard: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  cardImage: {
    width: '100%',
    height: '100%',
  },
  photoBarsRow: {
    position: 'absolute',
    top: 10,
    left: Spacing.md,
    right: Spacing.md,
    flexDirection: 'row',
    gap: 5,
  },
  photoBar: {
    flex: 1,
    height: 3,
    borderRadius: 2,
  },
  photoBarActive: {
    backgroundColor: Colors.surface,
  },
  photoBarIdle: {
    backgroundColor: 'rgba(255,255,255,0.42)',
  },
  cardTopBadges: {
    position: 'absolute',
    top: 22,
    left: Spacing.md,
    right: Spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  intentPill: {
    backgroundColor: Colors.translucentWhite,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  intentPillText: {
    ...Typography.captionBold,
    color: Colors.textPrimary,
  },
  edgeGlowRight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'flex-start',
    alignItems: 'flex-start',
    paddingTop: 68,
    paddingLeft: Spacing.lg,
  },
  edgeGlowLeft: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'flex-start',
    alignItems: 'flex-end',
    paddingTop: 68,
    paddingRight: Spacing.lg,
  },
  edgeGlowTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 150,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stampLikeCircle: {
    width: 82,
    height: 82,
    borderRadius: 41,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(16,185,129,0.4)',
    backgroundColor: 'rgba(255,255,255,0.96)',
    ...Shadows.elevated,
  },
  stampLikeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#10B981',
    letterSpacing: 1.4,
    marginTop: 1,
  },
  stampSkipCircle: {
    width: 82,
    height: 82,
    borderRadius: 41,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(239,68,68,0.4)',
    backgroundColor: 'rgba(255,255,255,0.96)',
    ...Shadows.elevated,
  },
  stampSkipText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#EF4444',
    letterSpacing: 1.4,
    marginTop: -1,
  },
  upBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.primary,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: Radii.pill,
    ...Shadows.card,
  },
  upBadgeText: {
    ...Typography.label,
    color: Colors.textOnPrimary,
  },
  heartBurstWrap: {
    position: 'absolute',
    top: '38%',
    left: '50%',
    marginLeft: -48,
    width: 96,
    height: 96,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heartBurstCircle: {
    width: 92,
    height: 92,
    borderRadius: 46,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    ...Shadows.elevated,
  },
  floatingMiniHeart: {
    position: 'absolute',
    top: '34%',
    left: '56%',
  },
  flyToast: {
    position: 'absolute',
    bottom: 130,
    alignSelf: 'center',
    backgroundColor: Colors.textPrimary,
    paddingHorizontal: Spacing.lg,
    paddingVertical: 8,
    borderRadius: Radii.pill,
  },
  flyToastText: {
    ...Typography.label,
    color: Colors.textOnPrimary,
  },
  cardGradient: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: Spacing.xxl,
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.md,
  },
  cardNameRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  cardName: {
    ...Typography.h1,
    color: Colors.textOnPrimary,
  },
  distanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  distanceText: {
    ...Typography.caption,
    color: Colors.surface,
  },
  cardBio: {
    ...Typography.body,
    color: Colors.surface,
    marginBottom: Spacing.sm,
  },
  cardChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  darkChip: {
    backgroundColor: Colors.chipDarkBg,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: Radii.pill,
  },
  darkChipText: {
    ...Typography.captionBold,
    color: Colors.textOnPrimary,
  },
});
