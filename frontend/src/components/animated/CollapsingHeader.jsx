import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle } from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { colors } from '../../theme';
import { useAuthStore } from '../../store/authStore';

export default function CollapsingHeader({ scrollY, children, maxHeight = 100, minHeight = 50, style }) {
  const { isDark } = useAuthStore();
  const animatedStyle = useAnimatedStyle(() => {
    if (!scrollY) return {};
    const height = interpolate(
      scrollY.value,
      [0, maxHeight - minHeight],
      [maxHeight, minHeight],
      'clamp'
    );
    const opacity = interpolate(
      scrollY.value,
      [0, (maxHeight - minHeight) * 0.8],
      [1, 0.9],
      'clamp'
    );

    return {
      height,
      opacity,
    };
  });

  return (
    <Animated.View style={[styles.header, style, animatedStyle]}>
      <BlurView
        intensity={40}
        tint={isDark ? 'dark' : 'light'}
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: isDark ? colors.glassDark : colors.glassLight,
            borderBottomWidth: 1,
            borderBottomColor: isDark ? colors.glassDarkBorder : colors.glassLightBorder,
          }
        ]}
      />
      <View style={StyleSheet.absoluteFill}>
        {children}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  header: {
    overflow: 'hidden',
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
});
