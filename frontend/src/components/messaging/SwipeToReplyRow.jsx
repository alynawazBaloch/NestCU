import { useRef } from 'react';
import { Animated, PanResponder, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';

const TRIGGER_DISTANCE = 48;
const MAX_SWIPE_DISTANCE = 68;

const applyResistance = (dx) => {
  const abs = Math.abs(dx);
  const damped = abs <= MAX_SWIPE_DISTANCE
    ? abs
    : MAX_SWIPE_DISTANCE + (abs - MAX_SWIPE_DISTANCE) * 0.15;
  const clamped = Math.min(MAX_SWIPE_DISTANCE, damped);
  return dx >= 0 ? clamped : -clamped;
};

export default function SwipeToReplyRow({
  enabled = true,
  isDark = false,
  onSwipeReply,
  children,
}) {
  const translateX = useRef(new Animated.Value(0)).current;
  const triggeredRef = useRef(false);
  const enabledRef = useRef(enabled);
  const onSwipeReplyRef = useRef(onSwipeReply);
  enabledRef.current = enabled;
  onSwipeReplyRef.current = onSwipeReply;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, gs) =>
        Boolean(enabledRef.current) &&
        Math.abs(gs.dx) > 12 &&
        Math.abs(gs.dx) > Math.abs(gs.dy) * 1.5,
      onMoveShouldSetPanResponderCapture: () => false,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        triggeredRef.current = false;
      },
      onPanResponderMove: (_, gs) => {
        if (!enabledRef.current) return;
        const nextX = applyResistance(gs.dx);
        translateX.setValue(nextX);

        if (Math.abs(gs.dx) >= TRIGGER_DISTANCE && !triggeredRef.current) {
          triggeredRef.current = true;
          try {
            Haptics?.impactAsync?.(Haptics.ImpactFeedbackStyle.Light);
          } catch {
            // Ignore haptic unavailability on unsupported devices
          }
        } else if (Math.abs(gs.dx) < TRIGGER_DISTANCE - 8 && triggeredRef.current) {
          triggeredRef.current = false;
        }
      },
      onPanResponderRelease: (_, gs) => {
        const shouldTrigger = triggeredRef.current || Math.abs(gs.dx) >= TRIGGER_DISTANCE;
        triggeredRef.current = false;
        Animated.spring(translateX, {
          toValue: 0,
          tension: 220,
          friction: 22,
          useNativeDriver: true,
        }).start();
        if (shouldTrigger) {
          onSwipeReplyRef.current?.();
        }
      },
      onPanResponderTerminate: () => {
        triggeredRef.current = false;
        Animated.spring(translateX, {
          toValue: 0,
          tension: 220,
          friction: 22,
          useNativeDriver: true,
        }).start();
      },
    })
  ).current;

  if (!enabled) {
    return <View>{children}</View>;
  }

  const iosBlue = isDark ? '#0A84FF' : '#007AFF';
  const badgeBg = isDark ? 'rgba(10, 132, 255, 0.22)' : 'rgba(0, 122, 255, 0.14)';

  const leftBadgeStyle = {
    opacity: translateX.interpolate({
      inputRange: [0, 12, TRIGGER_DISTANCE],
      outputRange: [0, 0, 1],
      extrapolate: 'clamp',
    }),
    transform: [
      {
        scale: translateX.interpolate({
          inputRange: [0, 12, TRIGGER_DISTANCE],
          outputRange: [0.55, 0.55, 1],
          extrapolate: 'clamp',
        }),
      },
    ],
  };

  const rightBadgeStyle = {
    opacity: translateX.interpolate({
      inputRange: [-TRIGGER_DISTANCE, -12, 0],
      outputRange: [1, 0, 0],
      extrapolate: 'clamp',
    }),
    transform: [
      {
        scale: translateX.interpolate({
          inputRange: [-TRIGGER_DISTANCE, -12, 0],
          outputRange: [1, 0.55, 0.55],
          extrapolate: 'clamp',
        }),
      },
    ],
  };

  return (
    <View style={styles.wrapper} {...panResponder.panHandlers}>
      <Animated.View
        pointerEvents="none"
        style={[styles.replyBadge, styles.leftBadge, { backgroundColor: badgeBg }, leftBadgeStyle]}
      >
        <Ionicons name="arrow-undo" size={16} color={iosBlue} />
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[styles.replyBadge, styles.rightBadge, { backgroundColor: badgeBg }, rightBadgeStyle]}
      >
        <Ionicons name="arrow-undo" size={16} color={iosBlue} />
      </Animated.View>

      <Animated.View style={{ transform: [{ translateX }] }}>{children}</Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    justifyContent: 'center',
  },
  replyBadge: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  leftBadge: {
    left: 8,
  },
  rightBadge: {
    right: 8,
  },
});
