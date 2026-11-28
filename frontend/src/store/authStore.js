import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { saveToken, deleteToken } from '../utils/secureStore';

export const useAuthStore = create((set) => ({
  user: null,
  isAuthenticated: false,
  pendingEmail: null,
  isDark: false,
  unreadNotificationsCount: 0,
  unreadMessagesCount: 0,

  setPendingEmail: (email) => set({ pendingEmail: email }),

  setUnreadNotificationsCount: (count) => set({ unreadNotificationsCount: Math.max(0, count || 0) }),
  incrementUnreadNotificationsCount: () => set((state) => ({ unreadNotificationsCount: state.unreadNotificationsCount + 1 })),
  decrementUnreadNotificationsCount: () => set((state) => ({ unreadNotificationsCount: Math.max(0, state.unreadNotificationsCount - 1) })),

  setUnreadMessagesCount: (count) => set({ unreadMessagesCount: Math.max(0, count || 0) }),
  incrementUnreadMessagesCount: () => set((state) => ({ unreadMessagesCount: state.unreadMessagesCount + 1 })),

  setAuth: async (user, accessToken, refreshToken) => {
    if (accessToken) await saveToken('nestcu_access_token', accessToken);
    if (refreshToken) await saveToken('nestcu_refresh_token', refreshToken);
    if (user) {
      try {
        await AsyncStorage.setItem('nestcu_cached_user', JSON.stringify(user));
      } catch (e) {}
    }
    
    set({
      user,
      isAuthenticated: !!user,
    });

    if (user) {
      import('../utils/pushNotifications')
        .then(m => m.syncPushTokenWithBackend())
        .catch(e => console.warn('Push sync error:', e?.message));
    }
  },

  setUser: (user) => {
    if (user) {
      AsyncStorage.setItem('nestcu_cached_user', JSON.stringify(user)).catch(() => {});
    }
    set({ user });
    if (user) {
      import('../utils/pushNotifications')
        .then(m => m.syncPushTokenWithBackend())
        .catch(e => console.warn('Push sync error:', e?.message));
    }
  },

  syncUserSnapshot: (user) => {
    if (!user) return;
    AsyncStorage.setItem('nestcu_cached_user', JSON.stringify(user)).catch(() => {});
    set({ user });
  },

  clearAuth: async () => {
    try {
      const { clearPushTokenFromBackend } = await import('../utils/pushNotifications');
      await clearPushTokenFromBackend();
    } catch (e) {
      // Continue clearing local auth even if push token clear fails
    }
    await deleteToken('nestcu_access_token');
    await deleteToken('nestcu_refresh_token');
    try {
      await AsyncStorage.removeItem('nestcu_cached_user');
      // Do not call AsyncStorage.clear() to preserve nestcu_onboarded flag and user device preferences
    } catch (e) {
      console.warn('AsyncStorage clear error:', e?.message);
    }
    set({
      user: null,
      isAuthenticated: false,
      pendingEmail: null,
      unreadNotificationsCount: 0,
      unreadMessagesCount: 0,
    });
  },

  toggleTheme: () => set((state) => ({ isDark: !state.isDark })),
  setTheme: (isDark) => set({ isDark }),
}));
