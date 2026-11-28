import React from 'react';
import { Pressable, StyleSheet, Text, ActivityIndicator, View } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withSpring } from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { Feather } from '@expo/vector-icons';
import { colors, typography, radii, spacing, shadows } from '../../theme';
import { useAuthStore } from '../../store/authStore';
import { triggerHaptic } from '../../utils/haptics';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export default function AnimatedButton({ 
  title, 
  onPress, 
  variant = 'dark', // 'dark' | 'primary' | 'secondary' | 'outline' | 'danger'
  icon = null, // Feather icon name e.g. 'send', 'arrow-right'
  iconPosition = 'right', // 'right' | 'left'
  loading = false, 
  disabled = false,
  style, 
  textStyle,
  pill = true,
  ...props 
}) {
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);
  const { isDark } = useAuthStore();

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ scale: scale.value }],
      opacity: opacity.value,
    };
  });

  const getVariantStyles = () => {
    if (disabled) {
      return {
        bg: '#E2E8F0',
        text: '#94A3B8',
        iconColor: '#94A3B8'
      };
    }
    switch (variant) {
      case 'dark':
        return { 
          bg: '#181A1F', 
          text: '#FFFFFF',
          iconColor: '#FFFFFF',
          shadow: true
        };
      case 'secondary':
      case 'outline':
        return { 
          bg: isDark ? colors.glassDark : colors.glassLight, 
          text: isDark ? '#fff' : colors.primary,
          iconColor: isDark ? '#fff' : colors.primary,
          border: isDark ? colors.glassDarkBorder : colors.glassLightBorder
        };
      case 'danger':
        return { bg: colors.danger, text: '#fff', iconColor: '#fff' };
      case 'primary':
        return { bg: colors.primary, text: '#fff', iconColor: '#fff' };
      default:
        return { bg: '#181A1F', text: '#FFFFFF', iconColor: '#FFFFFF', shadow: true };
    }
  };

  const vStyles = getVariantStyles();

  return (
    <AnimatedPressable
      style={[
        styles.button, 
        pill && styles.pillButton,
        { backgroundColor: vStyles.bg },
        vStyles.border && { borderWidth: 1, borderColor: vStyles.border },
        vStyles.shadow && styles.darkShadow,
        style, 
        animatedStyle
      ]}
      onPressIn={() => {
        if (!disabled && !loading) {
          scale.value = withSpring(0.96, { damping: 12, stiffness: 220 });
          opacity.value = withSpring(0.9);
        }
      }}
      onPressOut={() => {
        if (!disabled && !loading) {
          scale.value = withSpring(1);
          opacity.value = withSpring(1);
        }
      }}
      onPress={(e) => {
        if (!disabled && !loading) {
          triggerHaptic('light');
          if (onPress) onPress(e);
        }
      }}
      disabled={disabled || loading}
      {...props}
    >
      {(variant === 'secondary' || variant === 'outline') && (
        <BlurView
          intensity={30}
          tint={isDark ? 'dark' : 'light'}
          style={StyleSheet.absoluteFill}
        />
      )}
      {loading ? (
        <ActivityIndicator color={vStyles.text} size="small" />
      ) : (
        <View style={styles.contentRow}>
          {icon && iconPosition === 'left' && (
            <Feather name={icon} size={18} color={vStyles.iconColor} style={{ marginRight: 8 }} />
          )}
          <Text style={[styles.text, { color: vStyles.text }, textStyle]}>
            {title}
          </Text>
          {icon && iconPosition === 'right' && (
            <Feather name={icon} size={18} color={vStyles.iconColor} style={{ marginLeft: 8 }} />
          )}
        </View>
      )}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  button: {
    paddingVertical: 14,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
    overflow: 'hidden',
  },
  pillButton: {
    borderRadius: radii.full,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: {
    ...typography.bodyLarge,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  darkShadow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 3,
  },
});
