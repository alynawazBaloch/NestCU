import React, { useState } from 'react';
import { StyleSheet, TextInput, View, Text } from 'react-native';
import Animated, { 
  useSharedValue, 
  useAnimatedStyle, 
  withTiming,
  interpolate,
} from 'react-native-reanimated';
import { colors, radii, spacing, typography } from '../../theme';
import { useAuthStore } from '../../store/authStore';

export default function AnimatedInput({ 
  label, 
  value, 
  onChangeText, 
  placeholder, 
  secureTextEntry, 
  error,
  style,
  ...props 
}) {
  const [focused, setFocused] = useState(false);
  const { isDark } = useAuthStore();
  const focusProgress = useSharedValue(value ? 1 : 0);

  const onFocus = () => {
    setFocused(true);
    focusProgress.value = withTiming(1, { duration: 200 });
  };

  const onBlur = () => {
    setFocused(false);
    if (!value) {
      focusProgress.value = withTiming(0, { duration: 200 });
    }
  };

  const inputStyle = useAnimatedStyle(() => {
    const borderColor = error 
      ? colors.danger 
      : withTiming(focused ? colors.primary : (isDark ? colors.glassDarkBorder : '#CBD5E1'));
    return {
      borderColor,
    };
  });

  const labelStyle = useAnimatedStyle(() => {
    const translateY = interpolate(
      focusProgress.value,
      [0, 1],
      [0, -28],
      'clamp'
    );
    const scale = interpolate(
      focusProgress.value,
      [0, 1],
      [1, 0.82],
      'clamp'
    );
    const labelColor = error 
      ? colors.danger 
      : (focused ? colors.primary : (isDark ? '#94A3B8' : '#64748B'));

    const labelBgColor = focused || value 
      ? (isDark ? colors.backgroundGradientDark[0] : '#FFFFFF') 
      : 'transparent';

    return {
      transform: [{ translateY }, { scale }],
      color: labelColor,
      backgroundColor: labelBgColor,
    };
  });

  return (
    <View style={[styles.container, style]}>
      <Animated.View style={[
        styles.inputWrapper, 
        props.multiline && styles.inputWrapperMultiline,
        { backgroundColor: isDark ? 'rgba(30, 41, 59, 0.85)' : '#FFFFFF' },
        inputStyle
      ]}>
        {/* Floating Label Container MUST have pointerEvents="none" so taps hit TextInput directly */}
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Animated.Text style={[styles.label, labelStyle]}>
            {label}
          </Animated.Text>
        </View>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          onFocus={onFocus}
          onBlur={onBlur}
          secureTextEntry={secureTextEntry}
          placeholder={focused ? placeholder : ''}
          placeholderTextColor={isDark ? '#94A3B8' : '#64748B'}
          style={[
            styles.input, 
            props.multiline && styles.inputMultiline,
            { color: isDark ? '#F8FAFC' : '#0F172A' }
          ]}
          {...props}
        />
      </Animated.View>
      {error && <Text style={styles.errorText}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: spacing.base,
  },
  inputWrapper: {
    borderWidth: 1,
    borderRadius: radii.md,
    minHeight: 56,
    paddingHorizontal: spacing.base,
    justifyContent: 'center',
    position: 'relative',
  },
  inputWrapperMultiline: {
    minHeight: 112,
    paddingTop: 18,
    paddingBottom: 10,
    justifyContent: 'flex-start',
  },
  label: {
    position: 'absolute',
    left: spacing.base,
    top: 17,
    ...typography.body,
    lineHeight: 20,
    includeFontPadding: false,
    paddingHorizontal: 4,
    paddingVertical: 1,
    zIndex: 1,
  },
  input: {
    minHeight: 44,
    ...typography.bodyLarge,
    lineHeight: 22,
    includeFontPadding: false,
    paddingTop: 12,
    paddingBottom: 4,
    fontWeight: '500',
  },
  inputMultiline: {
    minHeight: 84,
    paddingTop: 4,
    textAlignVertical: 'top',
  },
  errorText: {
    ...typography.bodySmall,
    lineHeight: 18,
    includeFontPadding: false,
    color: colors.danger,
    marginTop: spacing.xs,
    marginLeft: spacing.xs,
  },
});
