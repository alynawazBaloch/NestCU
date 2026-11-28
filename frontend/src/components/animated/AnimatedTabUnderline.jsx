import React from 'react';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { colors } from '../../theme';

export default function AnimatedTabUnderline({ width, position, style }) {
  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ translateX: withTiming(position, { duration: 200 }) }],
      width: withTiming(width, { duration: 200 }),
    };
  });

  return (
    <Animated.View
      style={[
        {
          height: 3,
          backgroundColor: colors.primary,
          position: 'absolute',
          bottom: 0,
        },
        style,
        animatedStyle,
      ]}
    />
  );
}
