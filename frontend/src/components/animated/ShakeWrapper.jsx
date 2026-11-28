import React, { forwardRef, useImperativeHandle } from 'react';
import Animated, { 
  useSharedValue, 
  useAnimatedStyle, 
  withSequence, 
  withTiming 
} from 'react-native-reanimated';

const ShakeWrapper = forwardRef(({ children, style }, ref) => {
  const translateX = useSharedValue(0);

  useImperativeHandle(ref, () => ({
    shake: () => {
      // Disabled field shake animation
      translateX.value = 0;
    }
  }));

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ translateX: translateX.value }],
    };
  });

  return (
    <Animated.View style={[style, animatedStyle]}>
      {children}
    </Animated.View>
  );
});

export default ShakeWrapper;
