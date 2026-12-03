import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  ScrollView,
  Dimensions
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import Animated, { FadeInRight, FadeInDown } from 'react-native-reanimated';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather } from '@expo/vector-icons';
import { colors, typography, spacing, radii, shadows } from '../../theme';
import api from '../../utils/api';
import { fetchWithCache } from '../../utils/queryCache';
import { useAuthStore } from '../../store/authStore';
import FilterChip from '../../components/animated/FilterChip';
import SkeletonShimmer from '../../components/animated/SkeletonShimmer';
import AnimatedButton from '../../components/animated/AnimatedButton';
import Toast from '../../components/animated/Toast';
import NestCUMap from '../../components/common/NestCUMap';
import * as Location from 'expo-location';
import MapErrorBoundary from '../../components/maps/MapErrorBoundary';
import {
  CAMPUS_DEFAULT_COORDS,
  CAMPUS_DEFAULT_REGION,
  getSafeCurrentPosition,
  isValidCoordPair,
} from '../../utils/locationHelper';
import GlassCard from '../../components/glass/GlassCard';
import LocationPicker from '../../components/maps/LocationPicker';
import SeatSegmentedIndicator from '../../components/rides/SeatSegmentedIndicator';
import RoutePreviewBadge from '../../components/rides/RoutePreviewBadge';

const FREQUENT_ROUTES_STORAGE_KEY = 'nestcu_frequent_routes';
const DEFAULT_FREQUENT_ROUTES = [
  { from: 'Hostel City, Attock', to: 'COMSATS Attock Main Gate', label: 'Hostel City ➔ CUI' },
  { from: 'COMSATS Attock Main Gate', to: 'Attock City Center / Kacheri', label: 'CUI ➔ City Center' },
  { from: 'Kamra Cantt', to: 'COMSATS Attock Main Gate', label: 'Kamra ➔ CUI' }
];

export default function RidesHomeScreen({ navigation }) {
  const toastRef = useRef(null);
  const mapRef = useRef(null);
  const { user } = useAuthStore();
  
  const [activeTab, setActiveTab] = useState('Find'); // 'Find' | 'Offer'
  const [viewMode, setViewMode] = useState('list'); // 'list' | 'map'
  const [rides, setRides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedRidePreview, setSelectedRidePreview] = useState(null);
  const [frequentRoutes, setFrequentRoutes] = useState(DEFAULT_FREQUENT_ROUTES);
  const [hasLocationPermission, setHasLocationPermission] = useState(false);
  const [userLocation, setUserLocation] = useState(null);
  const [mapRegion, setMapRegion] = useState(CAMPUS_DEFAULT_REGION);

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await getSafeCurrentPosition({
        accuracy: Location.Accuracy.Balanced,
        onLastKnownPosition: (lastCoords) => {
          if (!active) return;
          setHasLocationPermission(true);
          setUserLocation({ latitude: lastCoords.latitude, longitude: lastCoords.longitude });
          const fastReg = {
            latitude: lastCoords.latitude,
            longitude: lastCoords.longitude,
            latitudeDelta: 0.02,
            longitudeDelta: 0.02,
          };
          setMapRegion(fastReg);
          mapRef.current?.animateToRegion?.(fastReg, 400);
        },
      });
      if (!active) return;
      setHasLocationPermission(Boolean(res.granted));
      if (!res.isFallback && isValidCoordPair(res.coords?.latitude, res.coords?.longitude)) {
        setUserLocation({ latitude: res.coords.latitude, longitude: res.coords.longitude });
        const gpsReg = {
          latitude: res.coords.latitude,
          longitude: res.coords.longitude,
          latitudeDelta: 0.02,
          longitudeDelta: 0.02,
        };
        setMapRegion(gpsReg);
        mapRef.current?.animateToRegion?.(gpsReg, 500);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Filter states & LocationPickers
  const [selectedFrom, setSelectedFrom] = useState(null);
  const [selectedTo, setSelectedTo] = useState(null);
  const [showFromPicker, setShowFromPicker] = useState(false);
  const [showToPicker, setShowToPicker] = useState(false);
  const [minSeats, setMinSeats] = useState(1);
  const [sameGenderFilter, setSameGenderFilter] = useState(false);

  // Button loading states per ride card to prevent duplicate taps
  const [requestingRideId, setRequestingRideId] = useState(null);

  const fromQuery = typeof selectedFrom === 'object' ? selectedFrom?.address : (selectedFrom || '');
  const toQuery = typeof selectedTo === 'object' ? selectedTo?.address : (selectedTo || '');

  // Load frequent routes from AsyncStorage
  useEffect(() => {
    (async () => {
      try {
        const stored = await AsyncStorage.getItem(FREQUENT_ROUTES_STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setFrequentRoutes(parsed);
          }
        }
      } catch (e) {
        // Fallback to defaults
      }
    })();
  }, []);

  const saveFrequentRoute = async (fromVal, toVal) => {
    try {
      if (!fromVal || !toVal) return;
      const newEntry = {
        from: typeof fromVal === 'object' ? fromVal.address : fromVal,
        to: typeof toVal === 'object' ? toVal.address : toVal,
        label: `${(typeof fromVal === 'object' ? fromVal.address : fromVal).slice(0, 12)} ➔ ${(typeof toVal === 'object' ? toVal.address : toVal).slice(0, 12)}`
      };
      const filtered = frequentRoutes.filter(r => r.from !== newEntry.from || r.to !== newEntry.to);
      const updated = [newEntry, ...filtered].slice(0, 3);
      setFrequentRoutes(updated);
      await AsyncStorage.setItem(FREQUENT_ROUTES_STORAGE_KEY, JSON.stringify(updated));
    } catch (e) {
      // Ignore storage error
    }
  };

  const fetchRides = useCallback(async () => {
    const params = [];
    if (fromQuery) params.push(`from=${encodeURIComponent(fromQuery)}`);
    if (toQuery) params.push(`to=${encodeURIComponent(toQuery)}`);
    if (minSeats > 1) params.push(`minSeats=${minSeats}`);
    if (sameGenderFilter) params.push('sameGenderOnly=true');
    const url = params.length > 0 ? `/rides?${params.join('&')}` : '/rides';
    const cacheKey = `rides:${url}`;

    let hadCache = false;
    try {
      await fetchWithCache(
        cacheKey,
        async () => {
          const response = await api.get(url);
          const data = response.data;
          return Array.isArray(data) ? data : (Array.isArray(data?.rides) ? data.rides : []);
        },
        {
          onData: (list, { fromCache }) => {
            if (fromCache) hadCache = true;
            setRides(Array.isArray(list) ? list : []);
            setLoading(false);
          },
        }
      );
    } catch (e) {
      console.error(e);
      if (!hadCache) {
        toastRef.current?.show('Failed to fetch rides', 'error');
      }
    } finally {
      setLoading(false);
    }
  }, [fromQuery, toQuery, minSeats, sameGenderFilter]);

  useFocusEffect(
    useCallback(() => {
      fetchRides();
    }, [fetchRides])
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchRides();
    setRefreshing(false);
  };

  // Helper to format relative-aware date
  const formatRelativeRideDate = (dateStr, timeStr) => {
    if (!dateStr) return timeStr || '';
    const rideDate = new Date(dateStr);
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const rideDay = new Date(rideDate);
    rideDay.setHours(0, 0, 0, 0);

    if (rideDay.getTime() === today.getTime()) {
      return `Today, ${timeStr}`;
    }
    if (rideDay.getTime() === tomorrow.getTime()) {
      return `Tomorrow, ${timeStr}`;
    }
    const dayName = rideDate.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
    return `${dayName} · ${timeStr}`;
  };

  // 5-State Request Button Logic:
  // 1: Default ('Request Ride')
  // 2: Requested-pending ('Requested ⏳')
  // 3: Confirmed ('Confirmed ✓')
  // 4: Full-waitlistable ('Join Waitlist')
  // 5: Waitlisted ('Waitlisted 📋')
  const getRideUserState = (ride) => {
    const currentUserId = user?._id?.toString() || user?.id?.toString();
    if (!currentUserId) return { type: 'default', label: 'Request Ride', disabled: false, variant: 'primary' };

    const driverId = (ride.driver?._id || ride.driver)?.toString();
    if (driverId && driverId === currentUserId) {
      return { type: 'own', label: 'Your Ride · Manage', disabled: false, variant: 'outline' };
    }

    const passengerEntry = ride.passengers?.find(p => {
      const pId = (p.user?._id || p.user)?.toString();
      return pId === currentUserId;
    });

    if (passengerEntry) {
      if (passengerEntry.status === 'confirmed') {
        return { type: 'confirmed', label: 'Confirmed ✓', disabled: true, variant: 'success' };
      }
      if (passengerEntry.status === 'pending') {
        return { type: 'pending', label: 'Requested ⏳', disabled: true, variant: 'neutral' };
      }
    }

    const waitlistEntry = ride.waitlist?.find(w => {
      const wId = (w.user?._id || w.user)?.toString();
      return wId === currentUserId;
    });

    if (waitlistEntry) {
      return { type: 'waitlisted', label: 'Waitlisted 📋', disabled: true, variant: 'purple' };
    }

    if (ride.seatsAvailable === 0) {
      return { type: 'waitlistable', label: 'Join Waitlist', disabled: false, variant: 'cyan' };
    }

    return { type: 'default', label: 'Request Ride', disabled: false, variant: 'primary' };
  };

  const handleRequestOrWaitlist = async (ride) => {
    const userState = getRideUserState(ride);
    if (userState.type === 'own') {
      navigation.navigate('RideDetail', { id: ride._id });
      return;
    }
    if (requestingRideId) return; // Prevent duplicate rapid taps
    setRequestingRideId(ride._id);

    try {
      if (userState.type === 'waitlistable') {
        await api.post(`/rides/${ride._id}/waitlist`);
        toastRef.current?.show('Joined waitlist! You will be notified if a seat opens.', 'success');
      } else {
        await api.post(`/rides/${ride._id}/request`);
        toastRef.current?.show('Ride request submitted to driver!', 'success');
      }
      await fetchRides();
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to submit request';
      toastRef.current?.show(msg, 'error');
    } finally {
      setRequestingRideId(null);
    }
  };

  const clearFilters = () => {
    setSelectedFrom(null);
    setSelectedTo(null);
    setMinSeats(1);
  };

  const applyFrequentRoute = (route) => {
    setSelectedFrom({ address: route.from, lat: 33.7660, lng: 72.3600 });
    setSelectedTo({ address: route.to, lat: 33.7680, lng: 72.3650 });
    saveFrequentRoute(route.from, route.to);
  };

  const hasActiveFilters = fromQuery || toQuery || minSeats > 1;

  const getLocationAddress = (loc) => {
    if (!loc) return 'Attock';
    if (typeof loc === 'object') return loc.address || 'Attock';
    return String(loc);
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity 
          onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTab')} 
          style={styles.backBtn}
          hitSlop={10}
        >
          <Feather name="arrow-left" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Ride Sharing</Text>
        <TouchableOpacity onPress={() => navigation.navigate('MyRides')} style={styles.myRidesBtn}>
          <Feather name="calendar" size={18} color={colors.primary} />
          <Text style={styles.myRidesBtnText}>My Rides</Text>
        </TouchableOpacity>
      </View>

      {/* Tabs & View Mode Toggle */}
      <View style={styles.topControlRow}>
        <View style={styles.tabContainer}>
          <TouchableOpacity 
            style={[styles.tab, activeTab === 'Find' && styles.tabActive]}
            onPress={() => setActiveTab('Find')}
          >
            <Text style={[styles.tabText, activeTab === 'Find' && styles.tabTextActive]}>Find a Ride</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.tab, activeTab === 'Offer' && styles.tabActive]}
            onPress={() => setActiveTab('Offer')}
          >
            <Text style={[styles.tabText, activeTab === 'Offer' && styles.tabTextActive]}>Offer a Ride</Text>
          </TouchableOpacity>
        </View>

        {activeTab === 'Find' ? (
          <TouchableOpacity 
            style={styles.viewToggleBtn}
            onPress={() => setViewMode(viewMode === 'list' ? 'map' : 'list')}
          >
            <Feather name={viewMode === 'list' ? 'map' : 'list'} size={18} color={colors.primary} />
          </TouchableOpacity>
        ) : null}
      </View>

      {activeTab === 'Find' ? (
        <View style={{ flex: 1 }}>
          {/* Frequent Routes Quick Chips */}
          {frequentRoutes.length > 0 && (
            <View style={styles.frequentRoutesBar}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.frequentScroll}>
                <Text style={styles.frequentLabel}>Frequent:</Text>
                {frequentRoutes.map((fr, idx) => (
                  <TouchableOpacity
                    key={idx}
                    style={styles.frequentChip}
                    onPress={() => applyFrequentRoute(fr)}
                    activeOpacity={0.8}
                  >
                    <Feather name="repeat" size={11} color={colors.primary} style={{ marginRight: 4 }} />
                    <Text style={styles.frequentChipText} numberOfLines={1}>{fr.label}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {/* Filters Row */}
          <View style={styles.filtersRow}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filtersScroll}>
              <FilterChip 
                label={fromQuery ? `From: ${fromQuery.slice(0, 15)}...` : "Departure Point"} 
                selected={!!fromQuery} 
                onPress={() => setShowFromPicker(true)} 
              />
              <FilterChip 
                label={toQuery ? `To: ${toQuery.slice(0, 15)}...` : "Destination Point"} 
                selected={!!toQuery} 
                onPress={() => setShowToPicker(true)} 
              />
              <FilterChip 
                label="Same Gender Only" 
                selected={sameGenderFilter} 
                onPress={() => setSameGenderFilter(!sameGenderFilter)} 
              />
              {(hasActiveFilters || sameGenderFilter) && (
                <TouchableOpacity onPress={() => { clearFilters(); setSameGenderFilter(false); }} style={styles.clearFiltersBtn}>
                  <Text style={styles.clearFiltersBtnText}>Clear Filters</Text>
                </TouchableOpacity>
              )}
            </ScrollView>
          </View>

          {/* Ride List OR Map View */}
          {loading ? (
            <View style={styles.skeletonList}>
              <SkeletonShimmer height={140} style={styles.skeletonCard} />
              <SkeletonShimmer height={140} style={styles.skeletonCard} />
              <SkeletonShimmer height={140} style={styles.skeletonCard} />
            </View>
          ) : viewMode === 'map' ? (
            <View style={styles.mapContainer}>
              <MapErrorBoundary fallbackTitle="Rides Map Unavailable" fallbackCoords={CAMPUS_DEFAULT_COORDS}>
                {(() => {
                  const activeCenter = isValidCoordPair(mapRegion?.latitude, mapRegion?.longitude)
                    ? { latitude: mapRegion.latitude, longitude: mapRegion.longitude }
                    : CAMPUS_DEFAULT_COORDS;

                  const rideMarkers = rides.map((item, idx) => {
                    const lat = (typeof item.from === 'object' && item.from?.lat)
                      ? item.from.lat
                      : CAMPUS_DEFAULT_COORDS.latitude + idx * 0.003;
                    const lng = (typeof item.from === 'object' && item.from?.lng)
                      ? item.from.lng
                      : CAMPUS_DEFAULT_COORDS.longitude + idx * 0.003;
                    const isSel = selectedRidePreview?._id === item._id;
                    return {
                      id: item._id || `ride-${idx}`,
                      latitude: lat,
                      longitude: lng,
                      title: item.driver?.name || 'Ride',
                      description: typeof item.to === 'object' ? item.to?.address : String(item.to || ''),
                      color: isSel ? '#10B981' : colors.primary,
                      label: item.farePerSeat ? `PKR ${item.farePerSeat}` : 'Ride',
                    };
                  });

                  let routeCoords = [];
                  if (selectedRidePreview) {
                    const fLat = (typeof selectedRidePreview.from === 'object' && selectedRidePreview.from?.lat)
                      ? selectedRidePreview.from.lat
                      : CAMPUS_DEFAULT_COORDS.latitude;
                    const fLng = (typeof selectedRidePreview.from === 'object' && selectedRidePreview.from?.lng)
                      ? selectedRidePreview.from.lng
                      : CAMPUS_DEFAULT_COORDS.longitude;
                    const tLat = (typeof selectedRidePreview.to === 'object' && selectedRidePreview.to?.lat)
                      ? selectedRidePreview.to.lat
                      : 33.7680;
                    const tLng = (typeof selectedRidePreview.to === 'object' && selectedRidePreview.to?.lng)
                      ? selectedRidePreview.to.lng
                      : 72.3650;
                    routeCoords = [
                      { latitude: fLat, longitude: fLng },
                      { latitude: tLat, longitude: tLng },
                    ];
                    rideMarkers.push({
                      id: 'selected-dest',
                      latitude: tLat,
                      longitude: tLng,
                      title: 'Destination',
                      color: '#EF4444',
                      label: 'Drop-off',
                    });
                  }

                  return (
                    <NestCUMap
                      ref={mapRef}
                      center={activeCenter}
                      zoom={14}
                      height="100%"
                      style={StyleSheet.absoluteFillObject}
                      markers={rideMarkers}
                      userLocation={hasLocationPermission ? userLocation : null}
                      routeCoordinates={routeCoords}
                      routeColor={colors.primary}
                      onMarkerPress={(markerId) => {
                        const matched = rides.find((r, idx) => (r._id || `ride-${idx}`) === markerId);
                        if (matched) setSelectedRidePreview(matched);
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

              {/* Map Status Badge */}
              <View style={styles.mapStatusBadge} pointerEvents="none">
                <Feather name="map-pin" size={13} color={colors.primary} />
                <Text style={styles.mapStatusText}>
                  {rides.length === 0 ? 'No active rides on map' : `${rides.length} active ${rides.length === 1 ? 'ride' : 'rides'} · Tap a pin`}
                </Text>
              </View>

              {/* Floating Ride Preview Card when marker tapped */}
              {selectedRidePreview && (
                <GlassCard style={styles.previewCard}>
                  <View style={styles.previewDriverRow}>
                    <View style={styles.avatarPlaceholder}>
                      <Text style={styles.avatarLetter}>{selectedRidePreview.driver?.name?.charAt(0)}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.driverName}>{selectedRidePreview.driver?.name}</Text>
                      <Text style={styles.driverDept}>{selectedRidePreview.driver?.department || 'Student'}</Text>
                    </View>
                    <TouchableOpacity onPress={() => setSelectedRidePreview(null)}>
                      <Feather name="x" size={20} color={colors.textSecondary} />
                    </TouchableOpacity>
                  </View>

                  <RoutePreviewBadge from={selectedRidePreview.from} to={selectedRidePreview.to} />

                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }}>
                    <SeatSegmentedIndicator 
                      total={selectedRidePreview.seats} 
                      available={selectedRidePreview.seatsAvailable} 
                      size="small" 
                    />
                    <AnimatedButton
                      title="View Details"
                      onPress={() => navigation.navigate('RideDetail', { id: selectedRidePreview._id })}
                      style={{ paddingHorizontal: spacing.base, paddingVertical: spacing.xs }}
                    />
                  </View>
                </GlassCard>
              )}
            </View>
          ) : (
            <FlatList
              data={rides}
              keyExtractor={(item) => item._id}
              contentContainerStyle={[styles.listContent, rides.length === 0 && { flex: 1, justifyContent: 'center' }]}
              refreshControl={
                <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.primary} />
              }
              ListEmptyComponent={
                <View style={styles.emptyContainer}>
                  <Feather name={hasActiveFilters || sameGenderFilter ? "filter" : "navigation"} size={48} color={colors.textTertiary} />
                  <Text style={styles.emptyTitle}>
                    {hasActiveFilters || sameGenderFilter ? "No Matching Rides Found" : "No Rides Available Yet"}
                  </Text>
                  <Text style={styles.emptySubtitle}>
                    {hasActiveFilters || sameGenderFilter
                      ? "No active rides match your current filters. Try changing or clearing filters."
                      : "No campus rides currently posted for this schedule. Be the first to offer a ride!"}
                  </Text>
                  {hasActiveFilters || sameGenderFilter ? (
                    <AnimatedButton 
                      title="Clear Filters" 
                      variant="outline" 
                      onPress={() => { clearFilters(); setSameGenderFilter(false); }} 
                      style={styles.emptyBtn} 
                    />
                  ) : (
                    <AnimatedButton 
                      title="Offer a Ride" 
                      onPress={() => navigation.navigate('PostRide')} 
                      style={styles.emptyBtn} 
                    />
                  )}
                </View>
              }
              renderItem={({ item, index }) => {
                const userState = getRideUserState(item);
                const isRequestingThis = requestingRideId === item._id;
                const confirmedCount = (item.passengers?.filter(p => p.status === 'confirmed') || []).length;
                const dynamicSplitFare = item.splitFare && item.fare
                  ? Math.round(item.fare / Math.max(1, confirmedCount + 1))
                  : null;

                return (
                  <Animated.View entering={FadeInRight.delay(index * 50).springify()}>
                    <TouchableOpacity 
                      activeOpacity={0.9} 
                      onPress={() => navigation.navigate('RideDetail', { id: item._id })}
                    >
                      <GlassCard style={styles.rideCard}>
                        {/* Driver & Tags Header */}
                        <View style={styles.driverInfo}>
                          <View style={styles.avatarPlaceholder}>
                            <Text style={styles.avatarLetter}>{item.driver?.name?.charAt(0)}</Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <Text style={styles.driverName}>{item.driver?.name}</Text>
                              {item.recurringType && item.recurringType !== 'none' && (
                                <View style={styles.recurringBadge}>
                                  <Text style={styles.recurringBadgeText}>🔁 Recurring</Text>
                                </View>
                              )}
                              {item.genderPreference === 'same_gender_only' && (
                                <View style={styles.genderBadgeCompact}>
                                  <Text style={styles.genderBadgeCompactText}>🛡️ Same Gender</Text>
                                </View>
                              )}
                            </View>
                            <Text style={styles.driverDept}>
                              {item.driver?.department || 'Student'} • ⭐ {item.driver?.communityRating || '5.0'}
                              {item.vehicleModel ? ` • 🚗 ${item.vehicleModel}` : ''}
                            </Text>
                          </View>
                          <View style={styles.fareChip}>
                            <Text style={styles.fareText}>
                              {item.fare ? `PKR ${item.fare}` : 'Free'}
                            </Text>
                            {dynamicSplitFare && (
                              <Text style={styles.splitSubtext}>~PKR {dynamicSplitFare}/seat</Text>
                            )}
                          </View>
                        </View>

                        {/* Lightweight Route Preview Badge */}
                        <RoutePreviewBadge from={item.from} to={item.to} />

                        {/* Date & Segmented Seat Indicator Footer */}
                        <View style={styles.cardFooter}>
                          <View style={styles.footerInfoItem}>
                            <Feather name="clock" size={13} color={colors.textSecondary} />
                            <Text style={styles.footerInfoText}>
                              {formatRelativeRideDate(item.date, item.time)}
                            </Text>
                          </View>
                          <SeatSegmentedIndicator 
                            total={item.seats} 
                            available={item.seatsAvailable} 
                            size="small" 
                          />
                        </View>

                        {/* 5-State Action Button */}
                        <AnimatedButton
                          title={userState.label}
                          loading={isRequestingThis}
                          disabled={userState.disabled || isRequestingThis}
                          variant={userState.variant}
                          onPress={() => handleRequestOrWaitlist(item)}
                          style={styles.cardBtn}
                        />
                      </GlassCard>
                    </TouchableOpacity>
                  </Animated.View>
                );
              }}
            />
          )}
        </View>
      ) : (
        <View style={styles.offerContainer}>
          <Feather name="plus-circle" size={64} color={colors.primary} style={{ marginBottom: spacing.base }} />
          <Text style={styles.offerTitle}>Offer a Ride</Text>
          <Text style={styles.offerText}>Help your fellow CUI students travel safely and share vehicle petrol costs!</Text>
          <AnimatedButton 
            title="Create Ride Offer" 
            onPress={() => navigation.navigate('PostRide')}
            style={styles.offerBtn}
          />
        </View>
      )}

      {/* FAB */}
      {activeTab === 'Find' && !(viewMode === 'map' && selectedRidePreview) && (
        <TouchableOpacity 
          style={styles.fab} 
          onPress={() => navigation.navigate('PostRide')}
          activeOpacity={0.8}
        >
          <Feather name="plus" size={28} color="#FFFFFF" />
        </TouchableOpacity>
      )}

      {/* Location Pickers */}
      <LocationPicker
        visible={showFromPicker}
        onClose={() => setShowFromPicker(false)}
        title="Select Departure Filter"
        initialLocation={selectedFrom}
        onSelectLocation={(loc) => {
          setSelectedFrom(loc);
          saveFrequentRoute(loc, selectedTo);
        }}
      />

      <LocationPicker
        visible={showToPicker}
        onClose={() => setShowToPicker(false)}
        title="Select Destination Filter"
        initialLocation={selectedTo}
        onSelectLocation={(loc) => {
          setSelectedTo(loc);
          saveFrequentRoute(selectedFrom, loc);
        }}
      />

      <Toast ref={toastRef} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', padding: spacing.base, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  backBtn: { padding: spacing.xs },
  headerTitle: { flex: 1, ...typography.h3, color: colors.text, fontWeight: '700', marginLeft: spacing.sm },
  myRidesBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: spacing.xs, paddingHorizontal: spacing.sm, borderRadius: radii.sm, borderWidth: 1, borderColor: colors.primary },
  myRidesBtnText: { ...typography.bodySmall, color: colors.primary, fontWeight: '700' },
  topControlRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  tabContainer: { flex: 1, flexDirection: 'row' },
  viewToggleBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 1, borderLeftColor: colors.border },
  tab: { flex: 1, alignItems: 'center', paddingVertical: spacing.md, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: colors.primary },
  tabText: { ...typography.body, color: colors.textSecondary, fontWeight: '600' },
  tabTextActive: { color: colors.primary, fontWeight: '700' },
  frequentRoutesBar: { paddingVertical: spacing.xs, backgroundColor: '#F1F5F9', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  frequentScroll: { paddingHorizontal: spacing.base, alignItems: 'center', gap: spacing.xs },
  frequentLabel: { ...typography.caption, lineHeight: 16, includeFontPadding: false, color: colors.textSecondary, fontWeight: '700', marginRight: 4 },
  frequentChip: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5, paddingHorizontal: 10, borderRadius: radii.full, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1' },
  frequentChipText: { ...typography.caption, lineHeight: 16, paddingVertical: 1, includeFontPadding: false, color: colors.primary, fontWeight: '600', maxWidth: 140 },
  filtersRow: { paddingVertical: spacing.sm, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  filtersScroll: { paddingHorizontal: spacing.xl, gap: spacing.sm },
  clearFiltersBtn: { paddingVertical: spacing.xs, paddingHorizontal: spacing.sm, justifyContent: 'center' },
  clearFiltersBtnText: { ...typography.bodySmall, lineHeight: 18, includeFontPadding: false, color: colors.danger, fontWeight: '700' },
  listContent: { padding: spacing.xl, gap: spacing.base },
  skeletonList: { padding: spacing.xl, gap: spacing.base },
  skeletonCard: { borderRadius: radii.md },
  rideCard: { borderRadius: 16, padding: spacing.base, marginVertical: 2, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  driverInfo: { flexDirection: 'row', alignItems: 'center', gap: spacing.base, marginBottom: spacing.xs },
  avatarPlaceholder: { width: 38, height: 38, borderRadius: radii.full, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { ...typography.h3, lineHeight: 24, includeFontPadding: false, color: colors.primary, fontWeight: '700' },
  driverName: { ...typography.bodyLarge, lineHeight: 22, paddingVertical: 1, includeFontPadding: false, fontWeight: '700', color: colors.text },
  driverDept: { ...typography.caption, lineHeight: 16, paddingVertical: 1, includeFontPadding: false, color: colors.textSecondary },
  recurringBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: radii.full, backgroundColor: 'rgba(168, 85, 247, 0.2)', borderWidth: 1, borderColor: '#A855F7' },
  recurringBadgeText: { fontSize: 10, color: '#C084FC', fontWeight: '700' },
  genderBadgeCompact: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: radii.full, backgroundColor: 'rgba(192, 132, 252, 0.15)', borderWidth: 1, borderColor: '#C084FC' },
  genderBadgeCompactText: { fontSize: 10, color: '#C084FC', fontWeight: '700' },
  fareChip: { alignItems: 'flex-end', paddingVertical: 4, paddingHorizontal: spacing.sm, borderRadius: radii.sm, backgroundColor: 'rgba(99, 102, 241, 0.12)' },
  fareText: { ...typography.bodySmall, lineHeight: 18, paddingVertical: 1, includeFontPadding: false, color: colors.primary, fontWeight: '700' },
  splitSubtext: { fontSize: 10, lineHeight: 14, includeFontPadding: false, color: colors.accent, fontWeight: '600' },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: spacing.sm },
  footerInfoItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  footerInfoText: { ...typography.caption, lineHeight: 16, includeFontPadding: false, color: colors.textSecondary, fontWeight: '500' },
  cardBtn: { minHeight: 40, paddingVertical: spacing.xs },
  mapContainer: { flex: 1, position: 'relative', minHeight: Math.max(400, Math.round(Dimensions.get('window').height * 0.62)), borderRadius: 16, overflow: 'hidden', backgroundColor: '#E2E8F0' },
  mapStatusBadge: { position: 'absolute', top: 12, left: 12, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255,255,255,0.92)', paddingHorizontal: 12, paddingVertical: 6, borderRadius: radii.full, borderWidth: 1, borderColor: '#E2E8F0', zIndex: 25 },
  mapStatusText: { fontSize: 12, fontWeight: '700', color: '#0F172A' },
  markerBubble: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF', elevation: 4 },
  previewCard: { position: 'absolute', bottom: spacing.base, left: spacing.base, right: spacing.base, padding: spacing.base, borderRadius: radii.lg, zIndex: 120 },
  previewDriverRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.base, marginBottom: spacing.xs },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xxxl, marginTop: 40 },
  emptyTitle: { ...typography.h2, color: colors.text, marginTop: spacing.base },
  emptySubtitle: { ...typography.body, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.xs, marginBottom: spacing.xl },
  emptyBtn: { width: 200 },
  offerContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xxl },
  offerTitle: { ...typography.h2, color: colors.text, marginBottom: spacing.xs },
  offerText: { ...typography.body, color: colors.textSecondary, textAlign: 'center', marginBottom: spacing.xl },
  offerBtn: { width: 220 },
  fab: { position: 'absolute', bottom: spacing.xxl, right: spacing.xl, width: 56, height: 56, borderRadius: radii.full, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', ...shadows.elevated, zIndex: 99 }
});
