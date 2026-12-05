import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getTheme, typography, spacing, radii, shadows } from '../theme';
import { useAuthStore } from '../store/authStore';

export const THEME_STORAGE_KEY = '@nestcu_theme';
const LEGACY_THEME_STORAGE_KEY = 'nestcu_theme_is_dark';

const ThemeContext = createContext({
  isDark: false,
  colors: getTheme(false).colors,
  typography,
  spacing,
  radii,
  shadows,
  hydrated: false,
  setDarkMode: async () => {},
  toggleTheme: async () => false,
});

export function ThemeProvider({ children }) {
  const storeIsDark = useAuthStore((s) => s.isDark);
  const [isDark, setIsDarkState] = useState(Boolean(storeIsDark));
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const stored = await AsyncStorage.getItem(THEME_STORAGE_KEY);
        let nextDark = null;
        if (stored === 'dark' || stored === 'light') {
          nextDark = stored === 'dark';
        } else {
          const legacy = await AsyncStorage.getItem(LEGACY_THEME_STORAGE_KEY);
          if (legacy === 'true' || legacy === 'false') {
            nextDark = legacy === 'true';
            await AsyncStorage.setItem(THEME_STORAGE_KEY, nextDark ? 'dark' : 'light');
          }
        }
        if (active && typeof nextDark === 'boolean') {
          setIsDarkState(nextDark);
          if (useAuthStore.getState().isDark !== nextDark) {
            useAuthStore.setState({ isDark: nextDark });
          }
        }
      } catch (e) {
        // Ignore storage read errors and fall back to default light theme
      } finally {
        if (active) setHydrated(true);
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (typeof storeIsDark === 'boolean' && storeIsDark !== isDark) {
      setIsDarkState(storeIsDark);
    }
  }, [storeIsDark, isDark]);

  const setDarkMode = useCallback(async (nextValue) => {
    const resolved = Boolean(nextValue);
    setIsDarkState(resolved);
    useAuthStore.setState({ isDark: resolved });
    try {
      await AsyncStorage.setItem(THEME_STORAGE_KEY, resolved ? 'dark' : 'light');
    } catch (e) {
      // Ignore storage persistence errors
    }
    return resolved;
  }, []);

  const toggleTheme = useCallback(async () => {
    const nextValue = !isDark;
    return setDarkMode(nextValue);
  }, [isDark, setDarkMode]);

  const theme = useMemo(() => getTheme(isDark), [isDark]);

  const value = useMemo(
    () => ({
      isDark,
      colors: theme.colors,
      typography,
      spacing,
      radii,
      shadows,
      hydrated,
      setDarkMode,
      toggleTheme,
    }),
    [isDark, theme.colors, hydrated, setDarkMode, toggleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}

export default ThemeContext;
