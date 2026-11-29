import React from 'react';
import { BlurView } from 'expo-blur';
import { StyleSheet, View } from 'react-native';
import { colors, radii } from '../../theme';
import { useAuthStore } from '../../store/authStore';

export function GlassCard({ children, style, intensity = 30, radius = radii.md }) {
  const { isDark } = useAuthStore();
  const flattened = StyleSheet.flatten(style) || {};
  const resolvedRadius = flattened.borderRadius ?? radius;

  return (
    <View
      style={[
        {
          borderRadius: resolvedRadius,
          borderWidth: 1,
          borderColor: isDark ? colors.glassDarkBorder : '#E2E8F0',
          backgroundColor: isDark ? colors.glassDark : '#FFFFFF',
          shadowColor: isDark ? 'transparent' : '#0F172A',
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: isDark ? 0 : 0.06,
          shadowRadius: 8,
          elevation: isDark ? 0 : 2,
        },
        style,
      ]}
    >
      {/* Decorative BlurView clipped cleanly inside its own absolute layer so child text is never clipped */}
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: resolvedRadius,
            overflow: 'hidden',
          },
        ]}
      >
        <BlurView
          intensity={isDark ? intensity : 12}
          tint={isDark ? 'dark' : 'light'}
          style={StyleSheet.absoluteFill}
        />
      </View>
      {children}
    </View>
  );
}

export default GlassCard;
