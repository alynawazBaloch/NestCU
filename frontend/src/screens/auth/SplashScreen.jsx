import React, { useEffect } from 'react';
import { StyleSheet, View, TouchableOpacity } from 'react-native';
import Animated, { 
  useSharedValue, 
  useAnimatedStyle, 
  withSpring, 
  withTiming, 
  withDelay,
  withRepeat
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Path, Circle } from 'react-native-svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { typography } from '../../theme';
import { getToken } from '../../utils/secureStore';
import api from '../../utils/api';
import { useAuthStore } from '../../store/authStore';
import { prefetchAppData } from '../../utils/prefetch';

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
    blob1X.value = withRepeat(withTiming(40, { duration: 2500 }), -1, true);
    blob1Y.value = withRepeat(withTiming(30, { duration: 2800 }), -1, true);
    blob2X.value = withRepeat(withTiming(-30, { duration: 2400 }), -1, true);
    blob2Y.value = withRepeat(withTiming(-40, { duration: 2700 }), -1, true);

    // Snappy ~1.2s startup logo & brand reveal
    logoScale.value = withDelay(
      40,
      withSpring(1, { damping: 14, stiffness: 160 })
    );
    logoOpacity.value = withDelay(40, withTiming(1, { duration: 280 }));

    textOpacity.value = withDelay(220, withTiming(1, { duration: 320 }));
    textTranslateY.value = withDelay(220, withTiming(0, { duration: 320 }));

    taglineOpacity.value = withDelay(420, withTiming(1, { duration: 320 }));
    taglineTranslateY.value = withDelay(420, withTiming(0, { duration: 320 }));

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

    // Run auth checks + background data prefetch in parallel while the 1.2s animation plays
    const performAuthCheck = async () => {
      const startTime = Date.now();
      let targetScreen = 'Onboarding';

      try {
        await useAuthStore.getState().hydrateAuth();
        const accessToken = await getToken('nestcu_access_token');
        const refreshToken = await getToken('nestcu_refresh_token');

        if (accessToken || refreshToken) {
          // Kick off home/conversations/profile prefetch immediately in parallel with token verify
          prefetchAppData().catch(() => {});

          try {
            const response = await api.get('/auth/verify-token', {
              timeout: 4500,
              headers: {
                'X-Skip-Auth-Redirect': 'true',
                'X-Skip-Cold-Start-Retry': 'true',
              },
            });
            const latestAccessToken = (await getToken('nestcu_access_token')) || accessToken;
            const { user } = response.data;
            await setAuth(user, latestAccessToken, null);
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
                      timeout: 6000,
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
                        timeout: 4500,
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
                    prefetchAppData().catch(() => {});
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
              // Network error, timeout, or Render cold-start: proceed smoothly with cached session while prefetch finishes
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

      // Snappy ~1.2s branded splash duration
      const elapsedTime = Date.now() - startTime;
      const remainingTime = Math.max(1200 - elapsedTime, 0);

      setTimeout(() => {
        navigateTo(targetScreen);
      }, remainingTime);
    };

    performAuthCheck();

    // Safety net: never stall splash longer than 4.5s if backend is cold-starting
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
    }, 4500);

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
        colors={['#F8FAFC', '#EFF6FF', '#DBEAFE']}
        style={StyleSheet.absoluteFillObject}
      />
      <Animated.View style={[styles.blob, styles.blob1, blob1Style]} />
      <Animated.View style={[styles.blob, styles.blob2, blob2Style]} />
      
      {/* Full screen tap zone to proceed immediately if pressed */}
      <View style={styles.content}>
        {/* NestCU SVG Logo on crisp high-contrast emblem */}
        <Animated.View style={[styles.logoContainer, logoAnimatedStyle]}>
          <Svg width={68} height={68} viewBox="0 0 100 100" fill="none">
            {/* Outer nest shape */}
            <Path 
              d="M15 45 C 15 20, 85 20, 85 45 C 85 75, 55 90, 50 90 C 45 90, 15 75, 15 45 Z" 
              stroke="#1D4ED8" 
              strokeWidth="8" 
              strokeLinejoin="round"
            />
            {/* Three eggs/dots in the nest */}
            <Circle cx="38" cy="50" r="8" fill="#1D4ED8" />
            <Circle cx="50" cy="45" r="9" fill="#0F172A" />
            <Circle cx="62" cy="52" r="8" fill="#1D4ED8" />
            {/* Twigs cross pattern at the bottom */}
            <Path d="M25 72 L75 72" stroke="#1E3A8A" strokeWidth="5" strokeLinecap="round" />
            <Path d="M30 78 L70 78" stroke="#1E3A8A" strokeWidth="5" strokeLinecap="round" />
          </Svg>
        </Animated.View>

        <Animated.Text style={[styles.title, textAnimatedStyle]}>
          NestCU
        </Animated.Text>
        
        <Animated.View style={[styles.taglinePill, taglineAnimatedStyle]}>
          <Animated.Text style={styles.tagline}>
            Your Campus. One App.
          </Animated.Text>
        </Animated.View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
  },
  blob: {
    position: 'absolute',
    borderRadius: 150,
    opacity: 0.2,
  },
  blob1: {
    width: 250,
    height: 250,
    top: '15%',
    left: '10%',
    backgroundColor: '#93C5FD',
  },
  blob2: {
    width: 300,
    height: 300,
    bottom: '15%',
    right: '5%',
    backgroundColor: '#A5B4FC',
  },
  content: {
    alignItems: 'center',
  },
  logoContainer: {
    width: 108,
    height: 108,
    borderRadius: 54,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
    shadowColor: '#1E3A8A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 6,
  },
  title: {
    ...typography.h1,
    color: '#0F172A',
    fontWeight: '800',
    fontSize: 38,
    letterSpacing: -0.8,
  },
  taglinePill: {
    marginTop: 10,
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 9999,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  tagline: {
    ...typography.body,
    color: '#1E3A8A',
    fontSize: 14,
    fontWeight: '700',
  },
});
