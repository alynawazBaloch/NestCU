import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, withTiming, withSpring, useSharedValue } from 'react-native-reanimated';
import { colors, radii, spacing, typography } from '../../theme';
import { useAuthStore } from '../../store/authStore';
import { triggerHaptic } from '../../utils/haptics';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export default function FilterChip({ label, selected, onPress, style, textStyle, ...props }) {
  const { isDark } = useAuthStore();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => {
    const backgroundColor = withTiming(
      selected 
        ? '#181A1F'
        : (isDark ? 'rgba(30, 41, 59, 0.6)' : '#F1F5F9'),
      { duration: 200 }
    );
    const borderColor = withTiming(
      selected 
        ? '#181A1F'
        : (isDark ? 'rgba(255, 255, 255, 0.08)' : 'transparent'),
      { duration: 200 }
    );
    return {
      backgroundColor,
      borderColor,
      transform: [{ scale: scale.value }],
    };
  });

  const animatedTextStyle = useAnimatedStyle(() => {
    const color = withTiming(
      selected 
        ? '#FFFFFF' 
        : (isDark ? '#94A3B8' : '#64748B'),
      { duration: 200 }
    );
    return {
      color,
      fontWeight: selected ? '700' : '600',
    };
  });

  return (
    <AnimatedPressable
      onPressIn={() => {
        scale.value = withSpring(0.95);
      }}
      onPressOut={() => {
        scale.value = withSpring(1);
      }}
      onPress={(e) => {
        triggerHaptic('selection');
        if (onPress) onPress(e);
      }}
      style={[
        styles.chip, 
        selected && styles.selectedShadow,
        animatedStyle,
        style
      ]}
      {...props}
    >
      <Animated.Text style={[styles.text, animatedTextStyle, textStyle]}>
        {label}
      </Animated.Text>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radii.full,
    borderWidth: 1,
    marginRight: spacing.sm,
    alignSelf: 'flex-start',
    justifyContent: 'center',
    alignItems: 'center',
  },
  selectedShadow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 6,
    elevation: 2,
  },
  text: {
    fontSize: 13,
    letterSpacing: -0.1,
  },
});
