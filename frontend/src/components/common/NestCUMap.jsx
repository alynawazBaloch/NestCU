import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { Feather } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useAuthStore } from '../../store/authStore';
import {
  CAMPUS_DEFAULT_COORDS,
  getSafeCurrentPosition,
  isValidCoordPair,
} from '../../utils/locationHelper';

const DEFAULT_CENTER = {
  latitude: CAMPUS_DEFAULT_COORDS.latitude,
  longitude: CAMPUS_DEFAULT_COORDS.longitude,
};

function deltaToZoom(region) {
  const delta = region?.longitudeDelta || region?.latitudeDelta;
  if (!delta || !Number.isFinite(delta) || delta <= 0) return 15;
  const computed = Math.round(Math.log2(360 / delta));
  return Math.max(10, Math.min(18, computed));
}

function buildLeafletHtml(initialCenter, initialZoom, initialDark) {
  const safeLat = isValidCoordPair(initialCenter?.latitude, initialCenter?.longitude)
    ? initialCenter.latitude
    : DEFAULT_CENTER.latitude;
  const safeLng = isValidCoordPair(initialCenter?.latitude, initialCenter?.longitude)
    ? initialCenter.longitude
    : DEFAULT_CENTER.longitude;
  const safeZoom = Number.isFinite(initialZoom) ? initialZoom : 15;

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    html, body, #map {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
      background: ${initialDark ? '#0F172A' : '#E2E8F0'};
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .leaflet-control-attribution {
      font-size: 9px !important;
      background: rgba(255, 255, 255, 0.72) !important;
      padding: 1px 4px !important;
    }
    .nestcu-pin {
      display: flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      border-radius: 14px;
      border: 2.5px solid #FFFFFF;
      box-shadow: 0 3px 8px rgba(15, 23, 42, 0.35);
      color: #FFFFFF;
      font-weight: 700;
      font-size: 11px;
    }
    .nestcu-label-pin {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 4px 8px;
      border-radius: 14px;
      border: 2px solid #FFFFFF;
      box-shadow: 0 3px 8px rgba(15, 23, 42, 0.35);
      color: #FFFFFF;
      font-weight: 700;
      font-size: 11px;
      white-space: nowrap;
    }
    .nestcu-user-wrap {
      position: relative;
      width: 24px;
      height: 24px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .nestcu-user-pulse {
      position: absolute;
      width: 24px;
      height: 24px;
      border-radius: 12px;
      background: rgba(37, 99, 235, 0.32);
      animation: nestcuPulse 1.8s ease-out infinite;
    }
    .nestcu-user-dot {
      width: 13px;
      height: 13px;
      border-radius: 7px;
      background: #2563EB;
      border: 2.5px solid #FFFFFF;
      box-shadow: 0 2px 6px rgba(37, 99, 235, 0.5);
      z-index: 2;
    }
    @keyframes nestcuPulse {
      0% { transform: scale(0.75); opacity: 0.9; }
      70% { transform: scale(1.65); opacity: 0; }
      100% { transform: scale(1.65); opacity: 0; }
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    (function () {
      var LIGHT_TILES = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
      var DARK_TILES = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
      var currentDark = ${initialDark ? 'true' : 'false'};
      var isInteractive = true;
      var suppressNextMoveEnd = false;

      function postToRN(payload) {
        var msg = JSON.stringify(payload);
        if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
          window.ReactNativeWebView.postMessage(msg);
        } else if (window.parent && window.parent !== window) {
          window.parent.postMessage(msg, '*');
        }
      }

      if (typeof L === 'undefined') {
        document.getElementById('map').innerHTML =
          '<div style="display:flex;height:100%;align-items:center;justify-content:center;color:#475569;font-size:13px;padding:16px;text-align:center;">Unable to load OpenStreetMap tiles. Please check internet access.</div>';
        return;
      }

      var map = L.map('map', {
        center: [${safeLat}, ${safeLng}],
        zoom: ${safeZoom},
        zoomControl: false,
        attributionControl: true
      });

      var tileLayer = L.tileLayer(currentDark ? DARK_TILES : LIGHT_TILES, {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap'
      }).addTo(map);

      var markerLayer = L.layerGroup().addTo(map);
      var routeLayer = L.layerGroup().addTo(map);
      var userLayer = L.layerGroup().addTo(map);
      var lastCenterKey = '';

      function escapeHtml(str) {
        return String(str || '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;');
      }

      map.on('click', function (e) {
        if (!isInteractive || !e || !e.latlng) return;
        postToRN({
          type: 'MAP_PRESS',
          latitude: e.latlng.lat,
          longitude: e.latlng.lng
        });
      });

      map.on('dragstart', function () {
        postToRN({ type: 'MAP_INTERACTION' });
      });

      map.on('moveend', function () {
        if (suppressNextMoveEnd) {
          suppressNextMoveEnd = false;
          return;
        }
        var c = map.getCenter();
        postToRN({
          type: 'REGION_CHANGE',
          latitude: c.lat,
          longitude: c.lng,
          zoom: map.getZoom()
        });
      });

      window.__nestcuCenterMap = function (lat, lng, zoom) {
        if (typeof lat !== 'number' || typeof lng !== 'number' || !isFinite(lat) || !isFinite(lng)) return;
        var targetZoom = typeof zoom === 'number' && isFinite(zoom) ? zoom : map.getZoom();
        suppressNextMoveEnd = true;
        map.setView([lat, lng], targetZoom, { animate: true });
      };

      window.__nestcuUpdateMap = function (state) {
        if (!state) return;
        isInteractive = state.interactive !== false;

        if (typeof state.isDark === 'boolean' && state.isDark !== currentDark) {
          currentDark = state.isDark;
          document.body.style.background = currentDark ? '#0F172A' : '#E2E8F0';
          document.getElementById('map').style.background = currentDark ? '#0F172A' : '#E2E8F0';
          tileLayer.setUrl(currentDark ? DARK_TILES : LIGHT_TILES);
        }

        if (state.center && typeof state.center.latitude === 'number' && typeof state.center.longitude === 'number') {
          var z = typeof state.zoom === 'number' && isFinite(state.zoom) ? state.zoom : map.getZoom();
          var key = state.center.latitude.toFixed(6) + ',' + state.center.longitude.toFixed(6) + ',' + z;
          if (key !== lastCenterKey) {
            lastCenterKey = key;
            suppressNextMoveEnd = true;
            map.setView([state.center.latitude, state.center.longitude], z, { animate: true });
          }
        }

        markerLayer.clearLayers();
        if (Array.isArray(state.markers)) {
          state.markers.forEach(function (m, idx) {
            if (!m || typeof m.latitude !== 'number' || typeof m.longitude !== 'number') return;
            var color = m.color || '#2563EB';
            var html = m.label
              ? '<div class="nestcu-label-pin" style="background:' + escapeHtml(color) + ';">' + escapeHtml(m.label) + '</div>'
              : '<div class="nestcu-pin" style="background:' + escapeHtml(color) + ';">&#9679;</div>';
            var icon = L.divIcon({
              className: '',
              html: html,
              iconSize: m.label ? [72, 28] : [28, 28],
              iconAnchor: m.label ? [36, 14] : [14, 14]
            });
            var marker = L.marker([m.latitude, m.longitude], { icon: icon });
            if (m.title || m.description) {
              var popupHtml = '<strong>' + escapeHtml(m.title || 'Location') + '</strong>' +
                (m.description ? '<br/><span>' + escapeHtml(m.description) + '</span>' : '');
              marker.bindPopup(popupHtml);
            }
            marker.on('click', function () {
              postToRN({
                type: 'MARKER_PRESS',
                id: m.id !== undefined ? m.id : idx
              });
            });
            marker.addTo(markerLayer);
          });
        }

        routeLayer.clearLayers();
        if (Array.isArray(state.routeCoordinates) && state.routeCoordinates.length >= 2) {
          var latlngs = state.routeCoordinates
            .filter(function (c) { return c && typeof c.latitude === 'number' && typeof c.longitude === 'number'; })
            .map(function (c) { return [c.latitude, c.longitude]; });
          if (latlngs.length >= 2) {
            L.polyline(latlngs, {
              color: state.routeColor || '#2563EB',
              weight: state.routeWeight || 4,
              opacity: 0.9
            }).addTo(routeLayer);
          }
        }

        userLayer.clearLayers();
        if (state.userLocation && typeof state.userLocation.latitude === 'number' && typeof state.userLocation.longitude === 'number') {
          var userIcon = L.divIcon({
            className: '',
            html: '<div class="nestcu-user-wrap"><div class="nestcu-user-pulse"></div><div class="nestcu-user-dot"></div></div>',
            iconSize: [24, 24],
            iconAnchor: [12, 12]
          });
          L.marker([state.userLocation.latitude, state.userLocation.longitude], {
            icon: userIcon,
            interactive: false
          }).addTo(userLayer);
        }
      };

      postToRN({ type: 'MAP_READY' });
    })();
  </script>
</body>
</html>`;
}

const NestCUMap = forwardRef(
  (
    {
      center = DEFAULT_CENTER,
      zoom = 15,
      markers = [],
      userLocation = null,
      routeCoordinates = [],
      routeColor = '#2563EB',
      routeWeight = 4,
      interactive = false,
      height = 220,
      style,
      isDark: isDarkProp,
      showCenterButton = true,
      centerButtonStyle,
      onLocationSelect,
      onMarkerPress,
      onRegionChangeComplete,
      onMapInteractionStart,
      onCenterPress,
    },
    ref
  ) => {
    const storeIsDark = useAuthStore((state) => state.isDark);
    const isDark = typeof isDarkProp === 'boolean' ? isDarkProp : storeIsDark;

    const webViewRef = useRef(null);
    const isReadyRef = useRef(false);
    const [locatingGps, setLocatingGps] = useState(false);

    const normalizedCenter = useMemo(() => {
      if (isValidCoordPair(center?.latitude, center?.longitude)) {
        return { latitude: center.latitude, longitude: center.longitude };
      }
      return DEFAULT_CENTER;
    }, [center?.latitude, center?.longitude]);

    const initialCenterRef = useRef(normalizedCenter);
    const initialZoomRef = useRef(zoom);
    const initialDarkRef = useRef(isDark);

    const html = useMemo(
      () =>
        buildLeafletHtml(
          initialCenterRef.current,
          initialZoomRef.current,
          initialDarkRef.current
        ),
      []
    );

    const payload = useMemo(
      () => ({
        center: normalizedCenter,
        zoom,
        markers: Array.isArray(markers) ? markers : [],
        userLocation: isValidCoordPair(userLocation?.latitude, userLocation?.longitude)
          ? { latitude: userLocation.latitude, longitude: userLocation.longitude }
          : null,
        routeCoordinates: Array.isArray(routeCoordinates) ? routeCoordinates : [],
        routeColor,
        routeWeight,
        interactive: Boolean(interactive),
        isDark: Boolean(isDark),
      }),
      [
        normalizedCenter,
        zoom,
        markers,
        userLocation?.latitude,
        userLocation?.longitude,
        routeCoordinates,
        routeColor,
        routeWeight,
        interactive,
        isDark,
      ]
    );

    const pushStateToWebView = useCallback((nextPayload) => {
      if (!webViewRef.current || !isReadyRef.current) return;
      const serialized = JSON.stringify(nextPayload);
      webViewRef.current.injectJavaScript(
        `window.__nestcuUpdateMap && window.__nestcuUpdateMap(${serialized}); true;`
      );
    }, []);

    useEffect(() => {
      pushStateToWebView(payload);
    }, [payload, pushStateToWebView]);

    const centerMap = useCallback((latitude, longitude, zoomLevel) => {
      if (!isValidCoordPair(latitude, longitude)) return;
      if (webViewRef.current && isReadyRef.current) {
        const zArg = Number.isFinite(zoomLevel) ? zoomLevel : 'undefined';
        webViewRef.current.injectJavaScript(
          `window.__nestcuCenterMap && window.__nestcuCenterMap(${latitude}, ${longitude}, ${zArg}); true;`
        );
      }
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        centerOnLocation: (lat, lng, z) => centerMap(lat, lng, z),
        animateToRegion: (region) => {
          if (isValidCoordPair(region?.latitude, region?.longitude)) {
            centerMap(region.latitude, region.longitude, deltaToZoom(region));
          }
        },
        animateCamera: (camera) => {
          const lat = camera?.center?.latitude;
          const lng = camera?.center?.longitude;
          if (isValidCoordPair(lat, lng)) {
            centerMap(lat, lng, camera?.zoom);
          }
        },
      }),
      [centerMap]
    );

    const handleWebViewMessage = useCallback(
      (event) => {
        const raw = event?.nativeEvent?.data;
        if (!raw) return;
        try {
          const msg = JSON.parse(raw);
          if (msg.type === 'MAP_READY') {
            isReadyRef.current = true;
            pushStateToWebView(payload);
          } else if (msg.type === 'MAP_PRESS' && interactive) {
            if (isValidCoordPair(msg.latitude, msg.longitude)) {
              onLocationSelect?.({
                latitude: msg.latitude,
                longitude: msg.longitude,
              });
            }
          } else if (msg.type === 'MARKER_PRESS') {
            const matched = (markers || []).find((m, idx) => (m.id ?? idx) === msg.id);
            onMarkerPress?.(msg.id, matched || null);
          } else if (msg.type === 'REGION_CHANGE') {
            if (isValidCoordPair(msg.latitude, msg.longitude)) {
              onRegionChangeComplete?.({
                latitude: msg.latitude,
                longitude: msg.longitude,
                zoom: msg.zoom,
              });
            }
          } else if (msg.type === 'MAP_INTERACTION') {
            onMapInteractionStart?.();
          }
        } catch (err) {
          // Ignore malformed bridge payloads
        }
      },
      [
        interactive,
        markers,
        onLocationSelect,
        onMapInteractionStart,
        onMarkerPress,
        onRegionChangeComplete,
        payload,
        pushStateToWebView,
      ]
    );

    const handleCenterGpsPress = useCallback(async () => {
      if (typeof onCenterPress === 'function') {
        onCenterPress();
        return;
      }
      if (isValidCoordPair(userLocation?.latitude, userLocation?.longitude)) {
        centerMap(userLocation.latitude, userLocation.longitude, 16);
        return;
      }
      setLocatingGps(true);
      try {
        const res = await getSafeCurrentPosition({
          accuracy: Location.Accuracy.Balanced,
          timeoutMs: 6000,
          onLastKnownPosition: (lastCoords) => {
            if (isValidCoordPair(lastCoords?.latitude, lastCoords?.longitude)) {
              centerMap(lastCoords.latitude, lastCoords.longitude, 16);
            }
          },
        });
        if (isValidCoordPair(res?.coords?.latitude, res?.coords?.longitude)) {
          centerMap(res.coords.latitude, res.coords.longitude, 16);
        }
      } finally {
        setLocatingGps(false);
      }
    }, [centerMap, onCenterPress, userLocation?.latitude, userLocation?.longitude]);

    return (
      <View
        style={[
          styles.container,
          height !== undefined && height !== null ? { height } : null,
          isDark ? styles.containerDark : styles.containerLight,
          style,
        ]}
      >
        <WebView
          ref={webViewRef}
          source={{ html }}
          style={styles.webview}
          originWhitelist={['*']}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          nestedScrollEnabled={true}
          scrollEnabled={false}
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          onMessage={handleWebViewMessage}
          onLoadEnd={() => {
            isReadyRef.current = true;
            pushStateToWebView(payload);
          }}
        />

        {showCenterButton && (
          <TouchableOpacity
            onPress={handleCenterGpsPress}
            activeOpacity={0.85}
            style={[
              styles.gpsButton,
              isDark ? styles.gpsButtonDark : styles.gpsButtonLight,
              centerButtonStyle,
            ]}
            accessibilityLabel="Center on My GPS"
          >
            {locatingGps ? (
              <ActivityIndicator size="small" color={isDark ? '#93C5FD' : '#2563EB'} />
            ) : (
              <>
                <Feather
                  name="crosshair"
                  size={15}
                  color={isDark ? '#93C5FD' : '#2563EB'}
                />
                <Text
                  style={[
                    styles.gpsButtonText,
                    { color: isDark ? '#F8FAFC' : '#0F172A' },
                  ]}
                >
                  My GPS
                </Text>
              </>
            )}
          </TouchableOpacity>
        )}
      </View>
    );
  }
);

const styles = StyleSheet.create({
  container: {
    width: '100%',
    overflow: 'hidden',
    position: 'relative',
  },
  containerLight: {
    backgroundColor: '#E2E8F0',
  },
  containerDark: {
    backgroundColor: '#0F172A',
  },
  webview: {
    flex: 1,
    width: '100%',
    height: '100%',
    backgroundColor: 'transparent',
  },
  gpsButton: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.14,
    shadowRadius: 4,
    elevation: 4,
    zIndex: 10,
  },
  gpsButtonLight: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderColor: '#CBD5E1',
  },
  gpsButtonDark: {
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    borderColor: '#334155',
  },
  gpsButtonText: {
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 14,
    includeFontPadding: false,
  },
});

export default NestCUMap;
