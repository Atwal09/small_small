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

type GestureMode = 'none' | 'like' | 'pass' | 'up';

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
  const [gestureMode, setGestureMode] = useState<GestureMode>('none');
  const gestureModeRef = useRef<GestureMode>('none');

  const [pan] = useState(() => new Animated.ValueXY());
  const [pressScale] = useState(() => new Animated.Value(1));
  const [heartPopScale] = useState(() => new Animated.Value(0.6));
  const [heartPopOpacity] = useState(() => new Animated.Value(0));
  const [photoSlideX] = useState(() => new Animated.Value(0));
  const [photoFade] = useState(() => new Animated.Value(1));

  const isAnimatingOutRef = useRef(false);
  const isTouchingRef = useRef(false);
  const lastTapRef = useRef(0);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const expandResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  const setExclusiveGestureMode = useCallback((next: GestureMode) => {
    if (gestureModeRef.current !== next) {
      gestureModeRef.current = next;
      setGestureMode(next);
    }
  }, []);

  const transitionToPhoto = useCallback(
    (direction: 1 | -1, total: number) => {
      if (total <= 1) return;
      photoSlideX.setValue(direction * 22);
      photoFade.setValue(0.68);
      setPhotoIndex((idx) => (idx + direction + total) % total);
      Animated.parallel([
        Animated.timing(photoSlideX, {
          toValue: 0,
          duration: 260,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(photoFade, {
          toValue: 1,
          duration: 240,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
    },
    [photoSlideX, photoFade],
  );

  useEffect(() => {
    setPhotoIndex(0);
    pan.setValue({ x: 0, y: 0 });
    pressScale.setValue(1);
    photoSlideX.setValue(0);
    photoFade.setValue(1);
    setExclusiveGestureMode('none');
    isAnimatingOutRef.current = false;
  }, [activeProfile?.id, pan, pressScale, photoSlideX, photoFade, setExclusiveGestureMode]);

  // Auto-advance profile photo smoothly every 3 seconds when card is idle
  const photoCount = activeProfile?.photos?.length ?? 0;
  useEffect(() => {
    if (photoCount <= 1) return;
    const timer = setInterval(() => {
      if (!isTouchingRef.current && !isAnimatingOutRef.current && gestureModeRef.current === 'none') {
        transitionToPhoto(1, photoCount);
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [activeProfile?.id, photoCount, transitionToPhoto]);

  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
      if (expandResetTimerRef.current) clearTimeout(expandResetTimerRef.current);
    };
  }, []);

  const resetPressScale = useCallback(() => {
    Animated.spring(pressScale, {
      toValue: 1,
      friction: 7,
      useNativeDriver: true,
    }).start();
  }, [pressScale]);

  const playLikeGlow = useCallback(() => {
    heartPopScale.setValue(0.65);
    heartPopOpacity.setValue(1);
    Animated.parallel([
      Animated.spring(heartPopScale, {
        toValue: 1.12,
        friction: 5,
        tension: 130,
        useNativeDriver: true,
      }),
      Animated.timing(heartPopOpacity, {
        toValue: 0,
        duration: 240,
        delay: 140,
        useNativeDriver: true,
      }),
    ]).start();
  }, [heartPopScale, heartPopOpacity]);

  const flyOutRight = useCallback(
    (withGlow = false) => {
      const profile = activeProfileRef.current;
      if (!profile || isAnimatingOutRef.current) return;
      isAnimatingOutRef.current = true;
      resetPressScale();
      setExclusiveGestureMode('like');

      if (withGlow) {
        playLikeGlow();
      }

      Animated.timing(pan, {
        toValue: { x: SCREEN_WIDTH + 140, y: -24 },
        duration: withGlow ? 280 : 220,
        delay: withGlow ? 110 : 0,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(() => {
        setExclusiveGestureMode('none');
        isAnimatingOutRef.current = false;
        onLikeRef.current(profile.id);
      });
    },
    [pan, resetPressScale, playLikeGlow, setExclusiveGestureMode],
  );

  const flyOutLeft = useCallback(() => {
    const profile = activeProfileRef.current;
    if (!profile || isAnimatingOutRef.current) return;
    isAnimatingOutRef.current = true;
    resetPressScale();
    setExclusiveGestureMode('pass');

    Animated.timing(pan, {
      toValue: { x: -SCREEN_WIDTH - 140, y: 16 },
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      setExclusiveGestureMode('none');
      isAnimatingOutRef.current = false;
      onPassRef.current(profile.id);
    });
  }, [pan, resetPressScale, setExclusiveGestureMode]);

  const triggerUpExpand = useCallback(() => {
    const profile = activeProfileRef.current;
    if (!profile || isAnimatingOutRef.current) return;
    resetPressScale();
    setExclusiveGestureMode('up');

    // Slide card smoothly up as the full description rises from beneath it
    Animated.timing(pan, {
      toValue: { x: 0, y: -Math.min(200, cardHeight * 0.36) },
      duration: 185,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      onOpenProfileRef.current(profile);
      if (expandResetTimerRef.current) clearTimeout(expandResetTimerRef.current);
      expandResetTimerRef.current = setTimeout(() => {
        setExclusiveGestureMode('none');
        pan.setValue({ x: 0, y: 0 });
      }, 280);
    });
  }, [pan, cardHeight, resetPressScale, setExclusiveGestureMode]);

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
          isTouchingRef.current = true;
          Animated.spring(pressScale, {
            toValue: 1.014,
            friction: 6,
            tension: 130,
            useNativeDriver: true,
          }).start();
        },
        onPanResponderMove: (_, gesture) => {
          pan.setValue({ x: gesture.dx, y: gesture.dy });
          const absX = Math.abs(gesture.dx);
          const absY = Math.abs(gesture.dy);

          if (absX < 18 && absY < 18) {
            setExclusiveGestureMode('none');
            return;
          }
          if (gesture.dy < -24 && absY > absX * 1.15) {
            setExclusiveGestureMode('up');
          } else if (gesture.dx > 18 && absX >= absY * 0.85) {
            setExclusiveGestureMode('like');
          } else if (gesture.dx < -18 && absX >= absY * 0.85) {
            setExclusiveGestureMode('pass');
          }
        },
        onPanResponderRelease: (evt, gesture) => {
          isTouchingRef.current = false;
          resetPressScale();
          const profile = activeProfileRef.current;
          if (!profile || isAnimatingOutRef.current) {
            setExclusiveGestureMode('none');
            return;
          }

          const absX = Math.abs(gesture.dx);
          const absY = Math.abs(gesture.dy);

          if (absX < 8 && absY < 8) {
            setExclusiveGestureMode('none');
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
                transitionToPhoto(tapX < SCREEN_WIDTH * 0.42 ? -1 : 1, total);
              }
            }, 240);
            return;
          }

          const mode = gestureModeRef.current;

          if (
            mode === 'up' ||
            (gesture.dy < -SWIPE_UP_THRESHOLD && absY > absX * 1.15)
          ) {
            if (gesture.dy < -SWIPE_UP_THRESHOLD) {
              triggerUpExpand();
              return;
            }
          }

          if (
            mode === 'like' &&
            (gesture.dx > SWIPE_X_THRESHOLD || (gesture.vx > 0.65 && gesture.dx > 45))
          ) {
            flyOutRight(false);
            return;
          }

          if (
            mode === 'pass' &&
            (gesture.dx < -SWIPE_X_THRESHOLD || (gesture.vx < -0.65 && gesture.dx < -45))
          ) {
            flyOutLeft();
            return;
          }

          setExclusiveGestureMode('none');
          Animated.spring(pan, {
            toValue: { x: 0, y: 0 },
            friction: 7,
            tension: 85,
            useNativeDriver: true,
          }).start();
        },
        onPanResponderTerminate: () => {
          isTouchingRef.current = false;
          resetPressScale();
          setExclusiveGestureMode('none');
          Animated.spring(pan, {
            toValue: { x: 0, y: 0 },
            friction: 7,
            useNativeDriver: true,
          }).start();
        },
      }),
    [
      pan,
      pressScale,
      resetPressScale,
      setExclusiveGestureMode,
      flyOutRight,
      flyOutLeft,
      triggerUpExpand,
      transitionToPhoto,
    ],
  );

  if (!activeProfile) return null;

  const dragRotate = pan.x.interpolate({
    inputRange: [-SCREEN_WIDTH / 2, 0, SCREEN_WIDTH / 2],
    outputRange: ['-9deg', '0deg', '9deg'],
    extrapolate: 'clamp',
  });

  const likeScale = pan.x.interpolate({
    inputRange: [18, 105],
    outputRange: [0.85, 1.08],
    extrapolate: 'clamp',
  });
  const passScale = pan.x.interpolate({
    inputRange: [-105, -18],
    outputRange: [1.08, 0.85],
    extrapolate: 'clamp',
  });
  const upOpacity = pan.y.interpolate({
    inputRange: [-105, -24],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });
  const descriptionPeekTranslate = pan.y.interpolate({
    inputRange: [-180, -30, 0],
    outputRange: [0, 36, 90],
    extrapolate: 'clamp',
  });
  const descriptionPeekOpacity = pan.y.interpolate({
    inputRange: [-140, -30, 0],
    outputRange: [1, 0.55, 0],
    extrapolate: 'clamp',
  });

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
      {nextProfile && gestureMode !== 'up' ? (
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

      {/* Underneath Description Preview rising smoothly as card lifts upward */}
      {gestureMode === 'up' ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.peekDescriptionSheet,
            {
              opacity: descriptionPeekOpacity,
              transform: [{ translateY: descriptionPeekTranslate }],
            },
          ]}
        >
          <Text style={styles.peekTitle}>
            About {activeProfile.firstName}, {activeProfile.age}
          </Text>
          <Text style={styles.peekBio} numberOfLines={3}>
            {activeProfile.bio || 'Opening full profile details...'}
          </Text>
        </Animated.View>
      ) : null}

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
              { scale: pressScale },
            ],
          },
        ]}
      >
        <Animated.Image
          source={{ uri: activePhotoUri }}
          style={[
            styles.cardImage,
            {
              opacity: photoFade,
              transform: [{ translateX: photoSlideX }],
            },
          ]}
          resizeMode="cover"
        />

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

        <View style={styles.cardTopBadges}>
          <View style={styles.intentPill}>
            <Text style={styles.intentPillText} numberOfLines={1}>
              {activeProfile.openTo.join(' & ')}
            </Text>
          </View>
          {activeProfile.isVerified ? <VerifiedBadge /> : null}
        </View>

        {gestureMode === 'like' ? (
          <View pointerEvents="none" style={styles.centerActionOverlay}>
            <Animated.View
              style={[
                styles.likeGlowBadge,
                { transform: [{ scale: likeScale }] },
              ]}
            >
              <Ionicons name="heart" size={44} color={Colors.accent} />
              <Text style={styles.likeActionLabel}>Like</Text>
            </Animated.View>
          </View>
        ) : null}

        {gestureMode === 'pass' ? (
          <View pointerEvents="none" style={styles.centerActionOverlay}>
            <Animated.View
              style={[
                styles.skipBadge,
                { transform: [{ scale: passScale }] },
              ]}
            >
              <Ionicons name="close" size={44} color={Colors.textPrimary} />
              <Text style={styles.skipActionLabel}>Skip</Text>
            </Animated.View>
          </View>
        ) : null}

        {gestureMode === 'up' ? (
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
        ) : null}

        <Animated.View
          pointerEvents="none"
          style={[
            styles.heartBurstWrap,
            {
              opacity: heartPopOpacity,
              transform: [{ scale: heartPopScale }],
            },
          ]}
        >
          <View style={styles.likeGlowBadge}>
            <Ionicons name="heart" size={46} color={Colors.accent} />
            <Text style={styles.likeActionLabel}>Like</Text>
          </View>
        </Animated.View>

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
  peekDescriptionSheet: {
    position: 'absolute',
    left: Spacing.xs,
    right: Spacing.xs,
    bottom: 0,
    backgroundColor: Colors.surface,
    borderRadius: Radii.xl,
    padding: Spacing.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 6,
    ...Shadows.card,
  },
  peekTitle: {
    ...Typography.h3,
    color: Colors.primary,
  },
  peekBio: {
    ...Typography.body,
    color: Colors.textSecondary,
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
    gap: Spacing.xs,
  },
  intentPill: {
    backgroundColor: Colors.translucentWhite,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 5,
    borderRadius: Radii.pill,
    maxWidth: '68%',
  },
  intentPillText: {
    ...Typography.captionBold,
    color: Colors.textPrimary,
  },
  centerActionOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  likeGlowBadge: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: 'rgba(255,255,255,0.95)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: Colors.accent,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.48,
    shadowRadius: 18,
    elevation: 10,
  },
  likeActionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.accent,
    marginTop: 2,
  },
  skipBadge: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: 'rgba(255,255,255,0.96)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    ...Shadows.elevated,
  },
  skipActionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textPrimary,
    marginTop: 2,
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
    marginLeft: -50,
    width: 100,
    height: 100,
    alignItems: 'center',
    justifyContent: 'center',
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
