import React, { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { JetBrainsMono_400Regular } from '@expo-google-fonts/jetbrains-mono';
import RootNavigator from './src/navigation/RootNavigator';
import { ActivityIndicator, View } from 'react-native';

import { SocketProvider } from './src/context/SocketContext';
import { TabBarScrollProvider } from './src/context/TabBarScrollContext';
import { navigationRef } from './src/utils/navigationRef';
import {
  registerForPushNotificationsAsync,
  setupPushNotificationListeners,
  syncPushTokenWithBackend,
} from './src/utils/pushNotifications';
import { useAuthStore } from './src/store/authStore';
import AppConfigGate from './src/components/system/AppConfigGate';
import api from './src/utils/api';

export default function App() {
  const [fontsLoaded] = useFonts({
    'Inter-Regular': Inter_400Regular,
    'Inter-Medium': Inter_500Medium,
    'Inter-SemiBold': Inter_600SemiBold,
    'Inter-Bold': Inter_700Bold,
    'JetBrainsMono-Regular': JetBrainsMono_400Regular,
  });

  useEffect(() => {
    // Hydrate persisted auth state immediately on launch
    useAuthStore.getState().hydrateAuth().catch(() => {});

    // Request permissions, configure Android channels, and register Expo push token
    registerForPushNotificationsAsync()
      .then((token) => {
        if (token) syncPushTokenWithBackend().catch(() => {});
      })
      .catch(() => {});

    // Warm up Render backend on startup so cold starts finish before login/register
    api
      .get('/health', {
        timeout: 60000,
        headers: {
          'X-Skip-Auth-Redirect': 'true',
          'X-Skip-Cold-Start-Retry': 'true',
        },
      })
      .catch(() => {});

    const cleanup = setupPushNotificationListeners();
    return () => {
      if (cleanup) cleanup();
    };
  }, []);

  if (!fontsLoaded) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#F8FAFC' }}>
        <ActivityIndicator size="large" color="#2563EB" />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppConfigGate>
          <SocketProvider>
            <TabBarScrollProvider>
              <NavigationContainer ref={navigationRef}>
                <RootNavigator />
              </NavigationContainer>
            </TabBarScrollProvider>
          </SocketProvider>
        </AppConfigGate>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
