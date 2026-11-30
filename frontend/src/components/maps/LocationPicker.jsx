import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  Modal,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  FlatList,
  Dimensions,
  Platform
} from 'react-native';
import NestCUMap from '../common/NestCUMap';
import MapErrorBoundary from './MapErrorBoundary';
import * as Location from 'expo-location';
import {
  getSafeCurrentPosition,
  CAMPUS_DEFAULT_COORDS,
  CAMPUS_DEFAULT_REGION,
  isValidCoordPair,
} from '../../utils/locationHelper';
import { Feather } from '@expo/vector-icons';
import { colors, typography, spacing, radii } from '../../theme';
import GlassCard from '../glass/GlassCard';
import AnimatedButton from '../animated/AnimatedButton';

const { width, height } = Dimensions.get('window');

// Campus & local preset locations
const PRESET_LOCATIONS = [
  { address: 'COMSATS Attock Main Gate', lat: 33.7660, lng: 72.3600, icon: 'shield' },
  { address: 'Admin Block & Academics', lat: 33.7665, lng: 72.3608, icon: 'briefcase' },
  { address: 'Central Library', lat: 33.7658, lng: 72.3615, icon: 'book-open' },
  { address: 'Boys & Girls Hostels', lat: 33.7672, lng: 72.3630, icon: 'home' },
  { address: 'Attock City Center / Kacheri', lat: 33.7710, lng: 72.3580, icon: 'map-pin' },
  { address: 'Attock General Bus Stand', lat: 33.7695, lng: 72.3520, icon: 'navigation' },
];

export default function LocationPicker({
  visible,
  onClose,
  onSelectLocation,
  initialLocation,
  title = "Select Location"
}) {
  const [mode, setMode] = useState('map'); // 'map' | 'type'
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [userLocation, setUserLocation] = useState(null);
  
  const hasInitialValidCoords = isValidCoordPair(initialLocation?.lat, initialLocation?.lng);

  // Selected location state
  const [selectedLoc, setSelectedLoc] = useState({
    address: initialLocation?.address || (typeof initialLocation === 'string' ? initialLocation : CAMPUS_DEFAULT_COORDS.address),
    lat: hasInitialValidCoords ? initialLocation.lat : CAMPUS_DEFAULT_COORDS.lat,
    lng: hasInitialValidCoords ? initialLocation.lng : CAMPUS_DEFAULT_COORDS.lng
  });

  // Map region state (default campus center)
  const [region, setRegion] = useState(
    hasInitialValidCoords
      ? {
          latitude: initialLocation.lat,
          longitude: initialLocation.lng,
          latitudeDelta: 0.015,
          longitudeDelta: 0.015,
        }
      : CAMPUS_DEFAULT_REGION
  );

  const mapRef = useRef(null);
  const debounceTimer = useRef(null);

  // Request permissions & initialize user position safely (getLastKnownPositionAsync first, then balanced GPS)
  useEffect(() => {
    if (visible) {
      let active = true;
      (async () => {
        const res = await getSafeCurrentPosition({
          accuracy: Location.Accuracy.Balanced,
          timeoutMs: 8000,
          onLastKnownPosition: (lastCoords) => {
            if (!active) return;
            setPermissionDenied(false);
            setUserLocation({ latitude: lastCoords.latitude, longitude: lastCoords.longitude });
            if (hasInitialValidCoords) return;
            const fastReg = {
              latitude: lastCoords.latitude,
              longitude: lastCoords.longitude,
              latitudeDelta: 0.015,
              longitudeDelta: 0.015,
            };
            setRegion(fastReg);
            mapRef.current?.animateToRegion?.(fastReg, 350);
          },
        });
        if (!active) return;
        setPermissionDenied(!res.granted);
        if (!res.isFallback && isValidCoordPair(res.coords?.latitude, res.coords?.longitude)) {
          setUserLocation({ latitude: res.coords.latitude, longitude: res.coords.longitude });
        }
        if (!hasInitialValidCoords) {
          const validCoords = isValidCoordPair(res.coords?.latitude, res.coords?.longitude)
            ? res.coords
            : CAMPUS_DEFAULT_COORDS;
          const newReg = {
            latitude: validCoords.latitude,
            longitude: validCoords.longitude,
            latitudeDelta: 0.015,
            longitudeDelta: 0.015,
          };
          setRegion(newReg);
          mapRef.current?.animateToRegion?.(newReg, 500);
          if (!res.isFallback) {
            reverseGeocode(validCoords.latitude, validCoords.longitude);
          } else {
            setSelectedLoc({
              address: CAMPUS_DEFAULT_COORDS.address,
              lat: validCoords.latitude,
              lng: validCoords.longitude,
            });
          }
        }
      })();
      return () => {
        active = false;
      };
    }
  }, [visible]);

  // Reverse geocode lat/lng to human readable address (with Web Nominatim fallback)
  const reverseGeocode = async (latitude, longitude) => {
    setGeocoding(true);
    try {
      if (Platform.OS === 'web') {
        const resp = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(latitude)}&lon=${encodeURIComponent(longitude)}`,
          { headers: { Accept: 'application/json' } }
        );
        if (resp.ok) {
          const data = await resp.json();
          const addr = data?.address || {};
          const parts = [
            data?.name || addr.road || addr.neighbourhood || addr.suburb,
            addr.city || addr.town || addr.county || 'Attock',
          ].filter(Boolean);
          const formatted = parts.join(', ') || data?.display_name?.split(',').slice(0, 2).join(', ');
          if (formatted) {
            setSelectedLoc({ address: formatted, lat: latitude, lng: longitude });
            return;
          }
        }
        setSelectedLoc({
          address: `Custom Location (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`,
          lat: latitude,
          lng: longitude
        });
        return;
      }

      const results = await Location.reverseGeocodeAsync({ latitude, longitude });
      if (results && results.length > 0) {
        const item = results[0];
        const formatted = [
          item.name || item.street,
          item.subregion || item.city || item.district,
          'Attock'
        ].filter(Boolean).join(', ');
        
        setSelectedLoc({
          address: formatted || `Location (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`,
          lat: latitude,
          lng: longitude
        });
      } else {
        setSelectedLoc({
          address: `Lat: ${latitude.toFixed(4)}, Lng: ${longitude.toFixed(4)}`,
          lat: latitude,
          lng: longitude
        });
      }
    } catch (e) {
      setSelectedLoc({
        address: `Custom Location (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`,
        lat: latitude,
        lng: longitude
      });
    } finally {
      setGeocoding(false);
    }
  };

  // Handle map region change end (center pin drag UX)
  const handleRegionChangeComplete = (newRegion) => {
    if (!isValidCoordPair(newRegion?.latitude, newRegion?.longitude)) return;
    setRegion(newRegion);
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(() => {
      reverseGeocode(newRegion.latitude, newRegion.longitude);
    }, 400);
  };

  // Search geocode autocomplete (with Web Nominatim fallback)
  const handleSearchChange = (text) => {
    setQuery(text);
    if (debounceTimer.current) clearTimeout(debounceTimer.current);
    if (!text.trim()) {
      setSuggestions([]);
      return;
    }

    debounceTimer.current = setTimeout(async () => {
      setLoading(true);
      try {
        const searchQuery = text.toLowerCase().includes('attock') ? text : `${text}, Attock`;
        if (Platform.OS === 'web') {
          const resp = await fetch(
            `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(searchQuery)}&limit=5`,
            { headers: { Accept: 'application/json' } }
          );
          if (resp.ok) {
            const rows = await resp.json();
            if (Array.isArray(rows) && rows.length > 0) {
              setSuggestions(
                rows.map((r, idx) => ({
                  id: `sug-${r.place_id || idx}`,
                  address: r.display_name?.split(',').slice(0, 3).join(', ') || text,
                  lat: parseFloat(r.lat),
                  lng: parseFloat(r.lon),
                }))
              );
              return;
            }
          }
          setSuggestions([]);
          return;
        }

        const results = await Location.geocodeAsync(searchQuery);
        if (results && results.length > 0) {
          setSuggestions(results.map((r, idx) => ({
            id: `sug-${idx}`,
            address: text,
            lat: r.latitude,
            lng: r.longitude
          })));
        } else {
          setSuggestions([]);
        }
      } catch (e) {
        setSuggestions([]);
      } finally {
        setLoading(false);
      }
    }, 350);
  };

  const handleSelectPreset = (preset) => {
    const newLoc = { address: preset.address, lat: preset.lat, lng: preset.lng };
    setSelectedLoc(newLoc);
    setRegion({
      latitude: preset.lat,
      longitude: preset.lng,
      latitudeDelta: 0.008,
      longitudeDelta: 0.008,
    });
    if (mapRef.current) {
      mapRef.current.animateToRegion({
        latitude: preset.lat,
        longitude: preset.lng,
        latitudeDelta: 0.008,
        longitudeDelta: 0.008,
      }, 500);
    }
  };

  const handleConfirm = () => {
    onSelectLocation(selectedLoc);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Feather name="x" size={22} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>{title}</Text>
          <View style={{ width: 40 }} />
        </View>

        {/* Mode Toggle */}
        <View style={styles.toggleContainer}>
          <TouchableOpacity
            style={[styles.toggleBtn, mode === 'map' && styles.toggleBtnActive]}
            onPress={() => setMode('map')}
          >
            <Feather name="map-pin" size={16} color={mode === 'map' ? colors.primary : colors.textSecondary} />
            <Text style={[styles.toggleText, mode === 'map' && styles.toggleTextActive]}>Pick on Map</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.toggleBtn, mode === 'type' && styles.toggleBtnActive]}
            onPress={() => setMode('type')}
          >
            <Feather name="edit-3" size={16} color={mode === 'type' ? colors.primary : colors.textSecondary} />
            <Text style={[styles.toggleText, mode === 'type' && styles.toggleTextActive]}>Enter Address</Text>
          </TouchableOpacity>
        </View>

        {mode === 'map' ? (
          <View style={styles.mapWrapper}>
            <MapErrorBoundary
              fallbackTitle="Interactive Map Unavailable"
              fallbackCoords={region}
              fallbackAddress={selectedLoc.address}
              onSelectFallbackLocation={(loc) => {
                setSelectedLoc(loc);
                onSelectLocation(loc);
                onClose();
              }}
            >
              <NestCUMap
                ref={mapRef}
                center={{ latitude: region.latitude, longitude: region.longitude }}
                zoom={15}
                height="100%"
                style={StyleSheet.absoluteFillObject}
                interactive={true}
                userLocation={!permissionDenied ? userLocation : null}
                centerButtonStyle={{ bottom: 136, right: 16 }}
                markers={[
                  {
                    id: 'selected-pin',
                    latitude: region.latitude,
                    longitude: region.longitude,
                    title: selectedLoc.address || 'Selected Location',
                    color: colors.primary,
                    label: 'Selected',
                  },
                ]}
                onLocationSelect={({ latitude, longitude }) => {
                  const nextReg = {
                    latitude,
                    longitude,
                    latitudeDelta: region.latitudeDelta || 0.015,
                    longitudeDelta: region.longitudeDelta || 0.015,
                  };
                  handleRegionChangeComplete(nextReg);
                  mapRef.current?.animateToRegion?.(nextReg, 350);
                }}
                onRegionChangeComplete={handleRegionChangeComplete}
              />
            </MapErrorBoundary>

            {permissionDenied && (
              <View style={{
                position: 'absolute',
                top: 78,
                left: 16,
                right: 64,
                backgroundColor: 'rgba(30, 41, 59, 0.90)',
                paddingVertical: 6,
                paddingHorizontal: 12,
                borderRadius: radii.md,
                flexDirection: 'row',
                alignItems: 'center',
                borderWidth: 1,
                borderColor: colors.border,
                zIndex: 10
              }}>
                <Feather name="info" size={14} color={colors.warning} style={{ marginRight: 6 }} />
                <Text style={{ ...typography.caption, color: '#F8FAFC', flex: 1 }}>
                  Location access off. Centered on Campus Gate.
                </Text>
              </View>
            )}

            {/* Fixed Center Pin Overlay */}
            <View style={styles.centerPinContainer} pointerEvents="none">
              <View style={styles.pinWrapper}>
                <View style={styles.pinBubble}>
                  <Feather name="navigation" size={18} color="#FFF" />
                </View>
                <View style={styles.pinStem} />
                <View style={styles.pinShadow} />
              </View>
            </View>

            {/* Address Pill Display */}
            <GlassCard style={styles.addressPill}>
              {geocoding ? (
                <View style={styles.loadingRow}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Text style={styles.addressTextLoading}>Resolving location address...</Text>
                </View>
              ) : (
                <View style={styles.addressRow}>
                  <Feather name="map-pin" size={18} color={colors.primary} style={{ marginRight: 8 }} />
                  <Text style={styles.addressText} numberOfLines={2}>
                    {selectedLoc.address}
                  </Text>
                </View>
              )}
            </GlassCard>

            {/* Quick Presets Row */}
            <View style={styles.presetsOverlay}>
              <FlatList
                horizontal
                showsHorizontalScrollIndicator={false}
                data={PRESET_LOCATIONS}
                keyExtractor={(item) => item.address}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={[
                      styles.presetChip,
                      selectedLoc.address === item.address && styles.presetChipActive
                    ]}
                    onPress={() => handleSelectPreset(item)}
                  >
                    <Feather
                      name={item.icon}
                      size={13}
                      color={selectedLoc.address === item.address ? colors.primary : colors.textSecondary}
                      style={{ marginRight: 4 }}
                    />
                    <Text
                      style={[
                        styles.presetChipText,
                        selectedLoc.address === item.address && styles.presetChipTextActive
                      ]}
                    >
                      {item.address.split(' ')[0]} {item.address.split(' ')[1] || ''}
                    </Text>
                  </TouchableOpacity>
                )}
              />
            </View>
          </View>
        ) : (
          /* Type Mode */
          <View style={styles.typeWrapper}>
            <View style={styles.searchBar}>
              <Feather name="search" size={18} color={colors.textSecondary} style={{ marginRight: 10 }} />
              <TextInput
                style={styles.searchInput}
                placeholder="Search campus or city address..."
                placeholderTextColor={colors.textMuted}
                value={query}
                onChangeText={handleSearchChange}
                autoFocus
              />
              {query ? (
                <TouchableOpacity onPress={() => handleSearchChange('')}>
                  <Feather name="x-circle" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Preset locations list */}
            <Text style={styles.sectionHeader}>Campus Quick Select</Text>
            <FlatList
              data={PRESET_LOCATIONS}
              keyExtractor={(item) => item.address}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={styles.presetListItem}
                  onPress={() => {
                    handleSelectPreset(item);
                    setMode('map');
                  }}
                >
                  <View style={styles.presetIconBox}>
                    <Feather name={item.icon} size={18} color={colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.presetTitle}>{item.address}</Text>
                    <Text style={styles.presetCoords}>
                      Lat: {item.lat.toFixed(4)}, Lng: {item.lng.toFixed(4)}
                    </Text>
                  </View>
                  <Feather name="chevron-right" size={18} color={colors.textMuted} />
                </TouchableOpacity>
              )}
            />

            {/* Autocomplete suggestions */}
            {suggestions.length > 0 && (
              <View style={styles.suggestionsContainer}>
                {suggestions.map((sug) => (
                  <TouchableOpacity
                    key={sug.id}
                    style={styles.suggestionItem}
                    onPress={() => {
                      const nextReg = {
                        latitude: sug.lat,
                        longitude: sug.lng,
                        latitudeDelta: 0.008,
                        longitudeDelta: 0.008,
                      };
                      setSelectedLoc({ address: sug.address, lat: sug.lat, lng: sug.lng });
                      setRegion(nextReg);
                      setMode('map');
                      mapRef.current?.animateToRegion(nextReg, 400);
                    }}
                  >
                    <Feather name="map-pin" size={16} color={colors.primary} style={{ marginRight: 10 }} />
                    <Text style={styles.suggestionText}>{sug.address}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        )}

        {/* Footer Confirm Button */}
        <View style={styles.footer}>
          <AnimatedButton
            title="Confirm Location"
            onPress={handleConfirm}
            style={styles.confirmBtn}
          />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.base,
    paddingTop: Platform.OS === 'ios' ? 50 : spacing.base,
    paddingBottom: spacing.sm,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: radii.full,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    ...typography.h3,
    color: colors.text,
  },
  toggleContainer: {
    flexDirection: 'row',
    padding: spacing.xs,
    marginHorizontal: spacing.base,
    marginVertical: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  toggleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
  },
  toggleBtnActive: {
    backgroundColor: colors.primary + '15',
  },
  toggleText: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    fontWeight: '600',
    marginLeft: 6,
  },
  toggleTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  mapWrapper: {
    flex: 1,
    minHeight: Math.max(320, Math.round(height * 0.55)),
    borderRadius: 16,
    marginHorizontal: spacing.base,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#E2E8F0',
  },
  map: {
    ...StyleSheet.absoluteFillObject,
  },
  centerPinContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pinWrapper: {
    alignItems: 'center',
    marginBottom: 36, // center pin point on map center
  },
  pinBubble: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
  },
  pinStem: {
    width: 3,
    height: 12,
    backgroundColor: colors.primary,
  },
  pinShadow: {
    width: 12,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(0,0,0,0.3)',
    marginTop: 2,
  },
  addressPill: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    right: 64,
    paddingVertical: 10,
    paddingHorizontal: spacing.base,
    borderRadius: 16,
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  addressText: {
    ...typography.body,
    fontWeight: '600',
    color: colors.text,
    flex: 1,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  addressTextLoading: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    marginLeft: spacing.sm,
  },
  presetsOverlay: {
    position: 'absolute',
    bottom: 34,
    left: spacing.base,
    right: spacing.base,
  },
  presetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.xs + 2,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginRight: spacing.xs,
    elevation: 2,
  },
  presetChipActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primary + '10',
  },
  presetChipText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  presetChipTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  typeWrapper: {
    flex: 1,
    paddingHorizontal: spacing.base,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.xl,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    marginBottom: spacing.base,
  },
  searchInput: {
    flex: 1,
    ...typography.body,
    color: colors.text,
  },
  sectionHeader: {
    ...typography.subtitle,
    color: colors.textSecondary,
    marginBottom: spacing.sm,
  },
  presetListItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.base,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.sm,
  },
  presetIconBox: {
    width: 36,
    height: 36,
    borderRadius: radii.md,
    backgroundColor: colors.primary + '15',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: spacing.base,
  },
  presetTitle: {
    ...typography.body,
    fontWeight: '600',
    color: colors.text,
  },
  presetCoords: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
  suggestionsContainer: {
    marginTop: spacing.base,
  },
  suggestionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.base,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    marginBottom: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
  },
  suggestionText: {
    ...typography.body,
    color: colors.text,
  },
  footer: {
    padding: spacing.base,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  confirmBtn: {
    width: '100%',
  },
});
