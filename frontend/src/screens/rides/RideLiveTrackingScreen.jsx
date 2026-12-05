import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  Dimensions,
  Alert,
  AppState,
  StatusBar,
  ScrollView,
  Linking,
  Share,
  Pressable
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  FadeInRight,
  FadeIn,
  FadeOut,
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  Easing,
} from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import NestCUMap from '../../components/common/NestCUMap';
import MapErrorBoundary from '../../components/maps/MapErrorBoundary';
import * as Location from 'expo-location';
import {
  CAMPUS_DEFAULT_COORDS,
  CAMPUS_DEFAULT_REGION,
  getSafeCurrentPosition,
  isValidCoordPair,
  resolveSafeCoords,
  startSafeLocationWatch,
} from '../../utils/locationHelper';
import * as Haptics from 'expo-haptics';
import { colors, typography, spacing, radii, shadows } from '../../theme';
import api from '../../utils/api';
import { useAuthStore } from '../../store/authStore';
import { useSocket } from '../../context/SocketContext';
import { useActiveRideStore } from '../../store/activeRideStore';
import GlassCard from '../../components/glass/GlassCard';
import AnimatedButton from '../../components/animated/AnimatedButton';
import Toast from '../../components/animated/Toast';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

// Helper to compute bearing / heading between two coordinate pairs (in degrees)
const calculateHeading = (fromLat, fromLng, toLat, toLng) => {
  if (!fromLat || !fromLng || !toLat || !toLng) return 0;
  const dLng = ((toLng - fromLng) * Math.PI) / 180;
  const lat1 = (fromLat * Math.PI) / 180;
  const lat2 = (toLat * Math.PI) / 180;

  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  let brng = (Math.atan2(y, x) * 180) / Math.PI;
  return (brng + 360) % 360;
};

// Helper for client-side distance and ETA calculation
const calculateDistanceAndEta = (driverLat, driverLng, destLat, destLng) => {
  if (!driverLat || !driverLng || !destLat || !destLng) return null;
  const R = 6371; // km
  const dLat = ((destLat - driverLat) * Math.PI) / 180;
  const dLng = ((destLng - driverLng) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((driverLat * Math.PI) / 180) *
      Math.cos((destLat * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distanceKm = R * c;
  const distanceMeters = Math.round(distanceKm * 1000);
  const durationMinutes = Math.max(1, Math.round((distanceKm / 35) * 60)); // Avg 35 km/h
  const formattedDistance =
    distanceKm < 1 ? `${distanceMeters} m` : `${distanceKm.toFixed(1)} km`;

  return {
    distanceKm,
    distanceMeters,
    durationMinutes,
    formattedDistance,
    formattedEta: `${durationMinutes} min`,
    isArrivingNow: distanceMeters < 300,
  };
};

export default function RideLiveTrackingScreen({ route, navigation }) {
  const params = route?.params || {};
  const id = params.id;
  const insets = useSafeAreaInsets();
  const { user: currentUser } = useAuthStore();
  const socketContext = useSocket();
  const { setActiveRide, updateActiveRideEta, updateActiveRideStatus, clearActiveRide } =
    useActiveRideStore();

  const toastRef = useRef(null);
  const mapRef = useRef(null);
  const lastLocationUpdateRef = useRef(Date.now());
  const prevCoordsRef = useRef(null);
  const locationWatcherRef = useRef(null);
  const hasTriggeredArrivalHapticRef = useRef(false);
  const sosTimerRef = useRef(null);

  const [ride, setRide] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isDriver, setIsDriver] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  // Live navigation state
  const [driverLiveLocation, setDriverLiveLocation] = useState(null);
  const [etaInfo, setEtaInfo] = useState(null);
  const [isAutoFollowing, setIsAutoFollowing] = useState(true);
  const [isLocationStale, setIsLocationStale] = useState(false);
  const [isSheetExpanded, setIsSheetExpanded] = useState(false);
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
            latitudeDelta: 0.015,
            longitudeDelta: 0.015,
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
          latitudeDelta: 0.015,
          longitudeDelta: 0.015,
        };
        setMapRegion(gpsReg);
        mapRef.current?.animateToRegion?.(gpsReg, 500);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // SOS & Emergency state
  const [isHoldingSos, setIsHoldingSos] = useState(false);
  const [sosActivated, setSosActivated] = useState(false);
  const sosProgress = useSharedValue(0);

  // Completion / Cancellation Overlay state
  const [tripCompleted, setTripCompleted] = useState(false);
  const [tripCancelled, setTripCancelled] = useState(false);

  // Animated heading & car rotation
  const carRotation = useSharedValue(0);

  const handleShareTrip = async () => {
    try {
      const fromAddr = typeof ride?.from === 'object' ? ride.from.address : (ride?.from || 'Departure');
      const toAddr = typeof ride?.to === 'object' ? ride.to.address : (ride?.to || 'Destination');
      const driverName = ride?.driver?.name || 'Driver';
      const vehicleInfo = `${ride?.vehicleModel || 'Vehicle'} (${ride?.vehicleColor || 'White'} · Plate: ${ride?.plateNumber || 'N/A'})`;
      const etaStr = etaInfo?.formattedEta || 'calculating...';
      const distStr = etaInfo?.formattedDistance || '';

      const message = `🚗 Live NestCU Campus Trip:\nI'm traveling with ${driverName} in ${vehicleInfo}.\nRoute: ${fromAddr} ➔ ${toAddr}\nCurrent Status: ${ride?.status === 'in_progress' ? `In Progress (ETA: ${etaStr}, ${distStr})` : ride?.status}\n\nTracked securely on NestCU.`;

      await Share.share({
        message,
        title: 'NestCU Live Ride Status'
      });
    } catch (e) {
      console.log('Share error:', e.message);
    }
  };

  const startSosHold = () => {
    setIsHoldingSos(true);
    sosProgress.value = withTiming(1, { duration: 1500, easing: Easing.linear });
    
    try {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (e) {}

    sosTimerRef.current = setTimeout(() => {
      triggerSosEmergency();
    }, 1500);
  };

  const cancelSosHold = () => {
    if (sosTimerRef.current) {
      clearTimeout(sosTimerRef.current);
      sosTimerRef.current = null;
    }
    setIsHoldingSos(false);
    sosProgress.value = withTiming(0, { duration: 200 });
  };

  const triggerSosEmergency = async () => {
    setIsHoldingSos(false);
    sosProgress.value = 0;
    setSosActivated(true);

    try {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } catch (e) {}

    const coords = driverLiveLocation || { latitude: 33.7660, longitude: 72.3600 };
    const emergencyPhone = currentUser?.emergencyContactPhone;

    // 1. Dispatch SMS link if phone is on file
    if (emergencyPhone) {
      const fromAddr = typeof ride?.from === 'object' ? ride.from.address : (ride?.from || 'Departure');
      const toAddr = typeof ride?.to === 'object' ? ride.to.address : (ride?.to || 'Destination');
      const smsBody = encodeURIComponent(`EMERGENCY: I triggered an in-ride SOS alert in NestCU ride from ${fromAddr} to ${toAddr}. Driver: ${ride?.driver?.name} (${ride?.driver?.phone || 'N/A'}). Vehicle: ${ride?.vehicleModel} (${ride?.vehicleColor}, Plate ${ride?.plateNumber}). Last location: (${coords.latitude.toFixed(4)}, ${coords.longitude.toFixed(4)})`);
      Linking.openURL(`sms:${emergencyPhone}?body=${smsBody}`).catch(err => {
        console.log('SMS Open error:', err.message);
      });
    }

    // 2. Call backend emergency endpoint to notify campus safety & admins
    try {
      await api.post(`/rides/${id}/sos`, {
        coords,
        emergencyContactAlerted: !!emergencyPhone,
        details: `SOS triggered by ${currentUser?.name} during live trip.`
      });
      toastRef.current?.show('🚨 Emergency Alert Sent! Security & Admins Notified.', 'error');
    } catch (err) {
      toastRef.current?.show('Emergency signal recorded.', 'error');
    }
  };

  const fetchRideDetail = async () => {
    if (!id) {
      setLoading(false);
      return;
    }
    try {
      const res = await api.get(`/rides/${id}`);
      const rideData = res.data?.ride || res.data;
      if (!rideData) return;
      setRide(rideData);

      const currentUserId = (currentUser?._id || currentUser?.id)?.toString();
      const driverId = (rideData.driver?._id || rideData.driver)?.toString();
      const driverFlag = !!currentUserId && currentUserId === driverId;
      setIsDriver(driverFlag);

      setActiveRide({
        rideId: id,
        status: rideData.status,
        from: rideData.from,
        to: rideData.to,
        driver: rideData.driver,
        isDriver: driverFlag,
      });

      if (rideData.status === 'in_progress') {
        fetchLiveEta(rideData);
      } else if (rideData.status === 'completed') {
        setTripCompleted(true);
      } else if (rideData.status === 'cancelled') {
        setTripCancelled(true);
      }
    } catch (e) {
      console.error(e);
      toastRef.current?.show('Failed to load active trip details', 'error');
    } finally {
      setLoading(false);
    }
  };

  const fetchLiveEta = async (currentRide) => {
    try {
      const res = await api.get(`/rides/${id}/eta`);
      if (res.data) {
        setEtaInfo(res.data);
        updateActiveRideEta(res.data);

        if (res.data.driverCoords) {
          const coords = {
            latitude: res.data.driverCoords.latitude,
            longitude: res.data.driverCoords.longitude,
            heading: 0,
          };
          setDriverLiveLocation(coords);

          if (isAutoFollowing && mapRef.current) {
            mapRef.current.animateCamera(
              {
                center: {
                  latitude: coords.latitude,
                  longitude: coords.longitude,
                },
                pitch: 35,
                heading: coords.heading || 0,
                zoom: 16,
              },
              { duration: 800 }
            );
          }
        }
      }
    } catch (e) {
      // Fallback
    }
  };

  useEffect(() => {
    fetchRideDetail();
  }, [id]);

  // AppState foreground listener: reconnect and refresh ETA when app is foregrounded
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active' && ride?.status === 'in_progress') {
        fetchLiveEta(ride);
        if (socketContext?.isConnected) {
          socketContext.emit('ride:join', { rideId: id });
        }
      }
    });

    return () => {
      subscription.remove();
    };
  }, [ride?.status, socketContext?.isConnected, id]);

  // Stale location detection timer (if no GPS updates received for 45s during in_progress)
  useEffect(() => {
    if (ride?.status !== 'in_progress' || isDriver) return;

    const interval = setInterval(() => {
      const timeSinceLastUpdate = Date.now() - lastLocationUpdateRef.current;
      setIsLocationStale(timeSinceLastUpdate > 45000);
    }, 10000);

    return () => clearInterval(interval);
  }, [ride?.status, isDriver]);

  // Socket room join & live tracking lifecycle
  useEffect(() => {
    if (!socketContext || !id) return;

    socketContext.emit('ride:join', { rideId: id });

    const handleLocationUpdate = (data) => {
      if (data && data.rideId === id && data.coords) {
        const newCoords = data.coords;
        lastLocationUpdateRef.current = Date.now();
        setIsLocationStale(false);

        // Calculate heading
        let heading = newCoords.heading || 0;
        if (prevCoordsRef.current) {
          const computed = calculateHeading(
            prevCoordsRef.current.latitude,
            prevCoordsRef.current.longitude,
            newCoords.latitude,
            newCoords.longitude
          );
          if (computed) heading = computed;
        }
        prevCoordsRef.current = newCoords;

        carRotation.value = withTiming(heading, {
          duration: 800,
          easing: Easing.out(Easing.quad),
        });

        setDriverLiveLocation({
          latitude: newCoords.latitude,
          longitude: newCoords.longitude,
          heading,
        });

        // Auto-follow camera to driver's new position
        if (isAutoFollowing && mapRef.current) {
          mapRef.current.animateCamera(
            {
              center: {
                latitude: newCoords.latitude,
                longitude: newCoords.longitude,
              },
              pitch: 35,
              heading,
              zoom: 16,
            },
            { duration: 900 }
          );
        }

        // Update ETA dynamically
        const destLat =
          typeof ride?.to === 'object' && ride?.to?.lat ? ride.to.lat : 33.768;
        const destLng =
          typeof ride?.to === 'object' && ride?.to?.lng ? ride.to.lng : 72.365;
        const computedEta = calculateDistanceAndEta(
          newCoords.latitude,
          newCoords.longitude,
          destLat,
          destLng
        );

        if (computedEta) {
          setEtaInfo(computedEta);
          updateActiveRideEta(computedEta);

          // Trigger subtle haptic tap on arrival boundary (<300m)
          if (computedEta.isArrivingNow && !hasTriggeredArrivalHapticRef.current) {
            hasTriggeredArrivalHapticRef.current = true;
            try {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            } catch (e) {}
          }
        }
      }
    };

    const handleStatusChange = (data) => {
      if (data && data.rideId === id) {
        updateActiveRideStatus(data.status);
        setRide((prev) => (prev ? { ...prev, status: data.status } : prev));

        if (data.status === 'completed') {
          setTripCompleted(true);
          try {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          } catch (e) {}
          clearActiveRide();
          setTimeout(() => {
            const confirmed =
              ride?.passengers?.filter((p) => p.status === 'confirmed') || [];
            if (!isDriver) {
              navigation.replace('RateRidePartner', {
                rideId: id,
                targetUserId: (ride?.driver?._id || ride?.driver)?.toString(),
              });
            } else if (confirmed.length > 0) {
              navigation.replace('RateRidePartner', {
                rideId: id,
                targetUserId: (
                  confirmed[0].user?._id || confirmed[0].user
                )?.toString(),
              });
            } else {
              navigation.replace('MyRides');
            }
          }, 2000);
        } else if (data.status === 'cancelled') {
          setTripCancelled(true);
          clearActiveRide();
          setTimeout(() => {
            navigation.replace('RideDetail', { id });
          }, 2000);
        }
      }
    };

    socketContext.on('ride:location', handleLocationUpdate);
    socketContext.on('ride:status_change', handleStatusChange);

    return () => {
      socketContext.off('ride:location', handleLocationUpdate);
      socketContext.off('ride:status_change', handleStatusChange);
    };
  }, [socketContext, id, ride?.to, isAutoFollowing, isDriver]);

  // Driver GPS live location emitter when in_progress (10-12s interval)
  useEffect(() => {
    let isMounted = true;
    if (isDriver && ride?.status === 'in_progress') {
      (async () => {
        const watcher = await startSafeLocationWatch(
          {
            accuracy: Location.Accuracy.High,
            timeInterval: 10000,
            distanceInterval: 8,
          },
          (position) => {
            if (!isMounted) return;
            const coords = {
              latitude: position.coords.latitude,
              longitude: position.coords.longitude,
              heading: position.coords.heading || 0,
              speed: position.coords.speed || 0,
            };
            setDriverLiveLocation(coords);
            socketContext?.emit('ride:location', { rideId: id, coords });

            const destLat =
              typeof ride?.to === 'object' && ride?.to?.lat
                ? ride.to.lat
                : 33.768;
            const destLng =
              typeof ride?.to === 'object' && ride?.to?.lng
                ? ride.to.lng
                : 72.365;
            const computed = calculateDistanceAndEta(
              coords.latitude,
              coords.longitude,
              destLat,
              destLng
            );
            if (computed) {
              setEtaInfo(computed);
              updateActiveRideEta(computed);
            }
          },
          () => {
            toastRef.current?.show('Location permission needed for live tracking', 'error');
          }
        );
        if (isMounted) {
          locationWatcherRef.current = watcher;
        } else {
          watcher?.remove?.();
        }
      })();
    } else if (locationWatcherRef.current) {
      locationWatcherRef.current.remove?.();
      locationWatcherRef.current = null;
    }

    return () => {
      isMounted = false;
      if (locationWatcherRef.current) {
        locationWatcherRef.current.remove?.();
        locationWatcherRef.current = null;
      }
    };
  }, [isDriver, ride?.status]);

  const handleRecenter = () => {
    setIsAutoFollowing(true);
    if (driverLiveLocation && mapRef.current) {
      mapRef.current.animateCamera(
        {
          center: {
            latitude: driverLiveLocation.latitude,
            longitude: driverLiveLocation.longitude,
          },
          pitch: 35,
          heading: driverLiveLocation.heading || 0,
          zoom: 16,
        },
        { duration: 600 }
      );
    }
  };

  const handleCompleteRide = async () => {
    Alert.alert(
      'Complete Ride?',
      'Are you sure you have arrived at the destination? This will finalize the ride.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Complete Ride',
          style: 'default',
          onPress: async () => {
            setActionLoading(true);
            try {
              await api.put(`/rides/${id}/status`, { status: 'completed' });
              toastRef.current?.show('Ride marked as completed!', 'success');
            } catch (err) {
              const msg = err.response?.data?.error || 'Failed to complete ride';
              toastRef.current?.show(msg, 'error');
            } finally {
              setActionLoading(false);
            }
          },
        },
      ]
    );
  };

  const handleEndRideEarly = async () => {
    Alert.alert(
      'End Ride Early?',
      'Are you sure you want to end this ride before reaching destination? Passengers will be notified.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'End Early',
          style: 'destructive',
          onPress: async () => {
            setActionLoading(true);
            try {
              await api.put(`/rides/${id}/status`, { status: 'cancelled' });
              toastRef.current?.show('Ride cancelled', 'info');
            } catch (err) {
              const msg = err.response?.data?.error || 'Failed to cancel ride';
              toastRef.current?.show(msg, 'error');
            } finally {
              setActionLoading(false);
            }
          },
        },
      ]
    );
  };

  const handleOpenChat = async () => {
    try {
      const recipientId = isDriver
        ? ride?.passengers?.find((p) => p.status === 'confirmed')?.user?._id
        : ride?.driver?._id;

      if (!recipientId) {
        Alert.alert('Chat', 'No confirmed partner found to message.');
        return;
      }

      const routeSubject = `${typeof ride.from === 'object' ? ride.from.address : ride.from} → ${typeof ride.to === 'object' ? ride.to.address : ride.to}`;
      const res = await api.post('/conversations', {
        recipientId,
        contextType: 'ride',
        contextTitle: routeSubject,
        context: { module: 'ride', refId: ride._id, subject: routeSubject },
      });

      navigation.navigate('Chat', {
        conversationId: res.data.conversation._id,
        conversation: res.data.conversation,
        recipientId,
        recipientName: isDriver ? 'Passenger' : ride.driver.name,
        context: {
          module: 'ride',
          refId: ride._id,
          subject: routeSubject,
        },
      });
    } catch (err) {
      Alert.alert('Error', 'Failed to start chat.');
    }
  };

  const animatedCarStyle = useAnimatedStyle(() => {
    return {
      transform: [{ rotate: `${carRotation.value}deg` }],
    };
  });

  const safeFrom = resolveSafeCoords(
    typeof ride?.from === 'object' ? ride?.from?.lat : null,
    typeof ride?.from === 'object' ? ride?.from?.lng : null,
    CAMPUS_DEFAULT_COORDS
  );
  const safeTo = resolveSafeCoords(
    typeof ride?.to === 'object' ? ride?.to?.lat : null,
    typeof ride?.to === 'object' ? ride?.to?.lng : null,
    CAMPUS_DEFAULT_COORDS
  );
  const fromLat = safeFrom.latitude;
  const fromLng = safeFrom.longitude;
  const toLat = safeTo.latitude;
  const toLng = safeTo.longitude;

  const activeRegion = isValidCoordPair(
    driverLiveLocation?.latitude ?? mapRegion?.latitude,
    driverLiveLocation?.longitude ?? mapRegion?.longitude
  )
    ? {
        latitude: driverLiveLocation?.latitude ?? mapRegion.latitude,
        longitude: driverLiveLocation?.longitude ?? mapRegion.longitude,
        latitudeDelta: mapRegion?.latitudeDelta || 0.015,
        longitudeDelta: mapRegion?.longitudeDelta || 0.015,
      }
    : CAMPUS_DEFAULT_REGION;

  const confirmedPassengers =
    ride?.passengers?.filter((p) => p.status === 'confirmed') || [];

  return (
    <View style={styles.container}>
      <StatusBar translucent backgroundColor="transparent" barStyle="light-content" />

      {/* Edge-to-Edge OpenStreetMap WebView inside explicit-height parent */}
      <View style={styles.mapContainer}>
        <MapErrorBoundary
          fallbackTitle="Live Navigation Map Unavailable"
          fallbackCoords={{ latitude: fromLat, longitude: fromLng }}
          style={StyleSheet.absoluteFillObject}
        >
          <NestCUMap
            ref={mapRef}
            center={{ latitude: activeRegion.latitude, longitude: activeRegion.longitude }}
            zoom={16}
            height="100%"
            style={StyleSheet.absoluteFillObject}
            userLocation={hasLocationPermission ? userLocation : null}
            centerButtonStyle={{ top: insets.top + 60, right: 16, bottom: undefined }}
            markers={[
              {
                id: 'pickup',
                latitude: fromLat,
                longitude: fromLng,
                title: 'Pickup',
                description: typeof ride?.from === 'object' ? ride.from.address : String(ride?.from || CAMPUS_DEFAULT_COORDS.address),
                color: '#10B981',
                label: 'Pickup',
              },
              {
                id: 'destination',
                latitude: toLat,
                longitude: toLng,
                title: 'Destination',
                description: typeof ride?.to === 'object' ? ride.to.address : String(ride?.to || CAMPUS_DEFAULT_COORDS.address),
                color: '#EF4444',
                label: 'Drop-off',
              },
              ...(driverLiveLocation
                ? [
                    {
                      id: 'driver',
                      latitude: driverLiveLocation.latitude,
                      longitude: driverLiveLocation.longitude,
                      title: 'Driver',
                      description: etaInfo
                        ? `${etaInfo.formattedDistance} · ETA ${etaInfo.formattedEta}`
                        : 'En route',
                      color: colors.primary,
                      label: 'Driver',
                    },
                  ]
                : []),
            ]}
            routeCoordinates={[
              driverLiveLocation
                ? {
                    latitude: driverLiveLocation.latitude,
                    longitude: driverLiveLocation.longitude,
                  }
                : { latitude: fromLat, longitude: fromLng },
              { latitude: toLat, longitude: toLng },
            ]}
            routeColor={colors.primary}
            routeWeight={5}
            onMapInteractionStart={() => setIsAutoFollowing(false)}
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
        </MapErrorBoundary>
      </View>

      {/* Floating Minimize/Back Glass Button (Top-Left) */}
      <View style={[styles.topControls, { top: insets.top + spacing.sm }]}>
        <TouchableOpacity
          style={styles.floatingGlassBtn}
          onPress={() => navigation.goBack()}
          activeOpacity={0.8}
        >
          <Feather name="arrow-left" size={22} color="#FFFFFF" />
        </TouchableOpacity>

        {/* Status Pill Badge (Top-Center) */}
        <GlassCard style={styles.topStatusBadge}>
          <View
            style={[
              styles.statusDot,
              {
                backgroundColor: etaInfo?.isArrivingNow
                  ? colors.accent
                  : colors.primaryLight,
              },
            ]}
          />
          <Text style={styles.topStatusText}>
            {etaInfo?.isArrivingNow
              ? '🚗 Arriving now'
              : isDriver
                ? '🚗 Trip in progress'
                : '🚗 On the way'}
          </Text>
        </GlassCard>
      </View>

      {/* Floating Emergency SOS Glass Button (Bottom-Left, above sheet) */}
      <View
        style={[
          styles.sosContainer,
          { bottom: isSheetExpanded ? 360 : 210 },
        ]}
      >
        <Pressable
          onPressIn={startSosHold}
          onPressOut={cancelSosHold}
          style={({ pressed }) => [
            styles.sosBtn,
            (pressed || isHoldingSos) && styles.sosBtnPressed,
            sosActivated && styles.sosBtnActivated
          ]}
        >
          <View style={styles.sosInner}>
            <Feather name="alert-triangle" size={18} color="#FFFFFF" />
            <Text style={styles.sosText}>{isHoldingSos ? 'HOLD...' : 'SOS'}</Text>
          </View>
          {isHoldingSos && (
            <Animated.View 
              style={[
                styles.sosProgressBar,
                {
                  transform: [{
                    scaleX: sosProgress
                  }]
                }
              ]} 
            />
          )}
        </Pressable>
      </View>

      {/* Floating Recenter Glass Button (Bottom-Right, above sheet) */}
      {!isAutoFollowing && (
        <Animated.View
          entering={FadeInRight}
          exiting={FadeOut}
          style={[
            styles.recenterContainer,
            { bottom: isSheetExpanded ? 360 : 210 },
          ]}
        >
          <TouchableOpacity
            style={styles.recenterBtn}
            onPress={handleRecenter}
            activeOpacity={0.8}
          >
            <Feather name="crosshair" size={20} color={colors.primary} />
            <Text style={styles.recenterText}>Recenter</Text>
          </TouchableOpacity>
        </Animated.View>
      )}

      {/* Bottom Floating Glass Card Info Sheet */}
      <Animated.View
        style={[
          styles.bottomSheetWrapper,
          {
            paddingBottom: insets.bottom > 0 ? insets.bottom : spacing.base,
            maxHeight: isSheetExpanded ? 400 : 200,
          },
        ]}
      >
        <GlassCard style={styles.bottomSheetCard}>
          {/* Drag Handle */}
          <TouchableOpacity
            style={styles.dragHandleArea}
            onPress={() => setIsSheetExpanded(!isSheetExpanded)}
            activeOpacity={0.7}
          >
            <View style={styles.dragHandleBar} />
          </TouchableOpacity>

          {/* Primary Trip Metrics (Collapsed / Always Visible) */}
          <View style={styles.metricsRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.etaLargeText}>
                {etaInfo?.formattedDistance || '--'} ·{' '}
                <Text style={{ color: colors.accent }}>
                  {etaInfo?.isArrivingNow ? 'Arriving now 🚗' : etaInfo?.formattedEta || '--'}
                </Text>
              </Text>
              <Text style={styles.destinationSubText} numberOfLines={1}>
                To:{' '}
                {typeof ride?.to === 'object'
                  ? ride.to.address
                  : ride?.to || 'Destination'}
              </Text>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <TouchableOpacity
                style={styles.shareActionBtn}
                onPress={handleShareTrip}
                activeOpacity={0.8}
              >
                <Feather name="share-2" size={18} color="#FFFFFF" />
              </TouchableOpacity>

              {!isDriver && (
                <TouchableOpacity
                  style={styles.chatActionBtn}
                  onPress={handleOpenChat}
                  activeOpacity={0.8}
                >
                  <Feather name="message-circle" size={18} color="#FFFFFF" />
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Vehicle Identification Strip */}
          <View style={styles.vehicleStrip}>
            <Feather name="truck" size={14} color={colors.primaryLight} style={{ marginRight: 6 }} />
            <Text style={styles.vehicleStripText} numberOfLines={1}>
              {ride?.vehicleModel || 'Vehicle'} · {ride?.vehicleColor || 'Color'} (Plate: {ride?.plateNumber || 'N/A'})
            </Text>
          </View>

          {/* Driver / Partner Profile Strip */}
          <View style={styles.partnerRow}>
            <View style={styles.avatarMini}>
              <Text style={styles.avatarLetter}>
                {ride?.driver?.name?.charAt(0) || 'D'}
              </Text>
            </View>
            <View style={{ flex: 1, marginLeft: spacing.sm }}>
              <Text style={styles.partnerName}>
                {isDriver ? 'You (Driver)' : ride?.driver?.name || 'Driver'}
              </Text>
              <Text style={styles.partnerSub}>
                {ride?.driver?.department || 'COMSATS Attock'} • ⭐{' '}
                {ride?.driver?.communityRating || '5.0'}
              </Text>
            </View>

            {/* Driver Actions */}
            {isDriver && (
              <View style={styles.driverActionsContainer}>
                {etaInfo?.isArrivingNow ? (
                  <AnimatedButton
                    title="Complete Ride ✓"
                    variant="success"
                    loading={actionLoading}
                    onPress={handleCompleteRide}
                    style={{ minWidth: 140 }}
                  />
                ) : (
                  <View style={{ flexDirection: 'row', gap: spacing.xs }}>
                    <TouchableOpacity
                      style={styles.endEarlyBtn}
                      onPress={handleEndRideEarly}
                    >
                      <Text style={styles.endEarlyText}>End Early</Text>
                    </TouchableOpacity>
                    <AnimatedButton
                      title="Complete"
                      variant="primary"
                      loading={actionLoading}
                      onPress={handleCompleteRide}
                      style={{ minWidth: 90 }}
                    />
                  </View>
                )}
              </View>
            )}
          </View>

          {/* Expanded Drawer Details (Route & Passenger Roster) */}
          {isSheetExpanded && (
            <ScrollView
              style={styles.expandedContent}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.expandedDivider} />
              
              <Text style={styles.expandedSectionHeader}>Trip Route</Text>
              <View style={styles.routeItemRow}>
                <Feather name="map-pin" size={14} color={colors.accent} />
                <Text style={styles.routeItemText}>
                  From: {typeof ride?.from === 'object' ? ride.from.address : ride?.from}
                </Text>
              </View>
              <View style={styles.routeItemRow}>
                <Feather name="navigation" size={14} color={colors.primary} />
                <Text style={styles.routeItemText}>
                  To: {typeof ride?.to === 'object' ? ride.to.address : ride?.to}
                </Text>
              </View>

              <Text style={[styles.expandedSectionHeader, { marginTop: spacing.base }]}>
                Confirmed Passengers ({confirmedPassengers.length})
              </Text>
              {confirmedPassengers.length === 0 ? (
                <Text style={styles.noPassengersText}>No confirmed passengers.</Text>
              ) : (
                confirmedPassengers.map((p, idx) => (
                  <View key={idx} style={styles.passengerItemRow}>
                    <View style={styles.passengerAvatar}>
                      <Text style={styles.passengerLetter}>
                        {p.user?.name?.charAt(0) || 'P'}
                      </Text>
                    </View>
                    <Text style={styles.passengerNameText}>
                      {p.user?.name || 'Student'}
                    </Text>
                    <Text style={styles.confirmedBadge}>✓ Confirmed</Text>
                  </View>
                ))
              )}
            </ScrollView>
          )}
        </GlassCard>
      </Animated.View>

      {/* Trip Completed Full-Screen Overlay */}
      {tripCompleted && (
        <Animated.View entering={FadeIn} style={styles.fullScreenOverlay}>
          <GlassCard style={styles.overlayCard}>
            <View style={styles.successIconCircle}>
              <Feather name="check" size={36} color="#FFFFFF" />
            </View>
            <Text style={styles.overlayTitle}>Trip Completed! 🎉</Text>
            <Text style={styles.overlaySub}>
              You have arrived at your destination. Opening review...
            </Text>
          </GlassCard>
        </Animated.View>
      )}

      {/* Trip Cancelled Full-Screen Overlay */}
      {tripCancelled && (
        <Animated.View entering={FadeIn} style={styles.fullScreenOverlay}>
          <GlassCard style={styles.overlayCard}>
            <View style={[styles.successIconCircle, { backgroundColor: colors.danger }]}>
              <Feather name="x" size={36} color="#FFFFFF" />
            </View>
            <Text style={styles.overlayTitle}>Ride Ended</Text>
            <Text style={styles.overlaySub}>
              This ride was cancelled or ended early by the driver.
            </Text>
          </GlassCard>
        </Animated.View>
      )}

      <Toast ref={toastRef} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F172A',
  },
  mapContainer: {
    width: '100%',
    height: SCREEN_HEIGHT,
    position: 'relative',
    backgroundColor: '#0F172A',
  },
  destinationPin: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    elevation: 6,
  },
  movingCarPin: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#FFFFFF',
    elevation: 8,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 6,
  },
  topControls: {
    position: 'absolute',
    left: spacing.base,
    right: spacing.base,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 10,
  },
  floatingGlassBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.md,
  },
  topStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: spacing.base,
    borderRadius: radii.full,
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    ...shadows.md,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: spacing.xs,
  },
  topStatusText: {
    ...typography.bodySmall,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  recenterContainer: {
    position: 'absolute',
    right: spacing.base,
    zIndex: 10,
  },
  recenterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: radii.full,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.lg,
  },
  recenterText: {
    ...typography.bodySmall,
    color: colors.primary,
    fontWeight: '700',
  },
  sosContainer: {
    position: 'absolute',
    left: spacing.base,
    zIndex: 10,
  },
  sosBtn: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(239, 68, 68, 0.88)',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    ...shadows.lg,
  },
  sosBtnPressed: {
    backgroundColor: '#DC2626',
    transform: [{ scale: 1.06 }],
  },
  sosBtnActivated: {
    backgroundColor: '#991B1B',
  },
  sosInner: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  sosText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#FFFFFF',
    marginTop: 2,
    letterSpacing: 0.5,
  },
  sosProgressBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 6,
    backgroundColor: '#FDE047',
  },
  bottomSheetWrapper: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 20,
  },
  bottomSheetCard: {
    marginHorizontal: spacing.base,
    borderRadius: radii.xl,
    paddingTop: spacing.xs,
    paddingHorizontal: spacing.base,
    paddingBottom: spacing.base,
    backgroundColor: 'rgba(15, 23, 42, 0.92)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    ...shadows.xl,
  },
  dragHandleArea: {
    alignItems: 'center',
    paddingVertical: spacing.xs,
  },
  dragHandleBar: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
  },
  metricsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: spacing.xs,
  },
  shareActionBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.sm,
  },
  vehicleStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(99, 102, 241, 0.1)',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: 'rgba(99, 102, 241, 0.2)',
    marginVertical: 4,
  },
  vehicleStripText: {
    fontSize: 11,
    color: '#E2E8F0',
    fontWeight: '600',
    flex: 1,
  },
  etaLargeText: {
    ...typography.h3,
    color: '#FFFFFF',
    fontWeight: '800',
  },
  destinationSubText: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  chatActionBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: spacing.sm,
    ...shadows.sm,
  },
  partnerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    marginTop: spacing.xs,
  },
  avatarMini: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: {
    ...typography.body,
    fontWeight: '700',
    color: colors.primary,
  },
  partnerName: {
    ...typography.bodySmall,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  partnerSub: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  driverActionsContainer: {
    marginLeft: spacing.xs,
  },
  endEarlyBtn: {
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: radii.sm,
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 1,
    borderColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  endEarlyText: {
    ...typography.caption,
    color: colors.danger,
    fontWeight: '700',
  },
  expandedContent: {
    marginTop: spacing.sm,
    maxHeight: 180,
  },
  expandedDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    marginBottom: spacing.xs,
  },
  expandedSectionHeader: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  routeItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginVertical: 2,
  },
  routeItemText: {
    ...typography.caption,
    color: '#E2E8F0',
    flex: 1,
  },
  noPassengersText: {
    ...typography.caption,
    color: colors.textTertiary,
    fontStyle: 'italic',
  },
  passengerItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    gap: spacing.sm,
  },
  passengerAvatar: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  passengerLetter: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  passengerNameText: {
    ...typography.bodySmall,
    color: '#FFFFFF',
    flex: 1,
  },
  confirmedBadge: {
    fontSize: 10,
    color: colors.accent,
    fontWeight: '700',
  },
  fullScreenOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
    padding: spacing.xl,
  },
  overlayCard: {
    width: '100%',
    maxWidth: 320,
    borderRadius: radii.xl,
    padding: spacing.xl,
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.95)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    ...shadows.xl,
  },
  successIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.base,
    ...shadows.md,
  },
  overlayTitle: {
    ...typography.h2,
    color: '#FFFFFF',
    fontWeight: '800',
    marginBottom: spacing.xs,
    textAlign: 'center',
  },
  overlaySub: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
