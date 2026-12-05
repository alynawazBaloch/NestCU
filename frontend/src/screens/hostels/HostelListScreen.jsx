import React, { useState, useRef, useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  ScrollView,
  Dimensions,
  Image
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import NestCUMap from '../../components/common/NestCUMap';
import MapErrorBoundary from '../../components/maps/MapErrorBoundary';
import {
  CAMPUS_DEFAULT_COORDS,
  CAMPUS_DEFAULT_REGION,
  getSafeCurrentPosition,
  isValidCoordPair,
} from '../../utils/locationHelper';
import Animated, { FadeInRight, FadeInUp, FadeOutDown } from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import { colors, typography, spacing, radii } from '../../theme';
import { useTheme } from '../../context/ThemeContext';
import api, { isRequestCanceled, retryOnNetworkError } from '../../utils/api';
import { fetchWithCache } from '../../utils/queryCache';

const getDistanceKm = (lat1, lon1, lat2, lon2) => {
  const toRad = (v) => (v * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};
import GlassCard from '../../components/glass/GlassCard';
import FilterChip from '../../components/animated/FilterChip';
import SkeletonShimmer from '../../components/animated/SkeletonShimmer';
import BottomSheet from '../../components/animated/BottomSheet';
import AnimatedButton from '../../components/animated/AnimatedButton';
import AnimatedInput from '../../components/animated/AnimatedInput';
import Toast from '../../components/animated/Toast';

const CUI_COORDS = { latitude: CAMPUS_DEFAULT_COORDS.latitude, longitude: CAMPUS_DEFAULT_COORDS.longitude };
const { height: SCREEN_HEIGHT } = Dimensions.get('window');

export default function HostelListScreen({ navigation }) {
  const { isDark, colors: activeColors } = useTheme();
  const toastRef = useRef(null);
  const filterSheetRef = useRef(null);
  const mapRef = useRef(null);
  const abortControllerRef = useRef(null);

  const [viewMode, setViewMode] = useState('list'); // 'list' | 'map'
  const [hostels, setHostels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [hasLocationPermission, setHasLocationPermission] = useState(false);
  const [userLocation, setUserLocation] = useState(null);
  const [mapRegion, setMapRegion] = useState(CAMPUS_DEFAULT_REGION);
  const [sortNearest, setSortNearest] = useState(false);
  const [locatingNearest, setLocatingNearest] = useState(false);

  // Selected Pin for Map View Preview
  const [selectedHostelPin, setSelectedHostelPin] = useState(null);

  const handleToggleNearest = async () => {
    if (sortNearest) {
      setSortNearest(false);
      return;
    }
    if (userLocation && isValidCoordPair(userLocation.latitude, userLocation.longitude)) {
      setSortNearest(true);
      return;
    }
    setLocatingNearest(true);
    try {
      const res = await getSafeCurrentPosition({
        onLastKnownPosition: (lastCoords) => {
          const next = {
            latitude: lastCoords.latitude,
            longitude: lastCoords.longitude,
            latitudeDelta: 0.02,
            longitudeDelta: 0.02,
          };
          setHasLocationPermission(true);
          setUserLocation({ latitude: lastCoords.latitude, longitude: lastCoords.longitude });
          setMapRegion(next);
          mapRef.current?.animateToRegion?.(next, 400);
        },
      });
      setHasLocationPermission(Boolean(res.granted));
      if (!res.isFallback && isValidCoordPair(res.coords?.latitude, res.coords?.longitude)) {
        const coords = { latitude: res.coords.latitude, longitude: res.coords.longitude };
        setUserLocation(coords);
        const next = { ...coords, latitudeDelta: 0.02, longitudeDelta: 0.02 };
        setMapRegion(next);
        mapRef.current?.animateToRegion?.(next, 500);
      } else {
        setUserLocation(CUI_COORDS);
      }
      setSortNearest(true);
    } catch {
      toastRef.current?.show('Using campus center to sort nearest hostels', 'info');
      setUserLocation(CUI_COORDS);
      setSortNearest(true);
    } finally {
      setLocatingNearest(false);
    }
  };

  // Filters & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGender, setSelectedGender] = useState('All'); // 'All' | 'Male' | 'Female' | 'Mixed'
  const [selectedAmenities, setSelectedAmenities] = useState([]);
  const [priceMax, setPriceMax] = useState('');

  const amenitiesList = [
    'WiFi', 
    'Mess / Food', 
    'Air Conditioning (AC)', 
    'Backup Generator', 
    'UPS Inverter', 
    'Laundry Service', 
    'Attached Bath', 
    'Security Guard', 
    'Study Room', 
    'Car/Bike Parking'
  ];

  const fetchHostels = useCallback(async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const amenitiesQuery = selectedAmenities.join(',');
    let url = `/hostels?genderPolicy=${selectedGender}&amenities=${amenitiesQuery}`;
    if (searchQuery.trim()) url += `&search=${encodeURIComponent(searchQuery.trim())}`;
    if (priceMax) url += `&priceMax=${priceMax}`;

    let hadCache = false;
    try {
      await fetchWithCache(
        `hostels:${url}`,
        async () => {
          const response = await retryOnNetworkError(
            () => api.get(url, { signal: controller.signal }),
            { retries: 1, delayMs: 800, signal: controller.signal }
          );
          const data = response.data;
          return Array.isArray(data) ? data : (Array.isArray(data?.hostels) ? data.hostels : []);
        },
        {
          onData: (list, { fromCache }) => {
            if (controller.signal.aborted) return;
            if (fromCache) hadCache = true;
            setHostels(Array.isArray(list) ? list : []);
            setLoading(false);
          },
        }
      );
    } catch (e) {
      if (isRequestCanceled(e) || controller.signal.aborted) return;
      console.error(e);
      if (!hadCache) {
        toastRef.current?.show('Failed to fetch hostels', 'error');
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [selectedGender, selectedAmenities, priceMax, searchQuery]);

  useFocusEffect(
    useCallback(() => {
      fetchHostels();
      return () => {
        if (abortControllerRef.current) {
          abortControllerRef.current.abort();
        }
      };
    }, [fetchHostels])
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchHostels();
    setRefreshing(false);
  };

  const toggleAmenity = (name) => {
    if (selectedAmenities.includes(name)) {
      setSelectedAmenities(selectedAmenities.filter(a => a !== name));
    } else {
      setSelectedAmenities([...selectedAmenities, name]);
    }
  };

  const clearFilters = () => {
    setSelectedGender('All');
    setSelectedAmenities([]);
    setPriceMax('');
    setSearchQuery('');
  };

  const hasActiveFilters = selectedGender !== 'All' || selectedAmenities.length > 0 || !!priceMax || !!searchQuery.trim();

  const getGenderColor = (policy) => {
    switch (policy?.toLowerCase()) {
      case 'male': return '#3B82F6';
      case 'female': return '#EC4899';
      case 'mixed': return '#8B5CF6';
      default: return colors.primary;
    }
  };

  const handlePinPress = (item) => {
    setSelectedHostelPin(item);
    if (mapRef.current && item.coordinates?.lat && item.coordinates?.lng) {
      mapRef.current.animateCamera({
        center: {
          latitude: item.coordinates.lat,
          longitude: item.coordinates.lng
        },
        zoom: 15
      }, { duration: 500 });
    }
  };

  const displayedHostels = sortNearest
    ? [...hostels].sort((a, b) => {
        const refCoords = userLocation || CUI_COORDS;
        const aDist = isValidCoordPair(a.coordinates?.lat, a.coordinates?.lng)
          ? getDistanceKm(refCoords.latitude, refCoords.longitude, a.coordinates.lat, a.coordinates.lng)
          : Number.POSITIVE_INFINITY;
        const bDist = isValidCoordPair(b.coordinates?.lat, b.coordinates?.lng)
          ? getDistanceKm(refCoords.latitude, refCoords.longitude, b.coordinates.lat, b.coordinates.lng)
          : Number.POSITIVE_INFINITY;
        return aDist - bDist;
      })
    : hostels;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: activeColors.background }]}>
      {/* Top Header */}
      <View style={[styles.header, { backgroundColor: activeColors.surface, borderBottomColor: activeColors.border }]}>
        <TouchableOpacity 
          onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTab')} 
          style={styles.backBtn}
          hitSlop={10}
        >
          <Feather name="arrow-left" size={24} color={activeColors.text} />
        </TouchableOpacity>
        
        <View style={styles.headerTitleCol}>
          <Text style={[styles.headerTitle, { color: activeColors.text }]}>Campus Hostels</Text>
          <Text style={[styles.headerSub, { color: activeColors.textSecondary }]}>Verified student accommodations</Text>
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity 
            onPress={() => navigation.navigate('MyHostelListings')} 
            style={styles.headerActionBtn}
          >
            <Feather name="bookmark" size={18} color={activeColors.primary} />
          </TouchableOpacity>
          <TouchableOpacity 
            onPress={() => navigation.navigate('AddHostel')} 
            style={styles.addListingBtn}
          >
            <Feather name="plus" size={16} color="#FFFFFF" />
            <Text style={styles.addListingBtnText}>List</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Search & View Toggle Bar */}
      <View style={[styles.searchBarRow, { backgroundColor: activeColors.surface }]}>
        <View style={[styles.searchBox, { backgroundColor: activeColors.inputBg, borderColor: activeColors.border }]}>
          <Feather name="search" size={16} color={activeColors.textSecondary} style={{ marginRight: spacing.xs }} />
          <AnimatedInput
            placeholder="Search by hostel name or area..."
            value={searchQuery}
            onChangeText={setSearchQuery}
            onSubmitEditing={fetchHostels}
            style={[styles.searchInputCustom, { color: activeColors.text }]}
            containerStyle={{ flex: 1, marginBottom: 0 }}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => { setSearchQuery(''); fetchHostels(); }}>
              <Feather name="x" size={16} color={activeColors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>

        {/* View Mode Toggle: List vs Map */}
        <View style={[styles.viewModeSegment, { backgroundColor: activeColors.inputBg, borderColor: activeColors.border }]}>
          <TouchableOpacity 
            style={[styles.segmentBtn, viewMode === 'list' && styles.segmentBtnActive]}
            onPress={() => setViewMode('list')}
          >
            <Feather name="list" size={16} color={viewMode === 'list' ? '#FFFFFF' : activeColors.textSecondary} />
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.segmentBtn, viewMode === 'map' && styles.segmentBtnActive]}
            onPress={() => setViewMode('map')}
          >
            <Feather name="map-pin" size={16} color={viewMode === 'map' ? '#FFFFFF' : activeColors.textSecondary} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Filter Chips Bar */}
      <View style={[styles.filtersRow, { backgroundColor: activeColors.surface, borderBottomColor: activeColors.border }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filtersScroll}>
          <FilterChip 
            label={locatingNearest ? 'Locating...' : 'Sort by Nearest'} 
            selected={sortNearest} 
            onPress={handleToggleNearest} 
          />
          <FilterChip 
            label={selectedGender === 'All' ? "Gender: All" : `Gender: ${selectedGender}`} 
            selected={selectedGender !== 'All'} 
            onPress={() => filterSheetRef.current?.show()} 
          />
          <FilterChip 
            label={selectedAmenities.length > 0 ? `Amenities (${selectedAmenities.length})` : "Amenities"} 
            selected={selectedAmenities.length > 0} 
            onPress={() => filterSheetRef.current?.show()} 
          />
          {priceMax ? (
            <FilterChip 
              label={`≤ PKR ${priceMax}`} 
              selected={true} 
              onPress={() => filterSheetRef.current?.show()} 
            />
          ) : null}
          {hasActiveFilters && (
            <TouchableOpacity onPress={clearFilters} style={styles.clearFiltersBtn}>
              <Text style={styles.clearFiltersBtnText}>Reset</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </View>

      {/* Main Content Area: Map View or List View */}
      {viewMode === 'map' ? (
        <View style={styles.mapContainer}>
          <MapErrorBoundary fallbackTitle="Hostels Map Unavailable" fallbackCoords={CUI_COORDS}>
            {(() => {
              const hostelMarkers = [
                {
                  id: 'campus-cui',
                  latitude: CUI_COORDS.latitude,
                  longitude: CUI_COORDS.longitude,
                  title: 'COMSATS University Attock Campus',
                  color: '#10B981',
                  label: 'CUI Campus',
                },
                ...hostels
                  .filter((item) => isValidCoordPair(item.coordinates?.lat, item.coordinates?.lng))
                  .map((item) => ({
                    id: item._id,
                    latitude: item.coordinates.lat,
                    longitude: item.coordinates.lng,
                    title: item.name,
                    description: `PKR ${item.pricePerMonth?.toLocaleString() || '0'}/mo`,
                    color: getGenderColor(item.genderPolicy),
                    label: `PKR ${Math.round((item.pricePerMonth || 0) / 1000)}k`,
                  })),
              ];

              const activeCenter = isValidCoordPair(mapRegion?.latitude, mapRegion?.longitude)
                ? { latitude: mapRegion.latitude, longitude: mapRegion.longitude }
                : CUI_COORDS;

              return (
                <NestCUMap
                  ref={mapRef}
                  center={activeCenter}
                  zoom={14}
                  height="100%"
                  style={StyleSheet.absoluteFillObject}
                  markers={hostelMarkers}
                  userLocation={hasLocationPermission ? userLocation : null}
                  onMarkerPress={(markerId) => {
                    const matched = hostels.find((h) => h._id === markerId);
                    if (matched) handlePinPress(matched);
                  }}
                  onRegionChangeComplete={(r) => {
                    if (isValidCoordPair(r?.latitude, r?.longitude)) {
                      setMapRegion((prev) => ({
                        ...prev,
                        latitude: r.latitude,
                        longitude: r.longitude,
                      }));
                    }
                  }}
                />
              );
            })()}
          </MapErrorBoundary>

          {/* Map Legend */}
          <GlassCard style={[styles.mapLegendCard, { backgroundColor: activeColors.card }]}>
            <View style={styles.legendRow}>
              <View style={[styles.legendDot, { backgroundColor: '#3B82F6' }]} />
              <Text style={[styles.legendText, { color: activeColors.text }]}>Male</Text>
              <View style={[styles.legendDot, { backgroundColor: '#EC4899', marginLeft: 8 }]} />
              <Text style={[styles.legendText, { color: activeColors.text }]}>Female</Text>
              <View style={[styles.legendDot, { backgroundColor: '#8B5CF6', marginLeft: 8 }]} />
              <Text style={[styles.legendText, { color: activeColors.text }]}>Mixed</Text>
            </View>
          </GlassCard>

          {/* Floating Selected Hostel Preview GlassCard */}
          {selectedHostelPin && (
            <Animated.View entering={FadeInUp.springify()} exiting={FadeOutDown} style={styles.pinPreviewContainer}>
              <GlassCard style={[styles.pinPreviewCard, { backgroundColor: activeColors.card }]}>
                <TouchableOpacity 
                  style={{ flex: 1, flexDirection: 'row', gap: spacing.md }}
                  activeOpacity={0.9}
                  onPress={() => navigation.navigate('HostelDetail', { id: selectedHostelPin._id })}
                >
                  <View style={[styles.pinPreviewImage, { backgroundColor: activeColors.surfaceAlt }]}>
                    {selectedHostelPin.photos && selectedHostelPin.photos.length > 0 ? (
                      <Image source={{ uri: selectedHostelPin.photos[0] }} style={styles.previewImgFull} />
                    ) : (
                      <Feather name="home" size={28} color={activeColors.textTertiary} />
                    )}
                    {selectedHostelPin.isCameraUploaded && (
                      <View style={styles.cameraBadgeMini}>
                        <Feather name="camera" size={9} color="#FFFFFF" />
                      </View>
                    )}
                  </View>

                  <View style={{ flex: 1, justifyContent: 'center' }}>
                    <View style={styles.previewTitleRow}>
                      <Text style={[styles.previewTitle, { color: activeColors.text }]} numberOfLines={1}>{selectedHostelPin.name}</Text>
                      <View style={[styles.genderBadgeMini, { backgroundColor: getGenderColor(selectedHostelPin.genderPolicy) + '20' }]}>
                        <Text style={[styles.genderBadgeMiniText, { color: getGenderColor(selectedHostelPin.genderPolicy) }]}>
                          {selectedHostelPin.genderPolicy?.toUpperCase()}
                        </Text>
                      </View>
                    </View>

                    <Text style={[styles.previewDistance, { color: activeColors.textSecondary }]} numberOfLines={1}>
                      📍 {selectedHostelPin.distanceFromCUI} km from CUI Campus
                    </Text>

                    <View style={styles.previewPriceRow}>
                      <Text style={[styles.previewRent, { color: activeColors.primary }]}>PKR {selectedHostelPin.pricePerMonth?.toLocaleString()}<Text style={[styles.rentSub, { color: activeColors.textSecondary }]}>/mo</Text></Text>
                      <View style={styles.viewBtnPill}>
                        <Text style={[styles.viewBtnPillText, { color: activeColors.primary }]}>View Details →</Text>
                      </View>
                    </View>
                  </View>
                </TouchableOpacity>
              </GlassCard>
            </Animated.View>
          )}
        </View>
      ) : (
        /* List View */
        loading ? (
          <View style={styles.skeletonList}>
            <SkeletonShimmer height={140} style={styles.skeletonCard} />
            <SkeletonShimmer height={140} style={styles.skeletonCard} />
            <SkeletonShimmer height={140} style={styles.skeletonCard} />
          </View>
        ) : displayedHostels.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Feather name="home" size={56} color={activeColors.textTertiary} />
            <Text style={[styles.emptyTitle, { color: activeColors.text }]}>
              {hasActiveFilters ? 'No matching hostels found' : 'No approved hostels yet'}
            </Text>
            <Text style={[styles.emptyText, { color: activeColors.textSecondary }]}>
              {hasActiveFilters 
                ? 'Try clearing or relaxing your gender or amenities filter.' 
                : 'Be the first to list a verified student hostel in Wah/CUI!'}
            </Text>
            {hasActiveFilters ? (
              <AnimatedButton title="Reset Filters" variant="outline" onPress={clearFilters} style={{ marginTop: spacing.md }} />
            ) : (
              <AnimatedButton title="Offer / List Hostel" variant="primary" onPress={() => navigation.navigate('AddHostel')} style={{ marginTop: spacing.md }} />
            )}
          </View>
        ) : (
          <FlatList
            data={displayedHostels}
            keyExtractor={(item) => item._id}
            contentContainerStyle={styles.listContent}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={activeColors.primary} />}
            renderItem={({ item, index }) => {
              const genderCol = getGenderColor(item.genderPolicy);

              return (
                <Animated.View entering={FadeInRight.delay(index * 50).springify()}>
                  <TouchableOpacity 
                    activeOpacity={0.9} 
                    onPress={() => navigation.navigate('HostelDetail', { id: item._id })}
                  >
                    <GlassCard style={[styles.hostelCard, { backgroundColor: activeColors.card, borderColor: activeColors.border }]}>
                      <View style={[styles.cardImageContainer, { backgroundColor: activeColors.surfaceAlt }]}>
                        {item.photos && item.photos.length > 0 ? (
                          <Image source={{ uri: item.photos[0] }} style={styles.cardImg} />
                        ) : (
                          <View style={styles.placeholderImg}>
                            <Feather name="home" size={36} color={activeColors.textTertiary} />
                          </View>
                        )}
                        <View style={[styles.genderTag, { backgroundColor: genderCol }]}>
                          <Text style={styles.genderTagText}>{item.genderPolicy?.toUpperCase()}</Text>
                        </View>
                        {item.isCameraUploaded && (
                          <View style={styles.recentPhotosPill}>
                            <Feather name="camera" size={10} color="#FFFFFF" style={{ marginRight: 3 }} />
                            <Text style={styles.recentPhotosText}>Recent Photos</Text>
                          </View>
                        )}
                      </View>

                      <View style={styles.cardInfo}>
                        <View style={styles.nameRow}>
                          <Text style={[styles.hostelName, { color: activeColors.text }]} numberOfLines={1}>{item.name}</Text>
                          <Text style={[styles.priceText, { color: activeColors.primary }]}>
                            PKR {item.pricePerMonth?.toLocaleString()}
                            <Text style={[styles.priceSub, { color: activeColors.textSecondary }]}>/mo</Text>
                          </Text>
                        </View>

                        <Text style={[styles.addressText, { color: activeColors.textSecondary }]} numberOfLines={1}>
                          📍 {item.address} · <Text style={{ color: activeColors.primary, fontWeight: '600' }}>{item.distanceFromCUI} km</Text> to CUI
                        </Text>

                        {/* Amenities Chips */}
                        <View style={styles.amenitiesRow}>
                          {item.amenities?.slice(0, 3).map((a, i) => (
                            <View key={i} style={[styles.amenityBadge, isDark && { backgroundColor: 'rgba(99, 102, 241, 0.18)' }]}>
                              <Feather name="check" size={10} color={colors.accent} style={{ marginRight: 2 }} />
                              <Text style={[styles.amenityText, { color: activeColors.text }]}>{a}</Text>
                            </View>
                          ))}
                          {item.amenities?.length > 3 && (
                            <Text style={[styles.moreAmenitiesText, { color: activeColors.textSecondary }]}>+{item.amenities.length - 3} more</Text>
                          )}
                        </View>

                        {/* Owner & Interest metadata */}
                        <View style={[styles.cardFooter, { borderTopColor: activeColors.border }]}>
                          <Text style={[styles.ownerText, { color: activeColors.textSecondary }]}>By {item.owner?.name || 'Verified Owner'}</Text>
                          {item.visitRequestsCount > 0 && (
                            <Text style={styles.interestText}>🔥 {item.visitRequestsCount} visit requests</Text>
                          )}
                        </View>
                      </View>
                    </GlassCard>
                  </TouchableOpacity>
                </Animated.View>
              );
            }}
          />
        )
      )}

      {/* Filter Bottom Sheet */}
      <BottomSheet ref={filterSheetRef} title="Filter Hostels">
        <View style={styles.sheetContent}>
          <Text style={[styles.sheetSectionTitle, { color: activeColors.text }]}>Gender Policy</Text>
          <View style={styles.genderOptionsRow}>
            {['All', 'Male', 'Female', 'Mixed'].map((g) => (
              <TouchableOpacity
                key={g}
                style={[
                  styles.genderFilterBtn,
                  { backgroundColor: activeColors.surfaceAlt, borderColor: activeColors.border },
                  selectedGender.toLowerCase() === g.toLowerCase() && styles.genderFilterBtnActive,
                ]}
                onPress={() => setSelectedGender(g)}
              >
                <Text
                  style={[
                    styles.genderFilterText,
                    { color: activeColors.text },
                    selectedGender.toLowerCase() === g.toLowerCase() && styles.genderFilterTextActive,
                  ]}
                >
                  {g}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={[styles.sheetSectionTitle, { color: activeColors.text }]}>Max Budget (PKR / Month)</Text>
          <View style={styles.budgetChipsRow}>
            {['10000', '15000', '20000', '25000', '35000'].map((p) => (
              <TouchableOpacity
                key={p}
                style={[
                  styles.budgetChip,
                  { backgroundColor: activeColors.surfaceAlt, borderColor: activeColors.border },
                  priceMax === p && styles.budgetChipActive,
                ]}
                onPress={() => setPriceMax(priceMax === p ? '' : p)}
              >
                <Text style={[styles.budgetChipText, { color: activeColors.text }, priceMax === p && styles.budgetChipTextActive]}>
                  ≤ {parseInt(p, 10) / 1000}k
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={[styles.sheetSectionTitle, { color: activeColors.text }]}>Required Amenities</Text>
          <View style={styles.amenitiesSelectorGrid}>
            {amenitiesList.map((a) => {
              const isChecked = selectedAmenities.includes(a);
              return (
                <TouchableOpacity
                  key={a}
                  style={[
                    styles.amenityFilterChip,
                    { backgroundColor: activeColors.surfaceAlt, borderColor: activeColors.border },
                    isChecked && styles.amenityFilterChipActive,
                  ]}
                  onPress={() => toggleAmenity(a)}
                >
                  <Feather name={isChecked ? "check-square" : "square"} size={14} color={isChecked ? activeColors.primary : activeColors.textSecondary} />
                  <Text style={[styles.amenityFilterText, { color: activeColors.text }, isChecked && styles.amenityFilterTextActive]}>{a}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.sheetActions}>
            <AnimatedButton
              title="Apply Filters"
              variant="primary"
              onPress={() => filterSheetRef.current?.hide()}
              style={{ width: '100%' }}
            />
          </View>
        </View>
      </BottomSheet>

      <Toast ref={toastRef} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'space-between', 
    paddingHorizontal: spacing.base, 
    paddingVertical: spacing.sm, 
    backgroundColor: colors.surface, 
    borderBottomWidth: 1, 
    borderBottomColor: colors.border 
  },
  backBtn: { padding: spacing.xs },
  headerTitleCol: { flex: 1, marginLeft: spacing.sm },
  headerTitle: { ...typography.h3, color: colors.text, fontWeight: '700' },
  headerSub: { ...typography.caption, color: colors.textSecondary },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  headerActionBtn: { 
    width: 36, 
    height: 36, 
    borderRadius: radii.full, 
    backgroundColor: 'rgba(99, 102, 241, 0.1)', 
    alignItems: 'center', 
    justifyContent: 'center' 
  },
  addListingBtn: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: 4, 
    backgroundColor: colors.primary, 
    paddingHorizontal: spacing.md, 
    paddingVertical: 7, 
    borderRadius: radii.full 
  },
  addListingBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },

  searchBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.xs,
    backgroundColor: colors.surface,
    gap: spacing.sm,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.background,
    borderRadius: radii.full,
    paddingHorizontal: spacing.base,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  searchInputCustom: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    paddingVertical: 0,
    fontSize: 13,
  },
  viewModeSegment: {
    flexDirection: 'row',
    backgroundColor: colors.background,
    borderRadius: radii.full,
    padding: 3,
    borderWidth: 1,
    borderColor: colors.border,
  },
  segmentBtn: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radii.full,
  },
  segmentBtnActive: {
    backgroundColor: colors.primary,
  },

  filtersRow: { 
    backgroundColor: colors.surface, 
    paddingVertical: spacing.xs, 
    borderBottomWidth: 1, 
    borderBottomColor: colors.border 
  },
  filtersScroll: { paddingHorizontal: spacing.base, gap: spacing.xs, alignItems: 'center' },
  clearFiltersBtn: { 
    paddingHorizontal: spacing.sm, 
    paddingVertical: 6, 
    borderRadius: radii.full, 
    backgroundColor: 'rgba(239, 68, 68, 0.1)' 
  },
  clearFiltersBtnText: { ...typography.caption, color: colors.danger, fontWeight: '700' },

  mapContainer: { flex: 1, minHeight: Math.max(400, Math.round(SCREEN_HEIGHT * 0.62)), position: 'relative', borderRadius: 16, overflow: 'hidden', backgroundColor: '#E2E8F0' },
  map: { ...StyleSheet.absoluteFillObject },
  campusMarker: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#0F172A',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
  },
  hostelPin: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: radii.full,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    elevation: 4,
  },
  hostelPinSelected: {
    transform: [{ scale: 1.15 }],
    borderColor: '#FACC15',
    borderWidth: 2.5,
  },
  hostelPinPrice: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },

  mapLegendCard: {
    position: 'absolute',
    top: spacing.base,
    left: spacing.base,
    paddingVertical: 6,
    paddingHorizontal: spacing.base,
    borderRadius: radii.full,
  },
  legendRow: { flexDirection: 'row', alignItems: 'center' },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 10, fontWeight: '700', color: colors.text, marginLeft: 4 },

  pinPreviewContainer: {
    position: 'absolute',
    bottom: spacing.base,
    left: spacing.base,
    right: spacing.base,
  },
  pinPreviewCard: {
    borderRadius: radii.lg,
    padding: spacing.base,
  },
  pinPreviewImage: {
    width: 80,
    height: 74,
    borderRadius: radii.md,
    backgroundColor: colors.backgroundAlt,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  previewImgFull: { width: '100%', height: '100%' },
  cameraBadgeMini: {
    position: 'absolute',
    bottom: 2,
    left: 2,
    backgroundColor: 'rgba(0,0,0,0.7)',
    borderRadius: radii.xs,
    padding: 2,
  },
  previewTitleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  previewTitle: { ...typography.body, fontWeight: '700', color: colors.text, flex: 1 },
  genderBadgeMini: { paddingHorizontal: 5, paddingVertical: 2, borderRadius: radii.xs, marginLeft: 4 },
  genderBadgeMiniText: { fontSize: 9, fontWeight: '800' },
  previewDistance: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  previewPriceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  previewRent: { ...typography.body, fontWeight: '800', color: colors.primary },
  rentSub: { fontSize: 10, fontWeight: '400', color: colors.textSecondary },
  viewBtnPill: {
    backgroundColor: 'rgba(99, 102, 241, 0.15)',
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.full,
  },
  viewBtnPillText: { fontSize: 11, fontWeight: '700', color: colors.primary },

  skeletonList: { padding: spacing.base, gap: spacing.base },
  skeletonCard: { borderRadius: radii.lg },
  listContent: { padding: spacing.base, gap: spacing.base },
  hostelCard: {
    borderRadius: radii.lg,
    overflow: 'hidden',
    padding: 0,
    marginBottom: spacing.xs,
  },
  cardImageContainer: {
    height: 140,
    width: '100%',
    backgroundColor: colors.backgroundAlt,
    position: 'relative',
  },
  cardImg: { width: '100%', height: '100%' },
  placeholderImg: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  genderTag: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.full,
  },
  genderTagText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  recentPhotosPill: {
    position: 'absolute',
    bottom: spacing.sm,
    right: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radii.full,
  },
  recentPhotosText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },

  cardInfo: { padding: spacing.base },
  nameRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  hostelName: { ...typography.bodyLarge, fontWeight: '700', color: colors.text, flex: 1, marginRight: spacing.sm },
  priceText: { ...typography.bodyLarge, fontWeight: '800', color: colors.primary },
  priceSub: { fontSize: 11, fontWeight: '400', color: colors.textSecondary },
  addressText: { ...typography.bodySmall, color: colors.textSecondary, marginTop: 2 },
  amenitiesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: spacing.sm, alignItems: 'center' },
  amenityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(99, 102, 241, 0.08)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.xs,
  },
  amenityText: { fontSize: 10, color: colors.text, fontWeight: '600' },
  moreAmenitiesText: { fontSize: 10, color: colors.textSecondary, fontWeight: '600' },
  cardFooter: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center', 
    marginTop: spacing.sm, 
    paddingTop: spacing.xs, 
    borderTopWidth: 1, 
    borderTopColor: colors.border 
  },
  ownerText: { ...typography.caption, color: colors.textSecondary },
  interestText: { ...typography.caption, color: colors.warning, fontWeight: '700' },

  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xxxl },
  emptyTitle: { ...typography.h3, color: colors.text, fontWeight: '700', marginTop: spacing.base },
  emptyText: { ...typography.bodySmall, color: colors.textSecondary, textAlign: 'center', marginTop: 4 },

  sheetContent: { padding: spacing.base },
  sheetSectionTitle: { ...typography.body, fontWeight: '700', color: colors.text, marginTop: spacing.sm, marginBottom: spacing.xs },
  genderOptionsRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm },
  genderFilterBtn: {
    flex: 1,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    backgroundColor: colors.surface,
  },
  genderFilterBtnActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  genderFilterText: { ...typography.bodySmall, color: colors.text, fontWeight: '600' },
  genderFilterTextActive: { color: '#FFFFFF', fontWeight: '700' },

  budgetChipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.sm },
  budgetChip: {
    paddingVertical: 6,
    paddingHorizontal: spacing.md,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  budgetChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  budgetChipText: { ...typography.caption, color: colors.text, fontWeight: '700' },
  budgetChipTextActive: { color: '#FFFFFF' },

  amenitiesSelectorGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.base },
  amenityFilterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  amenityFilterChipActive: { borderColor: colors.primary, backgroundColor: 'rgba(99, 102, 241, 0.1)' },
  amenityFilterText: { ...typography.caption, color: colors.text },
  amenityFilterTextActive: { color: colors.primary, fontWeight: '700' },
  sheetActions: { marginTop: spacing.md },
});
