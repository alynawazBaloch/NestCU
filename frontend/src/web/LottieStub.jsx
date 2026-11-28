import React, { forwardRef, useImperativeHandle, useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';

const LottieView = forwardRef(({ autoPlay = false, onAnimationFinish, style }, ref) => {
  useImperativeHandle(ref, () => ({
    play: () => {
      if (onAnimationFinish) {
        setTimeout(() => onAnimationFinish(false), 600);
      }
    },
    reset: () => {},
    pause: () => {},
  }));

  useEffect(() => {
    if (autoPlay && onAnimationFinish) {
      const timer = setTimeout(() => onAnimationFinish(false), 600);
      return () => clearTimeout(timer);
    }
  }, [autoPlay, onAnimationFinish]);

  return (
    <View style={[styles.badge, style]}>
      <Feather name="check-circle" size={64} color="#10B981" />
    </View>
  );
});

const styles = StyleSheet.create({
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default LottieView;
