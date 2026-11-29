import * as Location from 'expo-location';

export const CAMPUS_DEFAULT_COORDS = {
  latitude: 33.7830,
  longitude: 72.3526,
  lat: 33.7830,
  lng: 72.3526,
  address: 'COMSATS University Islamabad, Attock Campus',
};

export const CAMPUS_DEFAULT_REGION = {
  latitude: CAMPUS_DEFAULT_COORDS.latitude,
  longitude: CAMPUS_DEFAULT_COORDS.longitude,
  latitudeDelta: 0.015,
  longitudeDelta: 0.015,
};

export function isValidCoordPair(lat, lng) {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat !== 0 &&
    lng !== 0
  );
}

export function resolveSafeCoords(lat, lng, fallback = CAMPUS_DEFAULT_COORDS) {
  if (isValidCoordPair(lat, lng)) {
    return { latitude: lat, longitude: lng };
  }
  return { latitude: fallback.latitude, longitude: fallback.longitude };
}

/**
 * Safely requests foreground permission, returns lastKnownPosition immediately via callback
 * for instant map centering, and fetches current GPS coordinates with Balanced accuracy.
 * Falls back to COMSATS Attock coordinates on permission denial, disabled GPS, or timeout.
 */
export async function getSafeCurrentPosition({
  accuracy = Location.Accuracy.Balanced,
  timeoutMs = 8000,
  onLastKnownPosition,
} = {}) {
  let granted = false;
  let lastKnownCoords = null;

  try {
    const permRes = await Location.requestForegroundPermissionsAsync();
    granted = permRes?.status === 'granted';
    if (!granted) {
      return {
        granted: false,
        coords: {
          latitude: CAMPUS_DEFAULT_COORDS.latitude,
          longitude: CAMPUS_DEFAULT_COORDS.longitude,
        },
        isFallback: true,
      };
    }

    try {
      const lastKnown = await Location.getLastKnownPositionAsync();
      const lastLat = lastKnown?.coords?.latitude;
      const lastLng = lastKnown?.coords?.longitude;
      if (isValidCoordPair(lastLat, lastLng)) {
        lastKnownCoords = { latitude: lastLat, longitude: lastLng };
        onLastKnownPosition?.(lastKnownCoords);
      }
    } catch (lastErr) {
      console.warn('getLastKnownPositionAsync skipped:', lastErr?.message || lastErr);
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
    if (isValidCoordPair(lat, lng)) {
      return {
        granted: true,
        coords: { latitude: lat, longitude: lng },
        isFallback: false,
      };
    }
  } catch (err) {
    console.warn('getSafeCurrentPosition fallback:', err?.message || err);
  }

  return {
    granted,
    coords: lastKnownCoords || {
      latitude: CAMPUS_DEFAULT_COORDS.latitude,
      longitude: CAMPUS_DEFAULT_COORDS.longitude,
    },
    isFallback: !lastKnownCoords,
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
