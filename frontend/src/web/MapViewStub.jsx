import React, {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  View,
  Text,
  StyleSheet,
  Image,
  TouchableOpacity,
  PanResponder,
  Platform,
} from 'react-native';
import Svg, { Polyline as SvgPolyline } from 'react-native-svg';
import { Feather } from '@expo/vector-icons';

const DEFAULT_CENTER = { latitude: 33.766, longitude: 72.36 };
const TILE_SIZE = 256;
const MIN_ZOOM = 11;
const MAX_ZOOM = 18;

function getTileUrl(z, x, y, useFallback = false) {
  if (useFallback) {
    return `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
  }
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`;
}

const MapProjectionContext = createContext(null);

function clampLat(lat) {
  return Math.max(-85.0511, Math.min(85.0511, lat));
}

function lngToWorldX(lng, zoom) {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  return ((lng + 180) / 360) * scale;
}

function latToWorldY(lat, zoom) {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const rad = (clampLat(lat) * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * scale;
}

function worldXToLng(x, zoom) {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  return (x / scale) * 360 - 180;
}

function worldYToLat(y, zoom) {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const n = Math.PI - (2 * Math.PI * y) / scale;
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

function deltaToZoom(region, width) {
  const lonDelta = region?.longitudeDelta || region?.latitudeDelta || 0.035;
  const w = Math.max(width || 360, 240);
  const raw = Math.log2((360 * w) / (TILE_SIZE * Math.max(lonDelta, 0.002)));
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, raw));
}

function zoomToRegion(centerLat, centerLng, zoom, width, height) {
  const w = Math.max(width || 360, 240);
  const h = Math.max(height || 260, 160);
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const longitudeDelta = (360 * w) / scale;
  const topLat = worldYToLat(latToWorldY(centerLat, zoom) - h / 2, zoom);
  const bottomLat = worldYToLat(latToWorldY(centerLat, zoom) + h / 2, zoom);
  return {
    latitude: centerLat,
    longitude: centerLng,
    latitudeDelta: Math.max(0.001, Math.abs(topLat - bottomLat)),
    longitudeDelta: Math.max(0.001, longitudeDelta),
  };
}

const MapView = forwardRef(
  (
    {
      children,
      style,
      initialRegion,
      region,
      onRegionChange,
      onRegionChangeComplete,
      onPress,
      onTouchStart,
      onPanDrag,
    },
    ref
  ) => {
    const startRegion = region || initialRegion || {
      latitude: DEFAULT_CENTER.latitude,
      longitude: DEFAULT_CENTER.longitude,
      latitudeDelta: 0.035,
      longitudeDelta: 0.035,
    };

    const [layout, setLayout] = useState({ width: 380, height: 280 });
    const [center, setCenter] = useState({
      latitude: startRegion.latitude ?? DEFAULT_CENTER.latitude,
      longitude: startRegion.longitude ?? DEFAULT_CENTER.longitude,
    });
    const [zoom, setZoom] = useState(() => deltaToZoom(startRegion, 380));
    const [failedTiles, setFailedTiles] = useState({});

    const centerRef = useRef(center);
    const zoomRef = useRef(zoom);
    const layoutRef = useRef(layout);
    const panStartRef = useRef({ lat: center.latitude, lng: center.longitude, moved: false });
    const hasSyncedInitialZoomRef = useRef(false);

    useEffect(() => {
      centerRef.current = center;
    }, [center]);

    useEffect(() => {
      zoomRef.current = zoom;
    }, [zoom]);

    useEffect(() => {
      layoutRef.current = layout;
    }, [layout]);

    // Sync zoom cleanly once container layout is known
    useEffect(() => {
      if (!hasSyncedInitialZoomRef.current && layout.width > 0) {
        hasSyncedInitialZoomRef.current = true;
        const target = region || initialRegion;
        if (target) {
          setZoom(deltaToZoom(target, layout.width));
        }
      }
    }, [layout.width, region, initialRegion]);

    // Sync controlled region updates
    useEffect(() => {
      if (region && typeof region.latitude === 'number' && typeof region.longitude === 'number') {
        setCenter({ latitude: region.latitude, longitude: region.longitude });
        if (region.longitudeDelta || region.latitudeDelta) {
          setZoom(deltaToZoom(region, layoutRef.current.width));
        }
      }
    }, [region?.latitude, region?.longitude, region?.longitudeDelta, region?.latitudeDelta]);

    const emitRegionChangeComplete = useCallback(
      (lat, lng, z) => {
        const nextReg = zoomToRegion(lat, lng, z, layoutRef.current.width, layoutRef.current.height);
        onRegionChange?.(nextReg);
        onRegionChangeComplete?.(nextReg);
      },
      [onRegionChange, onRegionChangeComplete]
    );

    useImperativeHandle(
      ref,
      () => ({
        animateToRegion: (nextReg) => {
          if (!nextReg) return;
          const nextLat = nextReg.latitude ?? centerRef.current.latitude;
          const nextLng = nextReg.longitude ?? centerRef.current.longitude;
          const nextZ =
            nextReg.longitudeDelta || nextReg.latitudeDelta
              ? deltaToZoom(nextReg, layoutRef.current.width)
              : zoomRef.current;
          setCenter({ latitude: nextLat, longitude: nextLng });
          setZoom(nextZ);
          emitRegionChangeComplete(nextLat, nextLng, nextZ);
        },
        animateCamera: (cam) => {
          const nextLat = cam?.center?.latitude ?? centerRef.current.latitude;
          const nextLng = cam?.center?.longitude ?? centerRef.current.longitude;
          const nextZ =
            typeof cam?.zoom === 'number'
              ? Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, cam.zoom))
              : zoomRef.current;
          setCenter({ latitude: nextLat, longitude: nextLng });
          setZoom(nextZ);
        },
        fitToCoordinates: (coords = []) => {
          if (!Array.isArray(coords) || coords.length === 0) return;
          let minLat = 90;
          let maxLat = -90;
          let minLng = 180;
          let maxLng = -180;
          coords.forEach((c) => {
            if (typeof c?.latitude === 'number' && typeof c?.longitude === 'number') {
              minLat = Math.min(minLat, c.latitude);
              maxLat = Math.max(maxLat, c.latitude);
              minLng = Math.min(minLng, c.longitude);
              maxLng = Math.max(maxLng, c.longitude);
            }
          });
          if (minLat <= maxLat && minLng <= maxLng) {
            const cLat = (minLat + maxLat) / 2;
            const cLng = (minLng + maxLng) / 2;
            const span = Math.max(maxLat - minLat, maxLng - minLng, 0.008) * 1.4;
            const nextZ = deltaToZoom({ longitudeDelta: span }, layoutRef.current.width);
            setCenter({ latitude: cLat, longitude: cLng });
            setZoom(nextZ);
          }
        },
      }),
      [emitRegionChangeComplete]
    );

    const project = useCallback(
      (coord) => {
        if (!coord || typeof coord.latitude !== 'number' || typeof coord.longitude !== 'number') {
          return null;
        }
        const cx = lngToWorldX(center.longitude, zoom);
        const cy = latToWorldY(center.latitude, zoom);
        const px = lngToWorldX(coord.longitude, zoom);
        const py = latToWorldY(coord.latitude, zoom);
        return {
          x: layout.width / 2 + (px - cx),
          y: layout.height / 2 + (py - cy),
        };
      },
      [center.latitude, center.longitude, zoom, layout.width, layout.height]
    );

    const panResponder = useMemo(
      () =>
        PanResponder.create({
          onStartShouldSetPanResponder: () => true,
          onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dx) > 3 || Math.abs(gs.dy) > 3,
          onPanResponderTerminationRequest: () => false,
          onPanResponderGrant: () => {
            panStartRef.current = {
              lat: centerRef.current.latitude,
              lng: centerRef.current.longitude,
              moved: false,
            };
            onTouchStart?.();
          },
          onPanResponderMove: (_, gs) => {
            if (Math.abs(gs.dx) > 3 || Math.abs(gs.dy) > 3) {
              panStartRef.current.moved = true;
              onPanDrag?.();
            }
            const z = zoomRef.current;
            const startX = lngToWorldX(panStartRef.current.lng, z);
            const startY = latToWorldY(panStartRef.current.lat, z);
            const nextLat = clampLat(worldYToLat(startY - gs.dy, z));
            const nextLng = worldXToLng(startX - gs.dx, z);
            setCenter({ latitude: nextLat, longitude: nextLng });
            const nextReg = zoomToRegion(
              nextLat,
              nextLng,
              z,
              layoutRef.current.width,
              layoutRef.current.height
            );
            onRegionChange?.(nextReg);
          },
          onPanResponderRelease: (evt, gs) => {
            if (!panStartRef.current.moved && onPress) {
              const locX = evt?.nativeEvent?.locationX ?? layoutRef.current.width / 2;
              const locY = evt?.nativeEvent?.locationY ?? layoutRef.current.height / 2;
              const z = zoomRef.current;
              const cx = lngToWorldX(centerRef.current.longitude, z);
              const cy = latToWorldY(centerRef.current.latitude, z);
              const targetLat = clampLat(worldYToLat(cy + (locY - layoutRef.current.height / 2), z));
              const targetLng = worldXToLng(cx + (locX - layoutRef.current.width / 2), z);
              onPress({
                nativeEvent: {
                  coordinate: { latitude: targetLat, longitude: targetLng },
                },
              });
              return;
            }
            emitRegionChangeComplete(
              centerRef.current.latitude,
              centerRef.current.longitude,
              zoomRef.current
            );
          },
        }),
      [emitRegionChangeComplete, onPanDrag, onPress, onRegionChange, onTouchStart]
    );

    const handleZoomDelta = (delta) => {
      const nextZ = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoomRef.current + delta));
      setZoom(nextZ);
      emitRegionChangeComplete(centerRef.current.latitude, centerRef.current.longitude, nextZ);
    };

    const handleResetCenter = () => {
      const targetLat = initialRegion?.latitude ?? DEFAULT_CENTER.latitude;
      const targetLng = initialRegion?.longitude ?? DEFAULT_CENTER.longitude;
      const targetZ = deltaToZoom(initialRegion || {}, layoutRef.current.width);
      setCenter({ latitude: targetLat, longitude: targetLng });
      setZoom(targetZ);
      emitRegionChangeComplete(targetLat, targetLng, targetZ);
    };

    const handleWheel = (e) => {
      if (Platform.OS !== 'web') return;
      const deltaY = e?.nativeEvent?.deltaY ?? e?.deltaY ?? 0;
      if (deltaY !== 0) {
        e?.preventDefault?.();
        handleZoomDelta(deltaY < 0 ? 0.6 : -0.6);
      }
    };

    // Compute visible OpenStreetMap slippy tiles
    const tileZoom = Math.max(MIN_ZOOM, Math.min(18, Math.floor(zoom)));
    const tileScale = Math.pow(2, zoom - tileZoom);
    const scaledTileSize = TILE_SIZE * tileScale;
    const maxTileIdx = Math.pow(2, tileZoom);

    const centerTileX = lngToWorldX(center.longitude, tileZoom) / TILE_SIZE;
    const centerTileY = latToWorldY(center.latitude, tileZoom) / TILE_SIZE;

    const halfTilesX = Math.ceil(layout.width / (2 * scaledTileSize)) + 1;
    const halfTilesY = Math.ceil(layout.height / (2 * scaledTileSize)) + 1;

    const minTx = Math.floor(centerTileX) - halfTilesX;
    const maxTx = Math.floor(centerTileX) + halfTilesX;
    const minTy = Math.max(0, Math.floor(centerTileY) - halfTilesY);
    const maxTy = Math.min(maxTileIdx - 1, Math.floor(centerTileY) + halfTilesY);

    const tiles = [];
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      const wrappedX = ((tx % maxTileIdx) + maxTileIdx) % maxTileIdx;
      for (let ty = minTy; ty <= maxTy; ty += 1) {
        const left = layout.width / 2 + (tx - centerTileX) * scaledTileSize;
        const top = layout.height / 2 + (ty - centerTileY) * scaledTileSize;
        const key = `${tileZoom}-${wrappedX}-${ty}`;
        tiles.push({ key, tx: wrappedX, ty, left, top });
      }
    }

    const contextValue = useMemo(
      () => ({
        project,
        width: layout.width,
        height: layout.height,
      }),
      [project, layout.width, layout.height]
    );

    return (
      <View
        style={[styles.container, style]}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          if (width > 0 && height > 0) {
            setLayout({ width, height });
          }
        }}
        {...(Platform.OS === 'web' ? { onWheel: handleWheel } : {})}
      >
        {/* Interactive Map Pan Surface + OSM Tiles */}
        <View
          style={StyleSheet.absoluteFill}
          {...panResponder.panHandlers}
        >
          {/* Subtle base map grid behind tiles */}
          <View style={styles.baseCanvas} pointerEvents="none" />

          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            {tiles.map((t) => {
              const tileState = failedTiles[t.key];
              if (tileState === 'dead') return null;
              const uri = getTileUrl(tileZoom, t.tx, t.ty, tileState === 'fallback');

              if (Platform.OS === 'web') {
                return React.createElement('img', {
                  key: `${t.key}-${tileState || 'primary'}`,
                  src: uri,
                  alt: '',
                  draggable: false,
                  referrerPolicy: 'no-referrer',
                  style: {
                    position: 'absolute',
                    left: `${t.left}px`,
                    top: `${t.top}px`,
                    width: `${scaledTileSize + 1}px`,
                    height: `${scaledTileSize + 1}px`,
                    pointerEvents: 'none',
                    userSelect: 'none',
                    display: 'block',
                  },
                  onError: () =>
                    setFailedTiles((prev) => {
                      const curr = prev[t.key];
                      if (curr === 'dead') return prev;
                      return { ...prev, [t.key]: curr === 'fallback' ? 'dead' : 'fallback' };
                    }),
                });
              }

              return (
                <Image
                  key={`${t.key}-${tileState || 'primary'}`}
                  source={{
                    uri,
                    headers: { 'User-Agent': 'NestCU-CampusApp/1.0' },
                  }}
                  resizeMode="cover"
                  style={{
                    position: 'absolute',
                    left: t.left,
                    top: t.top,
                    width: scaledTileSize + 1,
                    height: scaledTileSize + 1,
                  }}
                  onError={() =>
                    setFailedTiles((prev) => {
                      const curr = prev[t.key];
                      if (curr === 'dead') return prev;
                      return { ...prev, [t.key]: curr === 'fallback' ? 'dead' : 'fallback' };
                    })
                  }
                />
              );
            })}
          </View>
        </View>

        {/* Markers & Polylines Overlay */}
        <MapProjectionContext.Provider value={contextValue}>
          <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
            {children}
          </View>
        </MapProjectionContext.Provider>

        {/* Map Zoom & Recenter Controls */}
        <View style={styles.controlsCol} pointerEvents="box-none">
          <TouchableOpacity
            style={styles.controlBtn}
            onPress={() => handleZoomDelta(1)}
            activeOpacity={0.8}
          >
            <Feather name="plus" size={16} color="#0F172A" />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.controlBtn}
            onPress={() => handleZoomDelta(-1)}
            activeOpacity={0.8}
          >
            <Feather name="minus" size={16} color="#0F172A" />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.controlBtn}
            onPress={handleResetCenter}
            activeOpacity={0.8}
          >
            <Feather name="crosshair" size={15} color="#2563EB" />
          </TouchableOpacity>
        </View>

        {/* Attribution Pill */}
        <View style={styles.attributionPill} pointerEvents="none">
          <Text style={styles.attributionText}>
            © Esri · OpenStreetMap · {center.latitude.toFixed(4)}, {center.longitude.toFixed(4)}
          </Text>
        </View>
      </View>
    );
  }
);

export const Marker = ({ coordinate, title, description, onPress, children, anchor }) => {
  const ctx = useContext(MapProjectionContext);
  const [size, setSize] = useState({ width: 34, height: 34 });
  if (!ctx || !coordinate) return null;

  const point = ctx.project(coordinate);
  if (!point) return null;

  const anchorX = anchor?.x ?? 0.5;
  const anchorY = anchor?.y ?? 0.5;

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      onPress={() => onPress?.({ nativeEvent: { coordinate } })}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width > 0 && height > 0 && (Math.abs(width - size.width) > 1 || Math.abs(height - size.height) > 1)) {
          setSize({ width, height });
        }
      }}
      style={[
        styles.markerContainer,
        {
          left: point.x - size.width * anchorX,
          top: point.y - size.height * anchorY,
        },
      ]}
    >
      {children ? (
        children
      ) : (
        <View style={styles.defaultPin}>
          <Feather name="map-pin" size={16} color="#FFFFFF" />
        </View>
      )}
      {title && !children ? (
        <View style={styles.markerLabelPill}>
          <Text style={styles.markerText} numberOfLines={1}>
            {title}
          </Text>
          {description ? (
            <Text style={styles.markerSub} numberOfLines={1}>
              {description}
            </Text>
          ) : null}
        </View>
      ) : null}
    </TouchableOpacity>
  );
};

export const Polyline = ({ coordinates = [], strokeColor = '#2563EB', strokeWidth = 4 }) => {
  const ctx = useContext(MapProjectionContext);
  if (!ctx || !Array.isArray(coordinates) || coordinates.length < 2) return null;

  const pts = coordinates
    .map((c) => ctx.project(c))
    .filter(Boolean)
    .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(' ');

  if (!pts) return null;

  return (
    <Svg
      width={ctx.width}
      height={ctx.height}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
    >
      <SvgPolyline
        points={pts}
        fill="none"
        stroke={strokeColor}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
};

export const PROVIDER_DEFAULT = 'default';
export const PROVIDER_GOOGLE = 'google';

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
    position: 'relative',
    minHeight: 180,
  },
  baseCanvas: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#E8EEF5',
  },
  controlsCol: {
    position: 'absolute',
    top: '34%',
    right: 12,
    gap: 6,
    zIndex: 30,
  },
  controlBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 3,
  },
  attributionPill: {
    position: 'absolute',
    bottom: 6,
    left: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.82)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    zIndex: 20,
  },
  attributionText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#475569',
  },
  markerContainer: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 15,
  },
  defaultPin: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#2563EB',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
  },
  markerLabelPill: {
    marginTop: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    maxWidth: 150,
  },
  markerText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F172A',
  },
  markerSub: {
    fontSize: 10,
    color: '#64748B',
  },
});

export default MapView;
