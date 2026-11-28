import React from 'react';
import { Pressable } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { triggerHaptic } from '../../utils/haptics';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export default function PressableCard({ children, style, onPress, ...props }) {
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ scale: scale.value }],
    };
  });

  return (
    <AnimatedPressable
      style={[style, animatedStyle]}
      onPressIn={() => (scale.value = withSpring(0.96, { damping: 10, stiffness: 200 }))}
      onPressOut={() => (scale.value = withSpring(1))}
      onPress={(e) => {
        triggerHaptic('selection');
        if (onPress) onPress(e);
      }}
      {...props}
    >
      {children}
    </AnimatedPressable>
  );
}
