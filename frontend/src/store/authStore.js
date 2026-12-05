import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getToken, saveToken, deleteToken } from '../utils/secureStore';
import { setCached } from '../utils/queryCache';

const mergeUserPreservingAvatar = (prevUser, nextUser, { allowClearAvatar = false } = {}) => {
  if (!nextUser && !prevUser) return null;
  if (!nextUser) return prevUser;
  const base = { ...(prevUser || {}), ...nextUser };
  const incomingAvatar = nextUser.avatarUrl;

  if (!allowClearAvatar && (incomingAvatar === null || incomingAvatar === undefined || (incomingAvatar === '' && prevUser?.avatarUrl))) {
    base.avatarUrl = prevUser?.avatarUrl || '';
  }

  return base;
};

let hydrationPromise = null;

export const useAuthStore = create((set, get) => ({
  user: null,
  isAuthenticated: false,
  isHydrated: false,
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

  hydrateAuth: async () => {
    if (get().isHydrated) return get().user;
    if (hydrationPromise) return hydrationPromise;

    hydrationPromise = (async () => {
      try {
        const [accessToken, refreshToken, cachedStr, storedTheme, legacyTheme] = await Promise.all([
          getToken('nestcu_access_token'),
          getToken('nestcu_refresh_token'),
          AsyncStorage.getItem('nestcu_cached_user'),
          AsyncStorage.getItem('@nestcu_theme'),
          AsyncStorage.getItem('nestcu_theme_is_dark'),
        ]);

        const resolvedDark =
          storedTheme === 'dark' || storedTheme === 'light'
            ? storedTheme === 'dark'
            : legacyTheme === 'true'
              ? true
              : get().isDark;

        let cachedUser = null;
        if (cachedStr) {
          try {
            cachedUser = JSON.parse(cachedStr);
          } catch (e) {
            cachedUser = null;
          }
        }

        const hasSession = Boolean(cachedUser && (accessToken || refreshToken));
        set({
          user: cachedUser || get().user,
          isAuthenticated: hasSession || Boolean(get().user),
          isDark: Boolean(resolvedDark),
          isHydrated: true,
        });

        if (hasSession || accessToken) {
          import('../utils/pushNotifications')
            .then((m) => m.syncPushTokenWithBackend())
            .catch((e) => console.warn('Push sync error:', e?.message));
        }

        return cachedUser;
      } catch (e) {
        set({ isHydrated: true });
        return null;
      } finally {
        hydrationPromise = null;
      }
    })();

    return hydrationPromise;
  },

  setAuth: async (user, accessToken, refreshToken) => {
    if (accessToken) await saveToken('nestcu_access_token', accessToken);
    if (refreshToken) await saveToken('nestcu_refresh_token', refreshToken);

    let cachedPrev = get().user;
    if (!cachedPrev) {
      try {
        const cachedStr = await AsyncStorage.getItem('nestcu_cached_user');
        if (cachedStr) cachedPrev = JSON.parse(cachedStr);
      } catch (e) {}
    }

    const mergedUser = mergeUserPreservingAvatar(cachedPrev, user);
    if (mergedUser) {
      try {
        await AsyncStorage.setItem('nestcu_cached_user', JSON.stringify(mergedUser));
      } catch (e) {}
    }

    set({
      user: mergedUser,
      isAuthenticated: !!mergedUser,
      isHydrated: true,
    });

    if (mergedUser) {
      import('../utils/pushNotifications')
        .then(m => m.syncPushTokenWithBackend())
        .catch(e => console.warn('Push sync error:', e?.message));
    }
  },

  updateTokens: async (accessToken, refreshToken) => {
    if (accessToken) await saveToken('nestcu_access_token', accessToken);
    if (refreshToken) await saveToken('nestcu_refresh_token', refreshToken);
    if (get().user) {
      set({ isAuthenticated: true, isHydrated: true });
    }
  },

  updateUser: (updates, options = {}) => {
    const mergedUser = mergeUserPreservingAvatar(get().user, updates, options);
    if (mergedUser) {
      AsyncStorage.setItem('nestcu_cached_user', JSON.stringify(mergedUser)).catch(() => {});
    }
    set({ user: mergedUser });
    return mergedUser;
  },

  setUser: (user, options = {}) => {
    const mergedUser = mergeUserPreservingAvatar(get().user, user, options);
    if (mergedUser) {
      AsyncStorage.setItem('nestcu_cached_user', JSON.stringify(mergedUser)).catch(() => {});
    }
    set({ user: mergedUser });
    if (mergedUser) {
      import('../utils/pushNotifications')
        .then(m => m.syncPushTokenWithBackend())
        .catch(e => console.warn('Push sync error:', e?.message));
    }
  },

  syncUserSnapshot: (user, options = {}) => {
    if (!user) return;
    const mergedUser = mergeUserPreservingAvatar(get().user, user, options);
    if (mergedUser) {
      AsyncStorage.setItem('nestcu_cached_user', JSON.stringify(mergedUser)).catch(() => {});
      set({ user: mergedUser });
    }
  },

  fetchMe: async () => {
    try {
      const { default: api } = await import('../utils/api');
      const res = await api.get('/users/me', {
        headers: { 'X-Skip-Auth-Redirect': 'true' },
      });
      const fetchedUser = res.data?.user;
      if (fetchedUser) {
        const merged = get().updateUser(fetchedUser, { allowClearAvatar: false });
        const resolvedPosts =
          res.data?.postsCount ??
          res.data?.totalPosts ??
          res.data?.stats?.posts ??
          res.data?.stats?.postsCount ??
          res.data?.stats?.totalPosts ??
          0;
        const resultPayload = {
          user: merged,
          postsCount: resolvedPosts,
          totalPosts: resolvedPosts,
          stats: res.data?.stats || null,
          reviewCount: res.data?.reviewCount || 0,
        };
        setCached('profile:me', resultPayload);
        return resultPayload;
      }
      return res.data || null;
    } catch (err) {
      console.warn('fetchMe sync skipped:', err?.message || err);
      return null;
    }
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
      isHydrated: true,
      pendingEmail: null,
      unreadNotificationsCount: 0,
      unreadMessagesCount: 0,
    });
  },

  toggleTheme: () => {
    const nextDark = !get().isDark;
    set({ isDark: nextDark });
    AsyncStorage.setItem('@nestcu_theme', nextDark ? 'dark' : 'light').catch(() => {});
  },
  setTheme: (isDark) => {
    const resolved = Boolean(isDark);
    set({ isDark: resolved });
    AsyncStorage.setItem('@nestcu_theme', resolved ? 'dark' : 'light').catch(() => {});
  },
}));
