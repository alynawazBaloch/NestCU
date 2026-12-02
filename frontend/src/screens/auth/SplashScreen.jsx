import React, { useEffect } from 'react';
import { StyleSheet, View, TouchableOpacity } from 'react-native';
import Animated, { 
  useSharedValue, 
  useAnimatedStyle, 
  withSpring, 
  withTiming, 
  withDelay,
  withRepeat,
  withSequence
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Circle } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { colors, typography } from '../../theme';
import { getToken } from '../../utils/secureStore';
import api from '../../utils/api';
import { useAuthStore } from '../../store/authStore';

export default function SplashScreen({ navigation }) {
  const { setAuth, clearAuth } = useAuthStore();

  // Animation values
  const logoScale = useSharedValue(0.3);
  const logoOpacity = useSharedValue(0);
  const blob1X = useSharedValue(-40);
  const blob1Y = useSharedValue(-40);
  const blob2X = useSharedValue(40);
  const blob2Y = useSharedValue(40);

  const textOpacity = useSharedValue(0);
  const textTranslateY = useSharedValue(20);
  const taglineOpacity = useSharedValue(0);
  const taglineTranslateY = useSharedValue(20);

  useEffect(() => {
    // Drifting background mesh blobs
    blob1X.value = withRepeat(withTiming(40, { duration: 3500 }), -1, true);
    blob1Y.value = withRepeat(withTiming(30, { duration: 4000 }), -1, true);
    blob2X.value = withRepeat(withTiming(-30, { duration: 3200 }), -1, true);
    blob2Y.value = withRepeat(withTiming(-40, { duration: 3800 }), -1, true);

    // Run logo spring + continuous breathing scale (declarative sequence)
    logoScale.value = withDelay(
      200, 
      withSequence(
        withSpring(1, { damping: 12, stiffness: 100 }),
        withRepeat(
          withSequence(
            withTiming(1.05, { duration: 1500 }),
            withTiming(1.0, { duration: 1500 })
          ),
          -1,
          true
        )
      )
    );
    logoOpacity.value = withDelay(200, withTiming(1, { duration: 400 }));

    textOpacity.value = withDelay(500, withTiming(1, { duration: 450 }));
    textTranslateY.value = withDelay(500, withTiming(0, { duration: 450 }));

    taglineOpacity.value = withDelay(700, withTiming(1, { duration: 450 }));
    taglineTranslateY.value = withDelay(700, withTiming(0, { duration: 450 }));

    let hasNavigated = false;
    let safetyTimer = null;

    const navigateTo = (target) => {
      if (hasNavigated) return;
      hasNavigated = true;
      if (safetyTimer) {
        clearTimeout(safetyTimer);
        safetyTimer = null;
      }
      try {
        navigation.reset({
          index: 0,
          routes: [{ name: target }],
        });
      } catch (e) {
        try {
          navigation.replace(target);
        } catch (err) {
          navigation.navigate(target);
        }
      }
    };

    const getFallbackRoute = async () => {
      const onboarded = await AsyncStorage.getItem('nestcu_onboarded');
      return onboarded === 'true' ? 'Login' : 'Onboarding';
    };

    const restoreCachedSession = async (tokenToUse, refreshTokenToUse = null) => {
      try {
        const cachedUserStr = await AsyncStorage.getItem('nestcu_cached_user');
        if (cachedUserStr) {
          const cachedUser = JSON.parse(cachedUserStr);
          if (cachedUser) {
            await setAuth(cachedUser, tokenToUse, refreshTokenToUse);
            return true;
          }
        }
      } catch (e) {}
      return false;
    };

    // Run auth checks with realistic timeout so valid refreshes don't false-trigger offline mode
    const performAuthCheck = async () => {
      const startTime = Date.now();
      let targetScreen = 'Onboarding';

      try {
        await useAuthStore.getState().hydrateAuth();
        const accessToken = await getToken('nestcu_access_token');
        const refreshToken = await getToken('nestcu_refresh_token');

        if (accessToken || refreshToken) {
          try {
            const response = await api.get('/auth/verify-token', {
              timeout: 12000,
              headers: {
                'X-Skip-Auth-Redirect': 'true',
                'X-Skip-Cold-Start-Retry': 'true',
              },
            });
            const latestAccessToken = (await getToken('nestcu_access_token')) || accessToken;
            const { user } = response.data;
            await setAuth(user, latestAccessToken, null);
            useAuthStore.getState().fetchMe().catch(() => {});
            targetScreen = 'MainTab';
          } catch (error) {
            const status = error.response?.status;
            // Case 1: Token is rejected/expired on the server -> try refresh token
            if (status === 401) {
              if (refreshToken) {
                try {
                  const refreshResponse = await api.post(
                    '/auth/refresh-token',
                    { token: refreshToken },
                    {
                      timeout: 15000,
                      headers: {
                        'X-Skip-Auth-Redirect': 'true',
                        'X-Skip-Cold-Start-Retry': 'true',
                      },
                    }
                  );
                  const { accessToken: newAccess, refreshToken: newRefresh } = refreshResponse.data;
                  let verifiedUser = refreshResponse.data.user;
                  if (!verifiedUser) {
                    try {
                      const userRes = await api.get('/auth/verify-token', {
                        timeout: 10000,
                        headers: {
                          Authorization: `Bearer ${newAccess}`,
                          'X-Skip-Auth-Redirect': 'true',
                          'X-Skip-Cold-Start-Retry': 'true',
                        },
                      });
                      verifiedUser = userRes.data?.user;
                    } catch (e) {
                      const cachedStr = await AsyncStorage.getItem('nestcu_cached_user');
                      if (cachedStr) verifiedUser = JSON.parse(cachedStr);
                    }
                  }
                  if (verifiedUser) {
                    await setAuth(verifiedUser, newAccess, newRefresh);
                    useAuthStore.getState().fetchMe().catch(() => {});
                    targetScreen = 'MainTab';
                  } else {
                    await clearAuth();
                    targetScreen = await getFallbackRoute();
                  }
                } catch (refreshErr) {
                  const refreshStatus = refreshErr.response?.status;
                  if (refreshStatus === 401 || refreshStatus === 403) {
                    await clearAuth();
                    targetScreen = await getFallbackRoute();
                  } else {
                    // Network error / timeout / 5xx during Render wake-up: preserve session
                    console.log('Offline or waking up during refresh check: keeping session and navigating to MainTab');
                    const restored = await restoreCachedSession(null, refreshToken);
                    targetScreen = restored ? 'MainTab' : await getFallbackRoute();
                  }
                }
              } else {
                await clearAuth();
                targetScreen = await getFallbackRoute();
              }
            } else if (status === 403) {
              await clearAuth();
              targetScreen = await getFallbackRoute();
            } else {
              // Network error, timeout, or 500/502/503/504 Render cold-start: keep cached session!
              console.log('Server waking up or offline during verify: preserving session and proceeding to MainTab');
              const restored = await restoreCachedSession(accessToken, refreshToken);
              targetScreen = restored ? 'MainTab' : await getFallbackRoute();
            }
          }
        } else {
          // No tokens saved, check if onboarded
          targetScreen = await getFallbackRoute();
        }
      } catch (err) {
        console.error('Splash Screen Auth Check Error:', err);
        const restored = await restoreCachedSession(null, null);
        targetScreen = restored ? 'MainTab' : await getFallbackRoute();
      }

      // Enforce 1600ms minimum display time for splash animations
      const elapsedTime = Date.now() - startTime;
      const remainingTime = Math.max(1600 - elapsedTime, 0);

      setTimeout(() => {
        navigateTo(targetScreen);
      }, remainingTime);
    };

    performAuthCheck();

    // Safety net: if startup check exceeds 9s (e.g. Render sleeping), preserve cached session to MainTab instead of logging out!
    safetyTimer = setTimeout(async () => {
      try {
        const [accessToken, refreshToken] = await Promise.all([
          getToken('nestcu_access_token'),
          getToken('nestcu_refresh_token'),
        ]);
        if ((accessToken || refreshToken) && (await restoreCachedSession(accessToken, refreshToken))) {
          navigateTo('MainTab');
          return;
        }
        navigateTo(await getFallbackRoute());
      } catch (e) {
        navigateTo('Onboarding');
      }
    }, 9000);

    return () => {
      if (safetyTimer) clearTimeout(safetyTimer);
    };
  }, []);

  const blob1Style = useAnimatedStyle(() => ({
    transform: [{ translateX: blob1X.value }, { translateY: blob1Y.value }]
  }));

  const blob2Style = useAnimatedStyle(() => ({
    transform: [{ translateX: blob2X.value }, { translateY: blob2Y.value }]
  }));

  const logoAnimatedStyle = useAnimatedStyle(() => {
    return {
      transform: [{ scale: logoScale.value }],
      opacity: logoOpacity.value,
    };
  });

  const textAnimatedStyle = useAnimatedStyle(() => {
    return {
      opacity: textOpacity.value,
      transform: [{ translateY: textTranslateY.value }],
    };
  });

  const taglineAnimatedStyle = useAnimatedStyle(() => {
    return {
      opacity: taglineOpacity.value,
      transform: [{ translateY: taglineTranslateY.value }],
    };
  });

  const handleManualSkip = async () => {
    try {
      const onboarded = await AsyncStorage.getItem('nestcu_onboarded');
      navigation.reset({
        index: 0,
        routes: [{ name: onboarded === 'true' ? 'Login' : 'Onboarding' }],
      });
    } catch (e) {
      navigation.replace('Onboarding');
    }
  };

  return (
    <TouchableOpacity 
      activeOpacity={1} 
      onPress={handleManualSkip} 
      style={styles.container}
    >
      <LinearGradient
        colors={[colors.primary, colors.primaryDark]}
        style={StyleSheet.absoluteFillObject}
      />
      <Animated.View style={[styles.blob, styles.blob1, blob1Style]} />
      <Animated.View style={[styles.blob, styles.blob2, blob2Style]} />
      
      {/* Full screen tap zone to proceed immediately if pressed */}
      <View style={styles.content}>
        {/* NestCU SVG Logo (white, 80x80) */}
        <Animated.View style={[styles.logoContainer, logoAnimatedStyle]}>
          <Svg width={80} height={80} viewBox="0 0 100 100" fill="none">
            {/* Outer nest shape */}
            <Path 
              d="M15 45 C 15 20, 85 20, 85 45 C 85 75, 55 90, 50 90 C 45 90, 15 75, 15 45 Z" 
              stroke="white" 
              strokeWidth="8" 
              strokeLinejoin="round"
            />
            {/* Three eggs/dots in the nest */}
            <Circle cx="38" cy="50" r="8" fill="white" />
            <Circle cx="50" cy="45" r="9" fill="white" />
            <Circle cx="62" cy="52" r="8" fill="white" />
            {/* Twigs cross pattern at the bottom */}
            <Path d="M25 72 L75 72" stroke="white" strokeWidth="5" strokeLinecap="round" />
            <Path d="M30 78 L70 78" stroke="white" strokeWidth="5" strokeLinecap="round" />
          </Svg>
        </Animated.View>

        <Animated.Text style={[styles.title, textAnimatedStyle]}>
          NestCU
        </Animated.Text>
        
        <Animated.Text style={[styles.tagline, taglineAnimatedStyle]}>
          Your Campus. One App.
        </Animated.Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  blob: {
    position: 'absolute',
    borderRadius: 150,
    opacity: 0.35,
  },
  blob1: {
    width: 250,
    height: 250,
    top: '15%',
    left: '10%',
    backgroundColor: '#60A5FA',
  },
  blob2: {
    width: 300,
    height: 300,
    bottom: '15%',
    right: '5%',
    backgroundColor: '#818CF8',
  },
  content: {
    alignItems: 'center',
  },
  logoContainer: {
    width: 80,
    height: 80,
    marginBottom: 20,
  },
  title: {
    ...typography.h1,
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 36,
  },
  tagline: {
    ...typography.body,
    color: 'rgba(255, 255, 255, 0.75)',
    marginTop: 6,
    fontSize: 15,
    fontWeight: '500',
  },
});
