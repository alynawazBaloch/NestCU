import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  runOnJS,
  interpolate,
  Extrapolation,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { triggerHaptic } from '../../utils/haptics';

const TRIGGER_X = 48;
const MAX_DRAG_X = 72;

export default function SwipeToReplyRow({
  enabled = true,
  isDark = false,
  onSwipeReply,
  children,
}) {
  const translateX = useSharedValue(0);
  const triggered = useSharedValue(false);

  const fireReply = () => {
    onSwipeReply?.();
  };

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .enabled(enabled)
        .activeOffsetX([20, 999])
        .failOffsetY([-12, 12])
        .onUpdate((e) => {
          const clamped = Math.max(0, Math.min(MAX_DRAG_X, e.translationX));
          translateX.value = clamped;
          if (clamped >= TRIGGER_X && !triggered.value) {
            triggered.value = true;
            runOnJS(triggerHaptic)('selection');
          } else if (clamped < TRIGGER_X - 8 && triggered.value) {
            triggered.value = false;
          }
        })
        .onEnd(() => {
          if (triggered.value) {
            runOnJS(fireReply)();
          }
          triggered.value = false;
          translateX.value = withSpring(0, { damping: 18, stiffness: 260 });
        })
        .onFinalize(() => {
          triggered.value = false;
          translateX.value = withSpring(0, { damping: 18, stiffness: 260 });
        }),
    [enabled, onSwipeReply]
  );

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }],
  }));

  const iconStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.value, [8, TRIGGER_X], [0, 1], Extrapolation.CLAMP),
    transform: [
      {
        scale: interpolate(translateX.value, [8, TRIGGER_X], [0.6, 1], Extrapolation.CLAMP),
      },
    ],
  }));

  if (!enabled) {
    return <View>{children}</View>;
  }

  return (
    <View style={styles.wrapper}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.replyBadge,
          { backgroundColor: isDark ? 'rgba(10, 132, 255, 0.22)' : 'rgba(0, 122, 255, 0.14)' },
          iconStyle,
        ]}
      >
        <Ionicons name="arrow-undo" size={16} color={isDark ? '#0A84FF' : '#007AFF'} />
      </Animated.View>
      <GestureDetector gesture={panGesture}>
        <Animated.View style={rowStyle}>{children}</Animated.View>
      </GestureDetector>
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
    left: 6,
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
