import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  useAnimatedReaction,
  withSpring,
  withSequence,
  withTiming,
  runOnJS,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Feather } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import HomeScreen from '../screens/home/HomeScreen';
import ExploreScreen from '../screens/explore/ExploreScreen';
import MyProfileScreen from '../screens/profile/MyProfileScreen';
import MessagesHubScreen from '../screens/messaging/MessagesHubScreen';
import BottomSheet from '../components/animated/BottomSheet';
import { useAuthStore } from '../store/authStore';
import { useTheme } from '../context/ThemeContext';
import { useSocket } from '../context/SocketContext';
import { useTabBarScroll } from '../context/TabBarScrollContext';
import api, { resolveMediaUrl } from '../utils/api';
import { colors, spacing, typography } from '../theme';
import { triggerHaptic } from '../utils/haptics';

const Tab = createBottomTabNavigator();

const EXPANDED_HEIGHT = 72;
const MINIMIZED_SIZE = 58;
const CAPSULE_BORDER = 1.5;
const INNER_INSET = 6;
const OUTER_MARGIN = 16;
const TAB_COUNT = 5;
const INNER_HEIGHT = EXPANDED_HEIGHT - CAPSULE_BORDER * 2;
const LENS_HEIGHT = INNER_HEIGHT - INNER_INSET * 2;

const LENS_SPRING = {
  damping: 18,
  stiffness: 240,
  mass: 0.65,
};

const MINIMIZE_SPRING = {
  damping: 20,
  stiffness: 220,
  mass: 0.75,
};

const TAB_CONFIG = {
  HomeTab: { label: 'Home', icon: 'home' },
  Explore: { label: 'Explore', icon: 'search' },
  PostTab: { label: 'Post', icon: 'plus-circle' },
  Messages: { label: 'Messages', icon: 'message-square' },
  Profile: { label: 'Profile', icon: 'user' },
};

function LiquidGlassTabBar({
  state,
  descriptors,
  navigation,
  onOpenPostSheet,
  isDark,
  activeColors,
  user,
  unreadMessagesCount,
}) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const { isTabBarMinimized, expandTabBar } = useTabBarScroll();

  const expandedWidth = Math.min(Math.max(windowWidth - OUTER_MARGIN * 2, 280), 440);
  const innerWidth = expandedWidth - CAPSULE_BORDER * 2;
  const slotWidth = (innerWidth - INNER_INSET * 2) / TAB_COUNT;

  const [avatarError, setAvatarError] = useState(false);
  const [scrubPreviewIndex, setScrubPreviewIndex] = useState(null);
  const [isMinimizedJS, setIsMinimizedJS] = useState(false);

  const lensX = useSharedValue(INNER_INSET + state.index * slotWidth);
  const lensWidth = useSharedValue(slotWidth);
  const lensScale = useSharedValue(1.03);
  const isScrubbing = useSharedValue(0);
  const scrubIndex = useSharedValue(state.index);

  useEffect(() => {
    setAvatarError(false);
  }, [user?.avatarUrl, state.index]);

  useAnimatedReaction(
    () => isTabBarMinimized.value,
    (val, prev) => {
      if (val !== prev) {
        runOnJS(setIsMinimizedJS)(val === 1);
      }
    },
    []
  );

  // Keep refractive lens aligned with active route when not actively scrubbing
  useEffect(() => {
    if (isScrubbing.value === 0) {
      lensWidth.value = withSpring(slotWidth, LENS_SPRING);
      lensX.value = withSpring(
        INNER_INSET + state.index * slotWidth,
        LENS_SPRING
      );
      scrubIndex.value = state.index;
    }
  }, [state.index, slotWidth, isScrubbing, lensWidth, lensX, scrubIndex]);

  const handleScrubHoverIndex = useCallback((idx) => {
    triggerHaptic('selection');
    setScrubPreviewIndex(idx);
  }, []);

  const commitTabIndex = useCallback(
    (idx) => {
      setScrubPreviewIndex(null);
      expandTabBar();

      const route = state.routes[idx];
      if (!route) return;

      lensScale.value = withSequence(
        withTiming(1.11, { duration: 110 }),
        withSpring(1.03, LENS_SPRING)
      );

      if (route.name === 'PostTab') {
        lensX.value = withSpring(
          INNER_INSET + state.index * slotWidth,
          LENS_SPRING
        );
        onOpenPostSheet?.();
        return;
      }

      lensX.value = withSpring(
        INNER_INSET + idx * slotWidth,
        LENS_SPRING
      );

      const isAlreadyFocused = state.index === idx;
      const event = navigation.emit({
        type: 'tabPress',
        target: route.key,
        canPreventDefault: true,
      });

      if (!isAlreadyFocused && !event.defaultPrevented) {
        navigation.navigate(route.name, route.params, { merge: true });
      }
    },
    [expandTabBar, lensScale, lensX, navigation, onOpenPostSheet, slotWidth, state.index, state.routes]
  );

  const composedGesture = useMemo(() => {
    const panGesture = Gesture.Pan()
      .minDistance(6)
      .onStart((e) => {
        if (isTabBarMinimized.value === 1) return;
        isScrubbing.value = 1;
        lensScale.value = withSpring(1.10, LENS_SPRING);

        const localX = e.x - CAPSULE_BORDER;
        const idx = Math.max(
          0,
          Math.min(TAB_COUNT - 1, Math.floor((localX - INNER_INSET) / slotWidth))
        );
        const targetX = Math.max(
          INNER_INSET,
          Math.min(
            INNER_INSET + slotWidth * (TAB_COUNT - 1),
            localX - slotWidth / 2
          )
        );
        lensX.value = targetX;
        scrubIndex.value = idx;
        runOnJS(handleScrubHoverIndex)(idx);
      })
      .onUpdate((e) => {
        if (isTabBarMinimized.value === 1) return;
        const localX = e.x - CAPSULE_BORDER;
        const targetX = Math.max(
          INNER_INSET,
          Math.min(
            INNER_INSET + slotWidth * (TAB_COUNT - 1),
            localX - slotWidth / 2
          )
        );
        lensX.value = targetX;

        const idx = Math.max(
          0,
          Math.min(TAB_COUNT - 1, Math.floor((localX - INNER_INSET) / slotWidth))
        );
        if (idx !== scrubIndex.value) {
          scrubIndex.value = idx;
          runOnJS(handleScrubHoverIndex)(idx);
        }
      })
      .onEnd((e) => {
        if (isTabBarMinimized.value === 1) return;
        const localX = e.x - CAPSULE_BORDER;
        const idx = Math.max(
          0,
          Math.min(TAB_COUNT - 1, Math.floor((localX - INNER_INSET) / slotWidth))
        );
        isScrubbing.value = 0;
        lensScale.value = withSpring(1.03, LENS_SPRING);
        runOnJS(commitTabIndex)(idx);
      })
      .onFinalize(() => {
        isScrubbing.value = 0;
        lensScale.value = withSpring(1.03, LENS_SPRING);
        runOnJS(setScrubPreviewIndex)(null);
      });

    const tapGesture = Gesture.Tap()
      .onBegin(() => {
        if (isTabBarMinimized.value === 1) return;
        lensScale.value = withSpring(1.10, LENS_SPRING);
      })
      .onEnd((e, success) => {
        if (!success) return;
        if (isTabBarMinimized.value === 1) {
          isTabBarMinimized.value = 0;
          runOnJS(triggerHaptic)('selection');
          return;
        }

        const localX = e.x - CAPSULE_BORDER;
        const idx = Math.max(
          0,
          Math.min(TAB_COUNT - 1, Math.floor((localX - INNER_INSET) / slotWidth))
        );
        runOnJS(triggerHaptic)('selection');
        runOnJS(commitTabIndex)(idx);
      })
      .onFinalize(() => {
        if (isScrubbing.value === 0) {
          lensScale.value = withSpring(1.03, LENS_SPRING);
        }
      });

    return Gesture.Exclusive(panGesture, tapGesture);
  }, [
    commitTabIndex,
    handleScrubHoverIndex,
    isScrubbing,
    isTabBarMinimized,
    lensScale,
    lensX,
    scrubIndex,
    slotWidth,
  ]);

  const capsuleAnimatedStyle = useAnimatedStyle(() => {
    const minimized = isTabBarMinimized.value === 1;
    return {
      width: withSpring(minimized ? MINIMIZED_SIZE : expandedWidth, MINIMIZE_SPRING),
      height: withSpring(minimized ? MINIMIZED_SIZE : EXPANDED_HEIGHT, MINIMIZE_SPRING),
    };
  });

  const expandedRowAnimatedStyle = useAnimatedStyle(() => {
    const minimized = isTabBarMinimized.value === 1;
    return {
      opacity: withTiming(minimized ? 0 : 1, { duration: minimized ? 110 : 200 }),
      transform: [{ scale: withSpring(minimized ? 0.84 : 1, MINIMIZE_SPRING) }],
    };
  });

  const minimizedBubbleAnimatedStyle = useAnimatedStyle(() => {
    const minimized = isTabBarMinimized.value === 1;
    return {
      opacity: withTiming(minimized ? 1 : 0, { duration: minimized ? 200 : 100 }),
      transform: [{ scale: withSpring(minimized ? 1 : 0.65, MINIMIZE_SPRING) }],
    };
  });

  const lensAnimatedStyle = useAnimatedStyle(() => {
    const scrubbing = isScrubbing.value === 1;
    return {
      width: lensWidth.value,
      transform: [{ translateX: lensX.value }, { scale: lensScale.value }],
      backgroundColor: scrubbing
        ? 'rgba(10, 12, 18, 0.94)'
        : 'rgba(15, 18, 25, 0.86)',
      borderColor: scrubbing
        ? 'rgba(255, 255, 255, 0.48)'
        : 'rgba(255, 255, 255, 0.24)',
    };
  });

  const resolvedTabAvatarUrl = resolveMediaUrl(user?.avatarUrl);
  const hasValidAvatar = Boolean(resolvedTabAvatarUrl && !avatarError);

  const bottomOffset = Math.max(insets.bottom + 8, OUTER_MARGIN);
  const activeRoute = state.routes[state.index];
  const activeMeta = TAB_CONFIG[activeRoute?.name] || { label: 'Home', icon: 'home' };

  const glassGradientColors = isDark
    ? ['rgba(15, 23, 42, 0.95)', 'rgba(15, 23, 42, 0.92)', 'rgba(30, 41, 59, 0.94)']
    : ['rgba(255, 255, 255, 0.92)', 'rgba(255, 255, 255, 0.85)', 'rgba(255, 255, 255, 0.90)'];

  const prismaticSweepColors = isDark
    ? ['rgba(56, 189, 248, 0.10)', 'rgba(15, 23, 42, 0.12)', 'rgba(255, 255, 255, 0.04)']
    : ['rgba(255, 255, 255, 0.45)', 'rgba(219, 234, 254, 0.12)', 'rgba(255, 255, 255, 0.20)'];

  const lensGlintColors = isDark
    ? ['rgba(56, 189, 248, 0.28)', 'rgba(37, 99, 235, 0.14)']
    : ['rgba(255, 255, 255, 0.24)', 'rgba(255, 255, 255, 0.03)'];

  const capsuleBorderColor = isDark
    ? 'rgba(255, 255, 255, 0.14)'
    : 'rgba(255, 255, 255, 0.92)';

  const specularColor = isDark
    ? 'rgba(255, 255, 255, 0.48)'
    : 'rgba(255, 255, 255, 1)';

  const bottomSpecularColor = isDark
    ? 'rgba(255, 255, 255, 0.22)'
    : 'rgba(255, 255, 255, 0.80)';

  return (
    <View
      pointerEvents="box-none"
      style={[styles.floatingWrapper, { bottom: bottomOffset }]}
    >
      <GestureDetector gesture={composedGesture}>
        <Animated.View
          style={[
            styles.shadowContainer,
            isDark ? styles.shadowDark : styles.shadowLight,
            capsuleAnimatedStyle,
          ]}
        >
          <View
            style={[
              styles.capsuleShell,
              { borderColor: capsuleBorderColor },
              Platform.OS === 'web'
                ? {
                    backdropFilter: isDark
                      ? 'blur(40px) saturate(210%) brightness(0.95)'
                      : 'blur(40px) saturate(220%) brightness(1.08)',
                    WebkitBackdropFilter: isDark
                      ? 'blur(40px) saturate(210%) brightness(0.95)'
                      : 'blur(40px) saturate(220%) brightness(1.08)',
                  }
                : null,
            ]}
          >
            {/* Base High-Intensity White Frosted Blur */}
            <BlurView
              intensity={100}
              tint={isDark ? 'dark' : 'light'}
              pointerEvents="none"
              style={StyleSheet.absoluteFill}
            />

            {/* Translucent Multi-Stop White Liquid Glass Fill */}
            <LinearGradient
              colors={glassGradientColors}
              locations={[0, 0.55, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 0, y: 1 }}
              pointerEvents="none"
              style={StyleSheet.absoluteFill}
            />

            {/* Diagonal Prismatic Liquid Refraction Sweep */}
            <LinearGradient
              colors={prismaticSweepColors}
              locations={[0, 0.45, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              pointerEvents="none"
              style={StyleSheet.absoluteFill}
            />

            {/* Inner Specular Rim Ring + Top & Bottom Reflections */}
            <View
              pointerEvents="none"
              style={[
                styles.innerSpecularRing,
                {
                  borderColor: isDark
                    ? 'rgba(255, 255, 255, 0.14)'
                    : 'rgba(255, 255, 255, 0.65)',
                },
              ]}
            />
            <View
              pointerEvents="none"
              style={[styles.topSpecularLine, { backgroundColor: specularColor }]}
            />
            <View
              pointerEvents="none"
              style={[styles.bottomSpecularLine, { backgroundColor: bottomSpecularColor }]}
            />

            {/* Expanded 5-Tab Liquid Glass Content */}
            <Animated.View
              pointerEvents={isMinimizedJS ? 'none' : 'auto'}
              style={[styles.expandedRow, expandedRowAnimatedStyle]}
            >
              {/* Active / Clicked Module Black Glass Pill with Zoom */}
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.refractiveLens,
                  styles.lensShadowDark,
                  Platform.OS === 'web'
                    ? {
                        backdropFilter: 'blur(22px) saturate(190%) brightness(0.85)',
                        WebkitBackdropFilter: 'blur(22px) saturate(190%) brightness(0.85)',
                      }
                    : null,
                  lensAnimatedStyle,
                ]}
              >
                <LinearGradient
                  colors={lensGlintColors}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  pointerEvents="none"
                  style={StyleSheet.absoluteFill}
                />
              </Animated.View>

              {state.routes.map((route, index) => {
                const { options } = descriptors[route.key];
                const meta = TAB_CONFIG[route.name] || {
                  label: options.title || route.name,
                  icon: 'circle',
                };
                const label = options.title || meta.label;
                const isHighlighted =
                  scrubPreviewIndex !== null
                    ? scrubPreviewIndex === index
                    : state.index === index;

                const tintColor = isHighlighted
                  ? (isDark ? '#38BDF8' : '#FFFFFF')
                  : isDark
                    ? '#94A3B8'
                    : '#64748B';

                const renderIcon = () => {
                  if (route.name === 'Profile' && hasValidAvatar) {
                    return (
                      <View
                        style={[
                          styles.profileThumbWrap,
                          {
                            borderColor: isHighlighted
                              ? '#FFFFFF'
                              : isDark
                                ? 'rgba(255,255,255,0.35)'
                                : 'rgba(15,23,42,0.2)',
                          },
                        ]}
                      >
                        <ExpoImage
                          source={{ uri: resolvedTabAvatarUrl }}
                          style={styles.profileThumbImg}
                          contentFit="cover"
                          transition={150}
                          onError={() => setAvatarError(true)}
                        />
                      </View>
                    );
                  }

                  return (
                    <View style={styles.iconSlot}>
                      <Feather name={meta.icon} size={21} color={tintColor} />
                      {route.name === 'Messages' && unreadMessagesCount > 0 ? (
                        <View
                          style={[
                            styles.unreadBadge,
                            { borderColor: isHighlighted ? '#0F172A' : isDark ? '#0F172A' : '#FFFFFF' },
                          ]}
                        >
                          <Text style={styles.unreadBadgeText} numberOfLines={1}>
                            {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  );
                };

                return (
                  <View
                    key={route.key}
                    accessibilityRole="button"
                    accessibilityState={isHighlighted ? { selected: true } : {}}
                    accessibilityLabel={options.tabBarAccessibilityLabel || label}
                    testID={options.tabBarButtonTestID}
                    style={[
                      styles.tabSlot,
                      { width: slotWidth },
                      isHighlighted && { transform: [{ scale: 1.07 }] },
                    ]}
                  >
                    {renderIcon()}
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.tabLabel,
                        {
                          color: tintColor,
                          fontWeight: isHighlighted ? '700' : '600',
                        },
                      ]}
                    >
                      {label}
                    </Text>
                  </View>
                );
              })}
            </Animated.View>

            {/* Minimized Compact Circular Bubble State */}
            <Animated.View
              pointerEvents={isMinimizedJS ? 'auto' : 'none'}
              style={[styles.minimizedCenter, minimizedBubbleAnimatedStyle]}
            >
              <View style={styles.minimizedIconBox}>
                {activeRoute?.name === 'Profile' && hasValidAvatar ? (
                  <View
                    style={[
                      styles.minimizedAvatarWrap,
                      { borderColor: isDark ? '#FFFFFF' : '#111827' },
                    ]}
                  >
                    <ExpoImage
                      source={{ uri: resolvedTabAvatarUrl }}
                      style={styles.profileThumbImg}
                      contentFit="cover"
                      onError={() => setAvatarError(true)}
                    />
                  </View>
                ) : (
                  <Feather
                    name={activeMeta.icon}
                    size={23}
                    color={isDark ? '#FFFFFF' : '#111827'}
                  />
                )}
                {unreadMessagesCount > 0 ? (
                  <View
                    style={[
                      styles.minimizedUnreadDot,
                      { borderColor: isDark ? '#0F172A' : '#FFFFFF' },
                    ]}
                  />
                ) : null}
              </View>
            </Animated.View>
          </View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

export default function MainTabNavigator({ navigation }) {
  const postSheetRef = useRef(null);
  const {
    user,
    unreadMessagesCount,
    setUnreadMessagesCount,
    incrementUnreadMessagesCount,
  } = useAuthStore();
  const { isDark, colors: activeColors } = useTheme();
  const { isConnected, on, off } = useSocket();

  const userId = (user?._id || user?.id)?.toString();

  useEffect(() => {
    if (!userId) return;
    let isMounted = true;

    api
      .get('/conversations')
      .then((res) => {
        if (!isMounted) return;
        const convs = res.data?.conversations || [];
        const totalUnread = convs.reduce((sum, conv) => {
          const count = conv?.unreadCounts?.[userId] || 0;
          return sum + (typeof count === 'number' ? count : 0);
        }, 0);
        setUnreadMessagesCount(totalUnread);
      })
      .catch(() => {
        // Non-blocking badge sync
      });

    return () => {
      isMounted = false;
    };
  }, [userId, setUnreadMessagesCount]);

  useEffect(() => {
    if (!userId || !isConnected) return;
    const handleNewMessage = (msg) => {
      const senderId = (msg?.sender?._id || msg?.sender)?.toString();
      if (senderId && senderId !== userId) {
        incrementUnreadMessagesCount();
      }
    };

    on('message:new', handleNewMessage);
    return () => {
      off('message:new', handleNewMessage);
    };
  }, [userId, isConnected, on, off, incrementUnreadMessagesCount]);

  const handlePostAction = (screenName) => {
    triggerHaptic('light');
    postSheetRef.current?.hide();
    navigation.navigate(screenName);
  };

  return (
    <View style={{ flex: 1 }}>
      <Tab.Navigator
        screenOptions={{
          headerShown: false,
        }}
        tabBar={(props) => (
          <LiquidGlassTabBar
            {...props}
            onOpenPostSheet={() => postSheetRef.current?.show()}
            isDark={isDark}
            activeColors={activeColors}
            user={user}
            unreadMessagesCount={unreadMessagesCount}
          />
        )}
      >
        <Tab.Screen
          name="HomeTab"
          component={HomeScreen}
          options={{ title: 'Home' }}
        />
        <Tab.Screen
          name="Explore"
          component={ExploreScreen}
          options={{ title: 'Explore' }}
        />
        <Tab.Screen
          name="PostTab"
          component={View}
          options={{ title: 'Post' }}
        />
        <Tab.Screen
          name="Messages"
          component={MessagesHubScreen}
          options={{ title: 'Messages' }}
        />
        <Tab.Screen
          name="Profile"
          component={MyProfileScreen}
          options={{ title: 'Profile' }}
        />
      </Tab.Navigator>

      {/* FAB Bottom Sheet */}
      <BottomSheet ref={postSheetRef} title="What would you like to post?">
        <View style={styles.sheetContent}>
          <TouchableOpacity
            style={[styles.actionItem, { borderBottomColor: activeColors.border }]}
            onPress={() => handlePostAction('PostRide')}
          >
            <Feather name="navigation" size={20} color={activeColors.primary} />
            <Text style={[styles.actionText, { color: activeColors.text }]}>Offer a Ride</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionItem, { borderBottomColor: activeColors.border }]}
            onPress={() => handlePostAction('AddHostel')}
          >
            <Feather name="home" size={20} color={activeColors.primary} />
            <Text style={[styles.actionText, { color: activeColors.text }]}>List a Hostel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionItem, { borderBottomColor: activeColors.border }]}
            onPress={() => handlePostAction('ListBook')}
          >
            <Feather name="book-open" size={20} color={activeColors.primary} />
            <Text style={[styles.actionText, { color: activeColors.text }]}>Sell/Exchange a Book</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.actionItem, { borderBottomWidth: 0 }]}
            onPress={() => handlePostAction('ListTechItem')}
          >
            <Feather name="cpu" size={20} color={activeColors.primary} />
            <Text style={[styles.actionText, { color: activeColors.text }]}>Resell Tech Item</Text>
          </TouchableOpacity>
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  floatingWrapper: {
    position: 'absolute',
    left: OUTER_MARGIN,
    right: OUTER_MARGIN,
    alignItems: 'center',
    zIndex: 100,
  },
  shadowContainer: {
    borderRadius: 999,
    overflow: 'visible',
  },
  shadowLight: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.16,
    shadowRadius: 28,
    elevation: 14,
  },
  shadowDark: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.52,
    shadowRadius: 28,
    elevation: 16,
  },
  capsuleShell: {
    flex: 1,
    borderRadius: 999,
    overflow: 'hidden',
    borderWidth: CAPSULE_BORDER,
  },
  innerSpecularRing: {
    position: 'absolute',
    top: 1,
    left: 1,
    right: 1,
    bottom: 1,
    borderRadius: 999,
    borderWidth: 1,
    zIndex: 2,
  },
  topSpecularLine: {
    position: 'absolute',
    top: 0,
    left: 24,
    right: 24,
    height: 1.5,
    opacity: 0.95,
    zIndex: 3,
  },
  bottomSpecularLine: {
    position: 'absolute',
    bottom: 0,
    left: 28,
    right: 28,
    height: 1,
    opacity: 0.85,
    zIndex: 3,
  },
  expandedRow: {
    height: INNER_HEIGHT,
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: INNER_INSET,
    position: 'relative',
  },
  refractiveLens: {
    position: 'absolute',
    top: INNER_INSET,
    height: LENS_HEIGHT,
    left: 0,
    borderRadius: 999,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  lensShadowLight: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.10,
    shadowRadius: 10,
    elevation: 3,
  },
  lensShadowDark: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.4,
    shadowRadius: 10,
    elevation: 4,
  },
  tabSlot: {
    height: LENS_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  iconSlot: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  profileThumbWrap: {
    width: 22,
    height: 22,
    borderRadius: 999,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  profileThumbImg: {
    width: '100%',
    height: '100%',
  },
  unreadBadge: {
    position: 'absolute',
    top: -3,
    right: -7,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 999,
    backgroundColor: colors.accent,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
    lineHeight: 11,
  },
  tabLabel: {
    fontSize: 10.5,
    lineHeight: 13,
    marginTop: 3,
    letterSpacing: -0.1,
  },
  minimizedCenter: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  minimizedIconBox: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  minimizedAvatarWrap: {
    width: 26,
    height: 26,
    borderRadius: 999,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  minimizedUnreadDot: {
    position: 'absolute',
    top: -1,
    right: -1,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.accent,
    borderWidth: 1.5,
  },
  sheetContent: { paddingVertical: spacing.sm },
  actionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.base,
    paddingVertical: spacing.base,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  actionText: { ...typography.bodyLarge, color: colors.text, fontWeight: '600' },
});
