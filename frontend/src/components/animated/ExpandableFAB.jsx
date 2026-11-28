import React, { useState } from 'react';
import { View, StyleSheet, TouchableOpacity, Text } from 'react-native';
import Animated, { 
  useSharedValue, 
  useAnimatedStyle, 
  withSpring, 
} from 'react-native-reanimated';
import { colors, radii, spacing, shadows } from '../../theme';

const AnimatedTouch = Animated.createAnimatedComponent(TouchableOpacity);

export default function ExpandableFAB({ actions = [], mainIcon = '+', style }) {
  const [expanded, setExpanded] = useState(false);
  const rotation = useSharedValue(0);
  const openProgress = useSharedValue(0);

  const toggleExpand = () => {
    const isExpanded = !expanded;
    setExpanded(isExpanded);
    rotation.value = withSpring(isExpanded ? 45 : 0);
    openProgress.value = withSpring(isExpanded ? 1 : 0, { damping: 15 });
  };

  const mainButtonStyle = useAnimatedStyle(() => {
    return {
      transform: [{ rotate: `${rotation.value}deg` }],
    };
  });

  return (
    <View style={[styles.container, style]}>
      {/* Child buttons overlay */}
      {actions.map((action, index) => {
        const childStyle = useAnimatedStyle(() => {
          const translateY = openProgress.value * -((index + 1) * 65);
          const opacity = openProgress.value;
          const scale = openProgress.value;
          return {
            transform: [{ translateY }, { scale }],
            opacity,
          };
        });

        return (
          <AnimatedTouch
            key={index}
            style={[styles.childButton, childStyle]}
            onPress={() => {
              toggleExpand();
              action.onPress();
            }}
          >
            {action.icon}
          </AnimatedTouch>
        );
      })}

      {/* Main button */}
      <AnimatedTouch
        style={[styles.mainButton, mainButtonStyle]}
        onPress={toggleExpand}
        activeOpacity={0.8}
      >
        <Text style={styles.mainIconText}>{mainIcon}</Text>
      </AnimatedTouch>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: spacing.xxl,
    right: spacing.xl,
    alignItems: 'center',
    zIndex: 99,
  },
  mainButton: {
    width: 56,
    height: 56,
    borderRadius: radii.full,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.elevated,
  },
  mainIconText: {
    color: '#fff',
    fontSize: 24,
    fontWeight: 'bold',
  },
  childButton: {
    position: 'absolute',
    width: 48,
    height: 48,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: colors.border,
    borderWidth: 1,
    ...shadows.card,
  },
});
