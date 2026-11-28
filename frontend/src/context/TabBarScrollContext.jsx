import React, { createContext, useContext, useCallback } from 'react';
import { useSharedValue } from 'react-native-reanimated';

const SCROLL_DOWN_DELTA = 24;
const SCROLL_UP_DELTA = 14;
const TOP_RESET_THRESHOLD = 10;

const TabBarScrollContext = createContext(null);

export function TabBarScrollProvider({ children }) {
  // 0 = expanded 5-tab Liquid Glass capsule, 1 = minimized circular bubble
  const isTabBarMinimized = useSharedValue(0);
  const lastScrollY = useSharedValue(0);
  const directionAnchorY = useSharedValue(0);

  const reportScrollY = useCallback(
    (rawY) => {
      'worklet';
      const y = rawY < 0 ? 0 : rawY;

      if (y <= TOP_RESET_THRESHOLD) {
        isTabBarMinimized.value = 0;
        directionAnchorY.value = y;
        lastScrollY.value = y;
        return;
      }

      if (y > lastScrollY.value) {
        // Scrolling down
        if (y < directionAnchorY.value) {
          directionAnchorY.value = y;
        } else if (y - directionAnchorY.value > SCROLL_DOWN_DELTA) {
          isTabBarMinimized.value = 1;
          directionAnchorY.value = y;
        }
      } else if (y < lastScrollY.value) {
        // Scrolling up
        if (y > directionAnchorY.value) {
          directionAnchorY.value = y;
        } else if (directionAnchorY.value - y > SCROLL_UP_DELTA) {
          isTabBarMinimized.value = 0;
          directionAnchorY.value = y;
        }
      }

      lastScrollY.value = y;
    },
    [directionAnchorY, isTabBarMinimized, lastScrollY]
  );

  const handleTabBarScroll = useCallback(
    (event) => {
      const y = event?.nativeEvent?.contentOffset?.y;
      if (typeof y === 'number' && !Number.isNaN(y)) {
        reportScrollY(y);
      }
    },
    [reportScrollY]
  );

  const expandTabBar = useCallback(() => {
    isTabBarMinimized.value = 0;
    directionAnchorY.value = lastScrollY.value;
  }, [directionAnchorY, isTabBarMinimized, lastScrollY]);

  return (
    <TabBarScrollContext.Provider
      value={{
        isTabBarMinimized,
        reportScrollY,
        handleTabBarScroll,
        expandTabBar,
      }}
    >
      {children}
    </TabBarScrollContext.Provider>
  );
}

export const useTabBarScroll = () => {
  const ctx = useContext(TabBarScrollContext);
  if (!ctx) {
    return {
      isTabBarMinimized: { value: 0 },
      reportScrollY: () => {},
      handleTabBarScroll: () => {},
      expandTabBar: () => {},
    };
  }
  return ctx;
};
