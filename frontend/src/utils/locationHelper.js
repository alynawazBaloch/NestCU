import * as Location from 'expo-location';

export const CAMPUS_DEFAULT_COORDS = {
  latitude: 33.7830,
  longitude: 72.3526,
  lat: 33.7830,
  lng: 72.3526,
  address: 'COMSATS University Islamabad, Attock Campus',
};

/**
 * Safely requests foreground permission and fetches current GPS coordinates,
 * falling back to COMSATS Attock coordinates on permission denial, disabled GPS, or timeout.
 */
export async function getSafeCurrentPosition({
  accuracy = Location.Accuracy.Balanced,
  timeoutMs = 8000,
} = {}) {
  try {
    const permRes = await Location.requestForegroundPermissionsAsync();
    if (permRes?.status !== 'granted') {
      return {
        granted: false,
        coords: {
          latitude: CAMPUS_DEFAULT_COORDS.latitude,
          longitude: CAMPUS_DEFAULT_COORDS.longitude,
        },
        isFallback: true,
      };
    }

    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Location request timed out')), timeoutMs)
    );
    const loc = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy }),
      timeoutPromise,
    ]);

    const lat = loc?.coords?.latitude;
    const lng = loc?.coords?.longitude;
    if (typeof lat === 'number' && typeof lng === 'number') {
      return {
        granted: true,
        coords: { latitude: lat, longitude: lng },
        isFallback: false,
      };
    }
  } catch (err) {
    console.warn('getSafeCurrentPosition fallback to campus coords:', err?.message || err);
  }

  return {
    granted: false,
    coords: {
      latitude: CAMPUS_DEFAULT_COORDS.latitude,
      longitude: CAMPUS_DEFAULT_COORDS.longitude,
    },
    isFallback: true,
  };
}

/**
 * Safely starts watching foreground location updates without throwing on permission denial or GPS errors.
 */
export async function startSafeLocationWatch(options, onPosition, onUnavailable) {
  try {
    const permRes = await Location.requestForegroundPermissionsAsync();
    if (permRes?.status !== 'granted') {
      onUnavailable?.('Location permission denied');
      return null;
    }

    const watcher = await Location.watchPositionAsync(
      {
        accuracy: Location.Accuracy.Balanced,
        timeInterval: 10000,
        distanceInterval: 10,
        ...options,
      },
      (position) => {
        if (position?.coords) {
          onPosition?.(position);
        }
      }
    );
    return watcher;
  } catch (err) {
    console.warn('startSafeLocationWatch failed:', err?.message || err);
    onUnavailable?.(err?.message || 'Location tracking unavailable');
    return null;
  }
}
