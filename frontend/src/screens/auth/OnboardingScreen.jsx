import React, { useState, useRef, useEffect } from 'react';
import { StyleSheet, View, Text, FlatList, Dimensions, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { 
  useSharedValue, 
  useAnimatedStyle, 
  withTiming, 
  withRepeat, 
  withSequence,
  withDelay,
  Easing 
} from 'react-native-reanimated';
import Svg, { Rect, Circle, Path, G } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { colors, typography, spacing, radii } from '../../theme';
import AnimatedButton from '../../components/animated/AnimatedButton';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

// SVG Slide 1: Car gliding along the road
const Slide1SVG = () => {
  const carTranslateX = useSharedValue(-6);

  useEffect(() => {
    carTranslateX.value = withRepeat(
      withSequence(
        withTiming(6, { duration: 1200 }),
        withTiming(-6, { duration: 1200 })
      ),
      -1,
      true
    );
  }, []);

  const animatedCarStyle = useAnimatedStyle(() => {
    return {
      transform: [{ translateX: carTranslateX.value }],
    };
  });

  return (
    <View style={styles.svgContainer}>
      <Animated.View style={animatedCarStyle}>
        <Svg width={240} height={180} viewBox="0 0 240 180" fill="none">
          {/* Background road */}
          <Path d="M10 140 H230" stroke={colors.border} strokeWidth="4" strokeLinecap="round" />
          
          {/* Car Body */}
          <Path 
            d="M30 110 H210 V125 C210 128, 208 130, 205 130 H35 C32 130, 30 128, 30 125 Z" 
            fill={colors.primary} 
          />
          <Path 
            d="M50 110 L70 75 H160 L180 110 Z" 
            fill={colors.primaryLight} 
            stroke={colors.primary} 
            strokeWidth="3" 
          />
          
          {/* Windows */}
          <Path d="M73 80 H110 V105 H57 Z" fill="#FFFFFF" />
          <Path d="M120 80 H157 L171 105 H120 Z" fill="#FFFFFF" />

          {/* Wheels */}
          <G origin="75, 125">
            <Circle cx="75" cy="125" r="22" fill={colors.text} />
            <Circle cx="75" cy="125" r="16" fill="#FFFFFF" />
            <Path d="M75 109 V141" stroke={colors.textSecondary} strokeWidth="3" />
            <Path d="M59 125 H91" stroke={colors.textSecondary} strokeWidth="3" />
            <Circle cx="75" cy="125" r="5" fill={colors.primary} />
          </G>

          <G origin="165, 125">
            <Circle cx="165" cy="125" r="22" fill={colors.text} />
            <Circle cx="165" cy="125" r="16" fill="#FFFFFF" />
            <Path d="M165 109 V141" stroke={colors.textSecondary} strokeWidth="3" />
            <Path d="M149 125 H181" stroke={colors.textSecondary} strokeWidth="3" />
            <Circle cx="165" cy="125" r="5" fill={colors.primary} />
          </G>
        </Svg>
      </Animated.View>
    </View>
  );
};

// SVG Slide 2: Hostel building with glowing ambiance
const Slide2SVG = ({ isActive }) => {
  const buildingPulse = useSharedValue(0.95);

  useEffect(() => {
    if (isActive) {
      buildingPulse.value = withRepeat(
        withSequence(
          withTiming(1.02, { duration: 1000 }),
          withTiming(0.98, { duration: 1000 })
        ),
        -1,
        true
      );
    } else {
      buildingPulse.value = 1;
    }
  }, [isActive]);

  const animatedBuildingStyle = useAnimatedStyle(() => ({
    transform: [{ scale: buildingPulse.value }],
  }));

  return (
    <View style={styles.svgContainer}>
      <Animated.View style={animatedBuildingStyle}>
        <Svg width={240} height={180} viewBox="0 0 240 180" fill="none">
          {/* Ground */}
          <Path d="M10 160 H230" stroke={colors.border} strokeWidth="4" strokeLinecap="round" />

          {/* Building outline */}
          <Rect x="70" y="30" width="100" height="130" rx="8" fill={colors.dark.surface} />
          <Rect x="60" y="150" width="120" height="10" fill={colors.dark.surfaceAlt} />

          {/* Building door */}
          <Rect x="105" y="120" width="30" height="40" rx="2" fill={colors.textSecondary} />
          <Circle cx="112" cy="140" r="2" fill="#FFFFFF" />

          {/* Windows - base */}
          <Rect x="85" y="45" width="25" height="25" rx="3" fill="#334155" />
          <Rect x="130" y="45" width="25" height="25" rx="3" fill="#334155" />
          <Rect x="85" y="80" width="25" height="25" rx="3" fill="#334155" />
          <Rect x="130" y="80" width="25" height="25" rx="3" fill="#334155" />

          {/* Lit Windows */}
          <Rect x="85" y="45" width="25" height="25" rx="3" fill={colors.warning} opacity={0.9} />
          <Rect x="130" y="45" width="25" height="25" rx="3" fill={colors.warning} opacity={0.9} />
          <Rect x="85" y="80" width="25" height="25" rx="3" fill={colors.warning} opacity={0.7} />
          <Rect x="130" y="80" width="25" height="25" rx="3" fill={colors.warning} opacity={0.7} />
        </Svg>
      </Animated.View>
    </View>
  );
};

// SVG Slide 3: Sparkly books and laptop
const Slide3SVG = ({ isActive }) => {
  const floatOffset = useSharedValue(0);

  useEffect(() => {
    if (isActive) {
      floatOffset.value = withRepeat(
        withSequence(
          withTiming(-8, { duration: 900 }),
          withTiming(0, { duration: 900 })
        ),
        -1,
        true
      );
    } else {
      floatOffset.value = 0;
    }
  }, [isActive]);

  const floatStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: floatOffset.value }],
  }));

  return (
    <View style={styles.svgContainer}>
      <Animated.View style={floatStyle}>
        <Svg width={240} height={180} viewBox="0 0 240 180" fill="none">
          {/* Table */}
          <Path d="M20 145 H220" stroke={colors.border} strokeWidth="4" strokeLinecap="round" />

          {/* Laptop */}
          <Path d="M70 140 H170 L175 143 H65 Z" fill={colors.textSecondary} />
          <Rect x="78" y="90" width="84" height="50" rx="4" fill={colors.primary} />
          <Rect x="83" y="95" width="74" height="40" fill={colors.primaryLight} />

          {/* Book */}
          <Path d="M40 140 H65 V125 H40 Z" fill={colors.accent} />
          <Path d="M38 140 H67 V143 H38 Z" fill={colors.accentLight} />
          
          {/* Floating Sparkles (SVG Star paths) */}
          <Path 
            d="M70 70 L72 74 L76 75 L72 76 L70 80 L68 76 L64 75 L68 74 Z" 
            fill={colors.warning} 
          />
          <Path 
            d="M170 65 L172 70 L177 71 L172 72 L170 77 L168 72 L163 71 L168 70 Z" 
            fill={colors.warning} 
          />
          <Path 
            d="M120 50 L121.5 53 L125 54 L121.5 55 L120 58 L118.5 55 L115 54 L118.5 53 Z" 
            fill={colors.warning} 
          />
        </Svg>
      </Animated.View>
    </View>
  );
};

export default function OnboardingScreen({ navigation }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const flatListRef = useRef(null);

  const slides = [
    {
      key: '1',
      title: 'Share Rides Safely',
      description: 'Find verified campus peers for your daily commute.',
      component: <Slide1SVG />
    },
    {
      key: '2',
      title: 'Discover Student Hostels.',
      description: 'Browse verified student listings close to campus.',
      component: <Slide2SVG isActive={activeIndex === 1} />
    },
    {
      key: '3',
      title: 'Grow Academically.',
      description: 'Share study resources and work on FYPs together.',
      component: <Slide3SVG isActive={activeIndex === 2} />
    }
  ];

  const handleNext = async () => {
    if (activeIndex < slides.length - 1) {
      flatListRef.current.scrollToIndex({
        index: activeIndex + 1,
        animated: true
      });
      setActiveIndex(activeIndex + 1);
    } else {
      await finishOnboarding('Register');
    }
  };

  const handleSkip = async () => {
    await finishOnboarding('Login');
  };

  const finishOnboarding = async (targetScreen = 'Register') => {
    try {
      await AsyncStorage.setItem('nestcu_onboarded', 'true');
      navigation.replace(targetScreen);
    } catch (e) {
      console.error(e);
    }
  };

  const onViewableItemsChanged = useRef(({ viewableItems }) => {
    if (viewableItems && viewableItems.length > 0) {
      setActiveIndex(viewableItems[0].index);
    }
  }).current;

  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 50
  }).current;

  // Skip button opacity animated style
  const skipOpacityStyle = useAnimatedStyle(() => {
    return {
      opacity: withTiming(activeIndex === 2 ? 0 : 1, { duration: 200 }),
    };
  });

  return (
    <SafeAreaView style={styles.container}>
      {/* Skip Button */}
      <Animated.View style={[styles.header, skipOpacityStyle]}>
        <TouchableOpacity 
          onPress={handleSkip} 
          disabled={activeIndex === 2}
          activeOpacity={0.7}
        >
          <Text style={styles.skipText}>Skip</Text>
        </TouchableOpacity>
      </Animated.View>

      <FlatList
        ref={flatListRef}
        data={slides}
        renderItem={({ item }) => (
          <View style={styles.slide}>
            {item.component}
            <Text style={styles.slideTitle}>{item.title}</Text>
            <Text style={styles.slideDescription}>{item.description}</Text>
          </View>
        )}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        keyExtractor={(item) => item.key}
      />

      <View style={styles.footer}>
        {/* Dot indicators */}
        <View style={styles.indicatorContainer}>
          {slides.map((_, index) => {
            const isActive = index === activeIndex;
            const dotStyle = useAnimatedStyle(() => {
              return {
                width: withTiming(isActive ? 24 : 8, { duration: 200 }),
                backgroundColor: withTiming(isActive ? colors.primary : 'transparent', { duration: 200 }),
                borderColor: withTiming(isActive ? colors.primary : colors.textTertiary, { duration: 200 }),
              };
            });

            return (
              <Animated.View 
                key={index} 
                style={[
                  styles.dot, 
                  dotStyle
                ]} 
              />
            );
          })}
        </View>

        {/* CTA Button */}
        <AnimatedButton
          title={activeIndex === 2 ? 'Get Started' : 'Next'}
          onPress={handleNext}
          style={styles.ctaButton}
        />

        {/* Quick Log In link */}
        <TouchableOpacity 
          onPress={() => finishOnboarding('Login')} 
          style={styles.loginLink}
          activeOpacity={0.7}
        >
          <Text style={styles.loginLinkText}>
            Already have an account? <Text style={styles.loginLinkBold}>Log In</Text>
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.base,
    height: 40,
  },
  skipText: {
    ...typography.bodyLarge,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  slide: {
    width: SCREEN_WIDTH,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing.xxl,
  },
  svgContainer: {
    height: 200,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.xxl,
  },
  slideTitle: {
    ...typography.h2,
    color: colors.text,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  slideDescription: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingHorizontal: spacing.lg,
  },
  footer: {
    paddingHorizontal: spacing.xxl,
    paddingBottom: spacing.xxl,
    alignItems: 'center',
  },
  indicatorContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing.xxl,
  },
  dot: {
    height: 8,
    borderRadius: radii.full,
    borderWidth: 1,
    marginHorizontal: 4,
  },
  ctaButton: {
    width: '100%',
  },
  loginLink: {
    marginTop: spacing.md,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  loginLinkText: {
    ...typography.body,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  loginLinkBold: {
    color: colors.primary,
    fontWeight: '700',
  },
});
