import React from 'react';
import Animated, { FadeInRight } from 'react-native-reanimated';

export default function AnimatedListItem({ children, index, style, ...props }) {
  return (
    <Animated.View
      entering={FadeInRight.delay(index * 60).springify()}
      style={style}
      {...props}
    >
      {children}
    </Animated.View>
  );
}
