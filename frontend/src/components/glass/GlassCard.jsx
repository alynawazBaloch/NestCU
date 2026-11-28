import React from 'react';
import { BlurView } from 'expo-blur';
import { StyleSheet, View } from 'react-native';
import { colors, radii } from '../../theme';
import { useAuthStore } from '../../store/authStore';

export function GlassCard({ children, style, intensity = 40, radius = radii.lg }) {
  const { isDark } = useAuthStore();
  return (
    <View style={[styles.wrap, { borderRadius: radius }, style]}>
      {/* Decorative BlurView layer MUST have pointerEvents="none" so touches pass to interactive children */}
      <BlurView
        intensity={intensity}
        tint={isDark ? 'dark' : 'light'}
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: radius,
            backgroundColor: isDark ? colors.glassDark : colors.glassLight,
          },
        ]}
      />
      <View
        style={{
          borderRadius: radius,
          borderWidth: 1,
          borderColor: isDark ? colors.glassDarkBorder : colors.glassLightBorder,
          overflow: 'hidden',
        }}
      >
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { overflow: 'hidden' },
});

export default GlassCard;
