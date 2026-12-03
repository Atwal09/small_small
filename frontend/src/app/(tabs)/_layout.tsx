import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Redirect, router, Tabs } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../../store/AppContext';
import { Colors, Radii, Shadows } from '../../theme/tokens';

interface SlidingTabRoute {
  key: string;
  name: string;
}

interface ExpoTabsBarProps {
  state: { index: number; routes: SlidingTabRoute[] };
  descriptors?: Record<string, { navigation?: { navigate: (name: string) => void } }>;
  emitter?: {
    emit: (event: {
      type: 'tabPress';
      target: string;
      canPreventDefault?: boolean;
    }) => { defaultPrevented?: boolean };
  };
  navigateToTab?: (routeKey: string) => void;
  navigation?: {
    emit: (event: {
      type: 'tabPress';
      target: string;
      canPreventDefault?: boolean;
    }) => { defaultPrevented?: boolean };
    navigate: (name: string) => void;
  };
}

const TAB_ICONS: Record<
  string,
  { active: keyof typeof Ionicons.glyphMap; inactive: keyof typeof Ionicons.glyphMap; label: string }
> = {
  discover: { active: 'flame', inactive: 'flame-outline', label: 'Discover' },
  connections: { active: 'heart', inactive: 'heart-outline', label: 'Likes' },
  messages: { active: 'chatbubbles', inactive: 'chatbubbles-outline', label: 'Messages' },
  profile: { active: 'person', inactive: 'person-outline', label: 'Profile' },
  explore: { active: 'compass', inactive: 'compass-outline', label: 'Explore' },
};

function SlidingTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  navigation,
  likesCount,
  unreadMsgCount,
}: ExpoTabsBarProps & { likesCount: number; unreadMsgCount: number }) {
  const insets = useSafeAreaInsets();
  const [barWidth, setBarWidth] = useState(0);
  const slideAnim = useRef(new Animated.Value(state.index)).current;

  const routes = state?.routes || [];
  const routeCount = Math.max(1, routes.length);
  const innerWidth = Math.max(0, barWidth - 12);
  const tabWidth = innerWidth / routeCount;

  useEffect(() => {
    Animated.spring(slideAnim, {
      toValue: state?.index ?? 0,
      stiffness: 260,
      damping: 25,
      mass: 0.75,
      useNativeDriver: true,
    }).start();
  }, [state?.index, slideAnim]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - barWidth) > 0.5) {
      setBarWidth(w);
    }
  };

  const safeIndices =
    routes.length >= 2 ? routes.map((_, i) => i) : [0, 1];
  const safeOutputs =
    routes.length >= 2
      ? routes.map((_, i) => i * tabWidth)
      : [0, tabWidth];

  const translateX = slideAnim.interpolate({
    inputRange: safeIndices,
    outputRange: safeOutputs,
    extrapolate: 'clamp',
  });

  const handleTabPress = (route: SlidingTabRoute, isFocused: boolean) => {
    if (emitter?.emit) {
      const event = emitter.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });
      if (!isFocused && !event?.defaultPrevented) {
        if (typeof navigateToTab === 'function') {
          navigateToTab(route.key);
        } else {
          descriptors?.[route.key]?.navigation?.navigate(route.name);
        }
      }
      return;
    }

    if (navigation?.emit && navigation?.navigate) {
      const event = navigation.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });
      if (!isFocused && !event?.defaultPrevented) {
        navigation.navigate(route.name);
      }
      return;
    }

    if (!isFocused) {
      router.replace(`/(tabs)/${route.name}` as never);
    }
  };

  return (
    <View
      onLayout={handleLayout}
      style={[
        styles.tabBarContainer,
        { paddingBottom: Math.max(insets.bottom, 8) },
      ]}
    >
      <View style={styles.tabBarTrack}>
        {tabWidth > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.activeSliderPill,
              {
                width: tabWidth,
                transform: [{ translateX }],
              },
            ]}
          />
        ) : null}

        {routes.map((route, idx) => {
          const isFocused = state.index === idx;
          const meta = TAB_ICONS[route.name] || {
            active: 'ellipse',
            inactive: 'ellipse-outline',
            label: route.name,
          };
          const badgeCount =
            route.name === 'connections'
              ? likesCount
              : route.name === 'messages'
                ? unreadMsgCount
                : 0;

          return (
            <Pressable
              key={route.key}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              onPress={() => handleTabPress(route, isFocused)}
              style={styles.tabItem}
            >
              <View style={styles.iconBox}>
                <Ionicons
                  name={isFocused ? meta.active : meta.inactive}
                  size={22}
                  color={isFocused ? Colors.primary : Colors.textSecondary}
                />
                {badgeCount > 0 ? (
                  <View style={styles.tabBadge}>
                    <Text style={styles.tabBadgeText}>
                      {badgeCount > 99 ? '99+' : badgeCount}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text
                style={[
                  styles.tabLabel,
                  isFocused && styles.tabLabelActive,
                ]}
                numberOfLines={1}
              >
                {meta.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  const { session, connections, conversations } = useApp();

  const likesReceivedCount = connections.filter((c) => c.kind === 'like_received').length;
  const unreadMessagesCount = conversations.reduce((acc, c) => acc + c.unreadCount, 0);

  const renderTabBar = useCallback(
    (props: unknown) => {
      const p = (props || {}) as ExpoTabsBarProps;
      return (
        <SlidingTabBar
          {...p}
          likesCount={likesReceivedCount}
          unreadMsgCount={unreadMessagesCount}
        />
      );
    },
    [likesReceivedCount, unreadMessagesCount],
  );

  if (!session) {
    return <Redirect href="/welcome" />;
  }

  if (session.onboardingStage !== 'complete') {
    if (session.onboardingStage === 2) {
      return <Redirect href="/onboarding/step2" />;
    }
    if (session.onboardingStage === 3) {
      return <Redirect href="/onboarding/step3" />;
    }
    return <Redirect href="/onboarding/step1" />;
  }

  return (
    <Tabs
      screenOptions={{ headerShown: false, animation: 'shift' }}
      tabBar={renderTabBar}
    >
      <Tabs.Screen name="discover" />
      <Tabs.Screen name="connections" />
      <Tabs.Screen name="messages" />
      <Tabs.Screen name="profile" />
      <Tabs.Screen name="explore" />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBarContainer: {
    backgroundColor: Colors.surface,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
    paddingHorizontal: 6,
    paddingTop: 6,
    ...Shadows.card,
  },
  tabBarTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
    height: 54,
  },
  activeSliderPill: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    left: 0,
    backgroundColor: Colors.surfaceTinted,
    borderRadius: Radii.lg,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: 54,
    gap: 2,
  },
  iconBox: {
    position: 'relative',
  },
  tabBadge: {
    position: 'absolute',
    top: -4,
    right: -10,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  tabBadgeText: {
    color: Colors.textOnPrimary,
    fontSize: 9,
    fontWeight: '700',
  },
  tabLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  tabLabelActive: {
    color: Colors.primary,
    fontWeight: '700',
  },
});
