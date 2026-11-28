import React, { useEffect, forwardRef, useImperativeHandle, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { 
  useSharedValue, 
  useAnimatedStyle, 
  withSpring, 
  withTiming, 
  runOnJS 
} from 'react-native-reanimated';
import { colors, radii, spacing, typography, shadows } from '../../theme';
import { triggerHaptic } from '../../utils/haptics';

const Toast = forwardRef((props, ref) => {
  const [message, setMessage] = useState('');
  const [type, setType] = useState('info'); // 'info' | 'success' | 'error' | 'warning'
  const [visible, setVisible] = useState(false);

  const translateY = useSharedValue(-150);
  const opacity = useSharedValue(0);

  const animatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ translateY: translateY.value }],
      opacity: opacity.value,
    };
  });

  useImperativeHandle(ref, () => ({
    show: (msg, toastType = 'info') => {
      setMessage(msg);
      setType(toastType);
      setVisible(true);

      if (toastType === 'success') triggerHaptic('success');
      else if (toastType === 'error') triggerHaptic('error');
      else if (toastType === 'warning') triggerHaptic('warning');
      else triggerHaptic('light');

      translateY.value = withSpring(50, { damping: 15 });
      opacity.value = withTiming(1, { duration: 250 });

      // Auto-dismiss
      setTimeout(() => {
        dismiss();
      }, 3000);
    },
    hide: () => {
      dismiss();
    }
  }));

  const dismiss = () => {
    translateY.value = withTiming(-150, { duration: 250 });
    opacity.value = withTiming(0, { duration: 250 }, () => {
      runOnJS(setVisible)(false);
    });
  };

  if (!visible) return null;

  const getBgColor = () => {
    switch (type) {
      case 'success': return colors.accentLight;
      case 'error': return colors.dangerLight;
      case 'warning': return colors.warningLight;
      case 'info':
      default:
        return colors.primaryLight;
    }
  };

  const getTextColor = () => {
    switch (type) {
      case 'success': return colors.accent;
      case 'error': return colors.danger;
      case 'warning': return colors.warning;
      case 'info':
      default:
        return colors.primary;
    }
  };

  return (
    <Animated.View style={[styles.container, { backgroundColor: getBgColor() }, animatedStyle]}>
      <Text style={[styles.text, { color: getTextColor() }]}>{message}</Text>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: spacing.lg,
    right: spacing.lg,
    padding: spacing.base,
    borderRadius: radii.md,
    zIndex: 9999,
    flexDirection: 'row',
    alignItems: 'center',
    ...shadows.elevated,
  },
  text: {
    ...typography.body,
    fontWeight: '600',
    textAlign: 'center',
    flex: 1,
  },
});

export default Toast;
