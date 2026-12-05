import { Platform } from 'react-native';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import api from './api';
import { getToken } from './secureStore';
import { navigate } from './navigationRef';

// Configure foreground notification behavior
try {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });
} catch (e) {
  // Graceful fallback
}

/**
 * Register for Expo Push Notifications
 * Returns string token or null
 */
export async function registerForPushNotificationsAsync() {
  try {
    // Skip on web or non-physical devices (emulators/simulators)
    if (Platform.OS === 'web' || !Device.isDevice) {
      console.log('Push notifications: must use physical device for push tokens');
      return null;
    }

    // Remote push notifications are unavailable in Expo Go on Android since SDK 53
    const isExpoGo =
      Constants.executionEnvironment === 'storeClient' ||
      Constants.appOwnership === 'expo';
    if (Platform.OS === 'android' && isExpoGo) {
      return null;
    }

    // Check existing permissions
    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;

    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== 'granted') {
      console.log('Push notification permission denied by user');
      return null;
    }

    // Android channel setup (must match backend channelId values for background delivery)
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('messages', {
        name: 'Chat Messages',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        sound: 'default',
        lightColor: '#1E3A8A',
      });
      await Notifications.setNotificationChannelAsync('rides-channel', {
        name: 'NestCU Campus Updates',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        sound: 'default',
        lightColor: '#1E3A8A',
      });
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Default',
        importance: Notifications.AndroidImportance.HIGH,
        sound: 'default',
      });
    }

    // Project ID configuration from expoConfig / easConfig
    const rawProjectId =
      Constants?.expoConfig?.extra?.eas?.projectId ??
      Constants?.easConfig?.projectId;

    // Expo Push Service requires a valid UUID if projectId is provided
    const isUuid =
      typeof rawProjectId === 'string' &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rawProjectId.trim());

    const tokenOptions = isUuid ? { projectId: rawProjectId.trim() } : undefined;
    const pushTokenData = await Notifications.getExpoPushTokenAsync(tokenOptions);
    const token = pushTokenData?.data;

    return token || null;
  } catch (error) {
    // Fail gracefully in local development / Expo Go when push service is unavailable or unconfigured
    console.log('Push registration note (expected without EAS project in Expo Go):', error?.message || error);
    return null;
  }
}

/**
 * Send registered push token to NestCU backend
 */
export async function syncPushTokenWithBackend() {
  try {
    const accessToken = await getToken('nestcu_access_token');
    if (!accessToken) {
      return;
    }
    const token = await registerForPushNotificationsAsync();
    if (token) {
      await api.put('/profile/push-token', { token });
      console.log('Successfully synced push token with backend:', token.slice(0, 25) + '...');
    }
  } catch (err) {
    if (err?.response?.status === 401 || err?.response?.status === 403) {
      return;
    }
    console.warn('Failed to sync push token with backend:', err?.message || err);
  }
}

/**
 * Clear push token from backend on logout
 */
export async function clearPushTokenFromBackend() {
  try {
    const accessToken = await getToken('nestcu_access_token');
    if (!accessToken) {
      // User is already logged out or local token is gone; nothing to clear
      return;
    }
    await api.delete('/profile/push-token');
    console.log('Cleared push token from backend');
  } catch (err) {
    // If token is already expired, unauthorized, rate limited, or device is offline, ignore gracefully
    if (
      err?.response?.status === 401 ||
      err?.response?.status === 403 ||
      err?.response?.status === 429 ||
      !err?.response
    ) {
      return;
    }
    console.warn('Failed to clear push token from backend:', err?.message || err);
  }
}

/**
 * Handle notification response / tap
 */
export function handleNotificationResponse(response) {
  try {
    const data = response?.notification?.request?.content?.data || {};
    const notifType = data.type || data.module;
    const module = data.module || data.type;
    const refId = data.refId || data.rideId || data.hostelId || data.bookId || data.techId || data.conversationId;

    if (notifType === 'friend_request') {
      navigate('PeopleDirectory', { initialTab: 'requests' });
    } else if (notifType === 'friend_accepted') {
      navigate('PeopleDirectory', { initialTab: 'friends' });
    } else if (notifType === 'group_invite' || notifType === 'message_request') {
      navigate('MainTab', { screen: 'Messages', params: { initialTab: 'requests' } });
    } else if (data.conversationId || module === 'chat' || module === 'chat_message' || notifType === 'new_message') {
      navigate('Chat', {
        conversationId: data.conversationId || refId,
        recipientName: data.senderName || 'Student',
      });
    } else if (data.rideId || module === 'ride' || module === 'ride_request' || module === 'safety_emergency') {
      navigate('RideDetail', { id: data.rideId || refId });
    } else if (data.hostelId || module === 'hostel' || module === 'visit_request') {
      navigate('HostelDetail', { id: data.hostelId || refId });
    } else if (data.bookId || module === 'book' || module === 'book_inquiry') {
      navigate('BookDetail', { id: data.bookId || refId });
    } else if (data.techId || module === 'tech' || module === 'tech_offer') {
      navigate('TechItemDetail', { id: data.techId || refId });
    }
  } catch (e) {
    console.warn('Error handling push notification tap:', e?.message || e);
  }
}

/**
 * Setup push notification listeners
 * Returns cleanup function
 */
export function setupPushNotificationListeners() {
  try {
    const receivedSubscription = Notifications.addNotificationReceivedListener(notification => {
      console.log('Notification received in foreground:', notification?.request?.content?.title);
    });

    const responseSubscription = Notifications.addNotificationResponseReceivedListener(response => {
      handleNotificationResponse(response);
    });

    // Handle notification tap that launched the app from a killed/closed state
    Notifications.getLastNotificationResponseAsync()
      .then((lastResponse) => {
        if (lastResponse) {
          setTimeout(() => handleNotificationResponse(lastResponse), 800);
        }
      })
      .catch(() => {});

    return () => {
      receivedSubscription.remove();
      responseSubscription.remove();
    };
  } catch (e) {
    console.warn('Could not setup notification listeners:', e?.message || e);
    return () => {};
  }
}
