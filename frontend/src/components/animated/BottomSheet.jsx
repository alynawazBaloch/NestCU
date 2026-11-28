import React, { forwardRef, useImperativeHandle, useState } from 'react';
import { StyleSheet, View, Text, Pressable, Dimensions } from 'react-native';
import { BlurView } from 'expo-blur';
import { Feather } from '@expo/vector-icons';
import Animated, { 
  useSharedValue, 
  useAnimatedStyle, 
  withSpring, 
  withTiming, 
  runOnJS 
} from 'react-native-reanimated';
import { colors, radii, spacing, typography } from '../../theme';
import { useAuthStore } from '../../store/authStore';

const { height: SCREEN_HEIGHT } = Dimensions.get('window');

const BottomSheet = forwardRef(({ title, children }, ref) => {
  const [visible, setVisible] = useState(false);
  const translateY = useSharedValue(SCREEN_HEIGHT);
  const { isDark } = useAuthStore();

  useImperativeHandle(ref, () => ({
    show: () => {
      setVisible(true);
      translateY.value = withTiming(0, { duration: 250 });
    },
    hide: () => {
      dismiss();
    }
  }));

  const dismiss = () => {
    translateY.value = withTiming(SCREEN_HEIGHT, { duration: 250 }, () => {
      runOnJS(setVisible)(false);
    });
  };

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ translateY: translateY.value }],
    };
  });

  if (!visible) return null;

  return (
    <View style={styles.overlay}>
      <Pressable style={styles.backdrop} onPress={dismiss} />
      <Animated.View style={[styles.sheet, animatedStyle]}>
        <BlurView
          intensity={50}
          tint={isDark ? 'dark' : 'light'}
          style={[
            StyleSheet.absoluteFill,
            {
              borderTopLeftRadius: radii.xl,
              borderTopRightRadius: radii.xl,
              backgroundColor: isDark ? colors.glassDark : colors.glassLight,
              borderWidth: 1,
              borderColor: isDark ? colors.glassDarkBorder : colors.glassLightBorder,
              borderBottomWidth: 0,
            }
          ]}
        />
        <View style={styles.sheetInner}>
          <View style={styles.header}>
            <View style={[styles.indicator, { backgroundColor: isDark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.1)' }]} />
            <View style={styles.titleRow}>
              {title ? <Text style={[styles.title, { color: isDark ? '#F1F5F9' : colors.text }]}>{title}</Text> : <View style={{ flex: 1 }} />}
              <Pressable onPress={dismiss} style={styles.closeBtn} hitSlop={12}>
                <View style={[styles.closeCircle, { backgroundColor: isDark ? 'rgba(255,255,255,0.1)' : '#F1F5F9' }]}>
                  <Feather name="x" size={16} color={isDark ? '#FFFFFF' : '#181A1F'} />
                </View>
              </Pressable>
            </View>
          </View>
          <View style={styles.content}>
            {children}
          </View>
        </View>
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
    zIndex: 999,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.overlay,
  },
  sheet: {
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    maxHeight: SCREEN_HEIGHT * 0.8,
    overflow: 'hidden',
  },
  sheetInner: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.xxxl,
  },
  header: {
    alignItems: 'center',
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  indicator: {
    width: 40,
    height: 4,
    borderRadius: radii.full,
    marginBottom: spacing.sm,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    paddingTop: spacing.xs,
  },
  title: {
    ...typography.h3,
    fontWeight: '700',
    flex: 1,
  },
  closeBtn: {
    padding: 4,
    marginLeft: spacing.sm,
  },
  closeCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingVertical: spacing.md,
  },
});

export default BottomSheet;
