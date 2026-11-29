import { Platform } from 'react-native';
import TileMapView, {
  Marker as TileMarker,
  Polyline as TilePolyline,
  PROVIDER_DEFAULT as TILE_PROVIDER_DEFAULT,
  PROVIDER_GOOGLE as TILE_PROVIDER_GOOGLE,
} from '../../web/MapViewStub';

const HAS_GOOGLE_MAPS_KEY = Boolean(process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY);

// Android without a Google Maps API key renders a blank white canvas with react-native-maps,
// so use the pure React Native Esri/OpenStreetMap tile map on Web and unkeyed Android builds.
const shouldPreferTileMap =
  Platform.OS === 'web' || (Platform.OS === 'android' && !HAS_GOOGLE_MAPS_KEY);

let nativeMaps = null;
if (!shouldPreferTileMap) {
  try {
    const loaded = require('react-native-maps');
    if (loaded && loaded.default) {
      nativeMaps = loaded;
    }
  } catch (err) {
    console.warn('react-native-maps unavailable, falling back to tile map:', err?.message || err);
    nativeMaps = null;
  }
}

const useTileMap = shouldPreferTileMap || !nativeMaps;

const MapView = useTileMap ? TileMapView : nativeMaps.default;
export const Marker = useTileMap ? TileMarker : nativeMaps.Marker || TileMarker;
export const Polyline = useTileMap ? TilePolyline : nativeMaps.Polyline || TilePolyline;
export const PROVIDER_DEFAULT = useTileMap
  ? TILE_PROVIDER_DEFAULT
  : nativeMaps.PROVIDER_DEFAULT || TILE_PROVIDER_DEFAULT;
export const PROVIDER_GOOGLE = useTileMap
  ? TILE_PROVIDER_GOOGLE
  : nativeMaps.PROVIDER_GOOGLE || TILE_PROVIDER_GOOGLE;

export default MapView;
