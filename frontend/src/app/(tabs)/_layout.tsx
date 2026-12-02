import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Redirect, Tabs } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../../store/AppContext';
import { Colors, Radii, Shadows } from '../../theme/tokens';

interface SlidingTabRoute {
  key: string;
  name: string;
}

interface CustomTabBarProps {
  state: { index: number; routes: SlidingTabRoute[] };
  navigation: {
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
  navigation,
  likesCount,
  unreadMsgCount,
}: CustomTabBarProps & { likesCount: number; unreadMsgCount: number }) {
  const insets = useSafeAreaInsets();
  const [barWidth, setBarWidth] = useState(0);
  const slideAnim = useRef(new Animated.Value(state.index)).current;

  const routeCount = state.routes.length || 5;
  const innerWidth = Math.max(0, barWidth - 12);
  const tabWidth = innerWidth / routeCount;

  useEffect(() => {
    Animated.timing(slideAnim, {
      toValue: state.index,
      duration: 210,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [state.index, slideAnim]);

  const handleLayout = (e: LayoutChangeEvent) => {
    setBarWidth(e.nativeEvent.layout.width);
  };

  const translateX =
    tabWidth > 0
      ? slideAnim.interpolate({
          inputRange: state.routes.map((_, i) => i),
          outputRange: state.routes.map((_, i) => i * tabWidth),
        })
      : 0;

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

        {state.routes.map((route, idx) => {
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

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              onPress={onPress}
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

  const likesReceivedCount = connections.filter((c) => c.kind === 'like_received').length;
  const unreadMessagesCount = conversations.reduce((acc, c) => acc + c.unreadCount, 0);

  return (
    <Tabs
      screenOptions={{ headerShown: false }}
      tabBar={(props: unknown) => {
        const p = props as CustomTabBarProps;
        return (
          <SlidingTabBar
            state={p.state}
            navigation={p.navigation}
            likesCount={likesReceivedCount}
            unreadMsgCount={unreadMessagesCount}
          />
        );
      }}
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
