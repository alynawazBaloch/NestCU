import React from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '../../theme';
import { useAuthStore } from '../../store/authStore';

export default function AnimatedScreen({ children, style, scrollable = true, ...props }) {
  const { isDark } = useAuthStore();
  const gradientColors = isDark ? colors.backgroundGradientDark : colors.backgroundGradient;

  if (scrollable) {
    return (
      <View style={styles.container}>
        <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />
        <Animated.ScrollView
          entering={FadeInDown.duration(300).springify()}
          style={[styles.scrollStyle, style]}
          keyboardShouldPersistTaps="handled"
          {...props}
        >
          {children}
        </Animated.ScrollView>
      </View>
    );
  }
  return (
    <View style={styles.container}>
      <LinearGradient colors={gradientColors} style={StyleSheet.absoluteFill} />
      <Animated.View
        entering={FadeInDown.duration(300).springify()}
        style={[styles.scrollStyle, style]}
        {...props}
      >
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollStyle: {
    flex: 1,
    backgroundColor: 'transparent',
  },
});
