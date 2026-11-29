import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Alert,
  Dimensions,
  AppState
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInRight, FadeInDown, useSharedValue, useAnimatedStyle, withTiming, Easing } from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import MapView, { Marker, Polyline, PROVIDER_DEFAULT } from '../../components/maps/AppMapView';
import MapErrorBoundary from '../../components/maps/MapErrorBoundary';
import * as Location from 'expo-location';
import { startSafeLocationWatch } from '../../utils/locationHelper';
import { colors, typography, spacing, radii, shadows } from '../../theme';
import api from '../../utils/api';
import { useAuthStore } from '../../store/authStore';
import { useSocket } from '../../context/SocketContext';
import SkeletonShimmer from '../../components/animated/SkeletonShimmer';
import AnimatedButton from '../../components/animated/AnimatedButton';
import Toast from '../../components/animated/Toast';
import GlassCard from '../../components/glass/GlassCard';
import SeatSegmentedIndicator from '../../components/rides/SeatSegmentedIndicator';

// Helper to compute bearing / heading between two coordinate pairs (in degrees)
const calculateHeading = (fromLat, fromLng, toLat, toLng) => {
  if (!fromLat || !fromLng || !toLat || !toLng) return 0;
  const dLng = (toLng - fromLng) * Math.PI / 180;
  const lat1 = fromLat * Math.PI / 180;
  const lat2 = toLat * Math.PI / 180;

  const y = Math.sin(dLng) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  let brng = Math.atan2(y, x) * 180 / Math.PI;
  return (brng + 360) % 360;
};

// Helper for client-side distance and ETA calculation
const calculateDistanceAndEta = (driverLat, driverLng, destLat, destLng) => {
  if (!driverLat || !driverLng || !destLat || !destLng) return null;
  const R = 6371; // km
  const dLat = (destLat - driverLat) * Math.PI / 180;
  const dLng = (destLng - driverLng) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(driverLat * Math.PI / 180) * Math.cos(destLat * Math.PI / 180) *
            Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distanceKm = R * c;
  const distanceMeters = Math.round(distanceKm * 1000);
  const durationMinutes = Math.max(1, Math.round((distanceKm / 35) * 60)); // Avg 35 km/h
  const formattedDistance = distanceKm < 1 ? `${distanceMeters} m` : `${distanceKm.toFixed(1)} km`;

  return {
    distanceKm,
    distanceMeters,
    durationMinutes,
    formattedDistance,
    formattedEta: `${durationMinutes} min`,
    isArrivingNow: distanceMeters < 300
  };
};

export default function RideDetailScreen({ route, navigation }) {
  const params = route?.params || {};
  const id = params.id;
  const { user: currentUser } = useAuthStore();
  const socketContext = useSocket();
  const toastRef = useRef(null);
  const mapRef = useRef(null);

  const [ride, setRide] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isDriver, setIsDriver] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);

  // Real-time tracking states
  const [driverLiveLocation, setDriverLiveLocation] = useState(null);
  const [etaInfo, setEtaInfo] = useState(null);
  const [isLocationStale, setIsLocationStale] = useState(false);
  const lastLocationUpdateRef = useRef(Date.now());
  const prevCoordsRef = useRef(null);
  const locationWatcherRef = useRef(null);

  // Animated heading & car rotation
  const carRotation = useSharedValue(0);

  const fetchRideDetail = async () => {
    if (!id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const response = await api.get(`/rides/${id}`);
      const rideData = response.data?.ride || response.data;
      if (!rideData) {
        setRide(null);
        return;
      }
      setRide(rideData);
      const currentUserId = (currentUser?._id || currentUser?.id)?.toString();
      const driverId = (rideData.driver?._id || rideData.driver)?.toString();
      setIsDriver(!!currentUserId && currentUserId === driverId);

      // Fetch initial ETA if in progress
      if (rideData.status === 'in_progress') {
        fetchLiveEta();
      }
    } catch (e) {
      console.error(e);
      toastRef.current?.show('Failed to load ride details', 'error');
    } finally {
      setLoading(false);
    }
  };

  const fetchLiveEta = async () => {
    if (!id) return;
    try {
      const res = await api.get(`/rides/${id}/eta`);
      if (res.data) {
        setEtaInfo(res.data);
        if (res.data.driverCoords) {
          setDriverLiveLocation(prev => ({
            latitude: res.data.driverCoords.latitude,
            longitude: res.data.driverCoords.longitude,
            heading: prev?.heading || 0
          }));
        }
      }
    } catch (e) {
      // Non-blocking ETA fetch failure
    }
  };

  useEffect(() => {
    fetchRideDetail();
  }, [id]);

  // AppState foreground listener: reconnect and refresh ETA when app is foregrounded
  useEffect(() => {
    const subscription = AppState.addEventListener('change', nextAppState => {
      if (nextAppState === 'active' && ride?.status === 'in_progress') {
        fetchLiveEta();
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
      if (timeSinceLastUpdate > 45000) {
        setIsLocationStale(true);
      } else {
        setIsLocationStale(false);
      }
    }, 10000);

    return () => clearInterval(interval);
  }, [ride?.status, isDriver]);

  // Socket room join & live tracking lifecycle
  useEffect(() => {
    if (!socketContext || !id) return;

    // Join ride room
    socketContext.emit('ride:join', { rideId: id });

    // Listen for live location updates from driver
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

        carRotation.value = withTiming(heading, { duration: 800, easing: Easing.out(Easing.quad) });

        setDriverLiveLocation({
          latitude: newCoords.latitude,
          longitude: newCoords.longitude,
          heading
        });

        // Update ETA dynamically
        const destLat = (typeof ride?.to === 'object' && ride?.to?.lat) ? ride.to.lat : 33.7680;
        const destLng = (typeof ride?.to === 'object' && ride?.to?.lng) ? ride.to.lng : 72.3650;
        const computedEta = calculateDistanceAndEta(newCoords.latitude, newCoords.longitude, destLat, destLng);
        if (computedEta) {
          setEtaInfo(computedEta);
        }
      }
    };

    // Listen for status transitions (e.g. started, completed, cancelled)
    const handleStatusChange = (data) => {
      if (data && data.rideId === id) {
        setRide(prev => prev ? { ...prev, status: data.status } : prev);
        if (data.status === 'in_progress') {
          toastRef.current?.show('🚗 The ride has started! Opening live map...', 'success');
          fetchLiveEta();
          setTimeout(() => {
            navigation.navigate('RideLiveTracking', { id });
          }, 1000);
        } else if (data.status === 'completed') {
          toastRef.current?.show('⭐ Ride completed! Arrived at destination.', 'success');
        } else if (data.status === 'cancelled') {
          toastRef.current?.show('❌ Ride was cancelled by the driver.', 'error');
        }
      }
    };

    socketContext.on('ride:location', handleLocationUpdate);
    socketContext.on('ride:status_change', handleStatusChange);

    return () => {
      socketContext.off('ride:location', handleLocationUpdate);
      socketContext.off('ride:status_change', handleStatusChange);
      if (socketContext.isConnected) {
        socketContext.emit('ride:leave', { rideId: id });
      }
    };
  }, [socketContext, id, ride?.to]);

  // Driver GPS live location emitter when in_progress (10-15s interval)
  useEffect(() => {
    let isMounted = true;
    if (isDriver && ride?.status === 'in_progress') {
      (async () => {
        const watcher = await startSafeLocationWatch(
          {
            accuracy: Location.Accuracy.High,
            timeInterval: 12000,
            distanceInterval: 10,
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

            const destLat = (typeof ride?.to === 'object' && ride?.to?.lat) ? ride.to.lat : 33.7680;
            const destLng = (typeof ride?.to === 'object' && ride?.to?.lng) ? ride.to.lng : 72.3650;
            const computed = calculateDistanceAndEta(coords.latitude, coords.longitude, destLat, destLng);
            if (computed) setEtaInfo(computed);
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

  const handleRequestRide = async () => {
    setActionLoading(true);
    try {
      await api.post(`/rides/${id}/request`);
      toastRef.current?.show('Ride request submitted to driver!', 'success');
      await fetchRideDetail();
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to request ride';
      toastRef.current?.show(msg, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleJoinWaitlist = async () => {
    setActionLoading(true);
    try {
      const res = await api.post(`/rides/${id}/waitlist`);
      toastRef.current?.show(`Joined waitlist (#${res.data.position})!`, 'success');
      await fetchRideDetail();
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to join waitlist';
      toastRef.current?.show(msg, 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCancelMyRequest = async () => {
    Alert.alert(
      'Cancel Spot',
      'Are you sure you want to cancel your request / spot on this ride?',
      [
        { text: 'Keep Spot', style: 'cancel' },
        {
          text: 'Yes, Cancel',
          style: 'destructive',
          onPress: async () => {
            setActionLoading(true);
            try {
              await api.delete(`/rides/${id}/request`);
              toastRef.current?.show('Your spot has been cancelled.', 'success');
              await fetchRideDetail();
            } catch (err) {
              const msg = err.response?.data?.error || 'Failed to cancel spot';
              toastRef.current?.show(msg, 'error');
            } finally {
              setActionLoading(false);
            }
          }
        }
      ]
    );
  };

  const handleStatusUpdate = async (passengerId, newStatus) => {
    try {
      await api.put(`/rides/${id}/request/${passengerId}`, { status: newStatus });
      toastRef.current?.show(`Passenger request ${newStatus}!`, 'success');
      await fetchRideDetail();
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to update request';
      toastRef.current?.show(msg, 'error');
    }
  };

  const handleRideStatusTransition = async (newStatus) => {
    const actionLabel = newStatus === 'in_progress' ? 'Start Ride' : 'Complete Ride';
    Alert.alert(
      `${actionLabel}?`,
      newStatus === 'in_progress' 
        ? 'This will notify all passengers and stream your live GPS location on the map.'
        : 'This will mark the ride completed and open the passenger review flow.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm',
          onPress: async () => {
            setActionLoading(true);
            try {
              await api.put(`/rides/${id}/status`, { status: newStatus });
              toastRef.current?.show(`Ride is now ${newStatus.replace('_', ' ')}!`, 'success');
              await fetchRideDetail();

              if (newStatus === 'in_progress') {
                navigation.navigate('RideLiveTracking', { id });
              } else if (newStatus === 'completed') {
                const confirmed = ride?.passengers?.filter(p => p.status === 'confirmed') || [];
                if (confirmed.length > 0) {
                  navigation.navigate('RateRidePartner', {
                    rideId: id,
                    targetUserId: (confirmed[0].user?._id || confirmed[0].user)?.toString()
                  });
                }
              }
            } catch (err) {
              const msg = err.response?.data?.error || `Failed to transition ride to ${newStatus}`;
              toastRef.current?.show(msg, 'error');
            } finally {
              setActionLoading(false);
            }
          }
        }
      ]
    );
  };

  const handleCancelRide = () => {
    Alert.alert(
      'Cancel Ride Offered',
      'Are you sure you want to cancel this ride offer? All confirmed and pending passengers will be notified.',
      [
        { text: 'No', style: 'cancel' },
        { 
          text: 'Yes, Cancel Ride', 
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/rides/${id}`);
              toastRef.current?.show('Ride cancelled', 'success');
              setTimeout(() => navigation.goBack(), 1500);
            } catch (err) {
              toastRef.current?.show('Failed to cancel ride', 'error');
            }
          }
        }
      ]
    );
  };

  const handleReport = () => {
    Alert.alert(
      'Report Ride',
      'Submit a report against this ride?',
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Report', 
          onPress: async () => {
            try {
              await api.post('/reports', { module: 'ride', refId: id, reason: 'Inappropriate behavior' });
              toastRef.current?.show('Report submitted', 'success');
            } catch (e) {
              toastRef.current?.show('Report submitted', 'success');
            }
          }
        }
      ]
    );
  };

  const handleInitiateChat = async (targetUser = null) => {
    try {
      const target = targetUser || ride?.driver;
      const targetId = (target?._id || target)?.toString();
      const targetName = target?.name || (isDriver ? 'Passenger' : 'Driver');

      if (!targetId) {
        toastRef.current?.show('User details unavailable for messaging', 'error');
        return;
      }

      const fromAddr = typeof ride?.from === 'object' ? ride.from.address : (ride?.from || 'Departure');
      const toAddr = typeof ride?.to === 'object' ? ride.to.address : (ride?.to || 'Destination');
      const subject = `Ride: ${fromAddr} ➔ ${toAddr}`;

      const res = await api.post('/conversations', {
        recipientId: targetId,
        context: {
          module: 'ride',
          refId: ride._id,
          subject
        }
      });

      const conv = res.data.conversation;
      if (conv) {
        navigation.navigate('Chat', {
          conversationId: conv._id,
          recipientId: targetId,
          recipientName: targetName,
          context: {
            module: 'ride',
            refId: ride._id,
            subject
          }
        });
      }
    } catch (err) {
      console.error('Error initiating chat:', err);
      const msg = err.response?.data?.error || 'Failed to open chat';
      toastRef.current?.show(msg, 'error');
    }
  };

  const animatedCarStyle = useAnimatedStyle(() => {
    return {
      transform: [{ rotate: `${carRotation.value}deg` }]
    };
  });

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: spacing.xs }}>
            <Feather name="arrow-left" size={24} color={colors.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Ride Detail</Text>
        </View>
        <View style={{ padding: spacing.xl, gap: spacing.base }}>
          <SkeletonShimmer height={180} />
          <SkeletonShimmer height={120} />
          <SkeletonShimmer height={80} />
        </View>
      </SafeAreaView>
    );
  }

  if (!ride) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: spacing.xs }}>
            <Feather name="arrow-left" size={24} color={colors.text} />
          </TouchableOpacity>
        </View>
        <View style={styles.empty}>
          <Text style={styles.emptyText}>Ride details not found.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const currentUserId = (currentUser?._id || currentUser?.id)?.toString();
  const myRequest = ride.passengers?.find(p => (p.user?._id || p.user)?.toString() === currentUserId);
  const myWaitlist = ride.waitlist?.find(w => (w.user?._id || w.user)?.toString() === currentUserId);
  const requestStatus = myRequest ? myRequest.status : (myWaitlist ? 'waitlisted' : 'none');

  const pendingRequests = ride.passengers?.filter(p => p.status === 'pending') || [];
  const confirmedPassengers = ride.passengers?.filter(p => p.status === 'confirmed') || [];
  const confirmedCount = confirmedPassengers.length;

  const dynamicPerPersonFare = ride.splitFare && ride.fare
    ? Math.round(ride.fare / Math.max(1, confirmedCount + 1))
    : (ride.fare || null);

  const fromLat = (typeof ride.from === 'object' && ride.from?.lat) ? ride.from.lat : 33.7660;
  const fromLng = (typeof ride.from === 'object' && ride.from?.lng) ? ride.from.lng : 72.3600;
  const toLat = (typeof ride.to === 'object' && ride.to?.lat) ? ride.to.lat : 33.7680;
  const toLng = (typeof ride.to === 'object' && ride.to?.lng) ? ride.to.lng : 72.3650;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: spacing.xs }}>
          <Feather name="arrow-left" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Ride Detail</Text>
        
        <TouchableOpacity 
          onPress={() => {
            if (isDriver) {
              Alert.alert('Manage Offer', 'Choose an action', [
                { text: 'Cancel Ride', style: 'destructive', onPress: handleCancelRide },
                { text: 'Close', style: 'cancel' }
              ]);
            } else {
              Alert.alert('Options', 'Choose an action', [
                { text: 'Report', style: 'destructive', onPress: handleReport },
                { text: 'Close', style: 'cancel' }
              ]);
            }
          }}
          style={styles.moreBtn}
        >
          <Feather name="more-vertical" size={20} color={colors.text} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContainer} showsVerticalScrollIndicator={false}>
        {/* Live Trip Status Banner */}
        {ride.status === 'in_progress' && (
          <TouchableOpacity
            activeOpacity={0.85}
            onPress={() => navigation.navigate('RideLiveTracking', { id })}
          >
            <Animated.View entering={FadeInDown} style={styles.liveTrackingBanner}>
              <View style={styles.livePulseDot} />
              <View style={{ flex: 1 }}>
                <Text style={styles.liveTrackingText}>
                  {etaInfo?.isArrivingNow 
                    ? '🚗 Arriving now at destination!' 
                    : isDriver 
                      ? 'Your trip is in progress · Streaming GPS' 
                      : 'Your driver is on the way 🚗'}
                </Text>
                <Text style={{ fontSize: 11, color: colors.accent, marginTop: 2, fontWeight: '600' }}>
                  Tap to open Full-Screen Live Navigation 🧭
                </Text>
              </View>
              {isLocationStale && (
                <Text style={styles.staleText}>⚠️ Signal weak</Text>
              )}
            </Animated.View>
          </TouchableOpacity>
        )}

        {ride.status === 'completed' && (
          <View style={styles.completedBanner}>
            <Feather name="check-circle" size={16} color={colors.accent} style={{ marginRight: 6 }} />
            <Text style={styles.completedText}>This ride was completed successfully</Text>
          </View>
        )}

        {ride.status === 'cancelled' && (
          <View style={styles.cancelledBanner}>
            <Feather name="x-circle" size={16} color={colors.danger} style={{ marginRight: 6 }} />
            <Text style={styles.cancelledText}>This ride has been cancelled by the driver</Text>
          </View>
        )}

        {/* Live Map with Animated Moving Car Marker and Route */}
        <View style={styles.detailMapCard}>
          <MapErrorBoundary
            fallbackTitle="Route Map Unavailable"
            fallbackCoords={{ latitude: fromLat, longitude: fromLng }}
          >
            <MapView
              ref={mapRef}
              style={styles.detailMap}
              provider={PROVIDER_DEFAULT}
              initialRegion={{
                latitude: driverLiveLocation ? driverLiveLocation.latitude : fromLat,
                longitude: driverLiveLocation ? driverLiveLocation.longitude : fromLng,
                latitudeDelta: 0.045,
                longitudeDelta: 0.045,
              }}
            >
              {/* Origin Marker */}
              <Marker
                coordinate={{ latitude: fromLat, longitude: fromLng }}
                title="Departure"
                description={typeof ride.from === 'object' ? ride.from.address : String(ride.from)}
              >
                <View style={[styles.markerBubble, { backgroundColor: colors.accent }]}>
                  <Feather name="map-pin" size={14} color="#FFF" />
                </View>
              </Marker>

              {/* Destination Marker */}
              <Marker
                coordinate={{ latitude: toLat, longitude: toLng }}
                title="Destination"
                description={typeof ride.to === 'object' ? ride.to.address : String(ride.to)}
              >
                <View style={[styles.markerBubble, { backgroundColor: colors.primary }]}>
                  <Feather name="navigation" size={14} color="#FFF" />
                </View>
              </Marker>

              {/* Live Moving Car Marker when in progress */}
              {driverLiveLocation && (
                <Marker
                  coordinate={{
                    latitude: driverLiveLocation.latitude,
                    longitude: driverLiveLocation.longitude
                  }}
                  anchor={{ x: 0.5, y: 0.5 }}
                  title="Driver Position"
                  description={etaInfo ? `${etaInfo.formattedDistance} away · ETA ${etaInfo.formattedEta}` : 'Moving...'}
                >
                  <Animated.View style={[styles.movingCarPin, animatedCarStyle]}>
                    <Feather name="navigation" size={16} color="#FFFFFF" />
                  </Animated.View>
                </Marker>
              )}

              <Polyline
                coordinates={[
                  driverLiveLocation ? { latitude: driverLiveLocation.latitude, longitude: driverLiveLocation.longitude } : { latitude: fromLat, longitude: fromLng },
                  { latitude: toLat, longitude: toLng }
                ]}
                strokeColor={colors.primary}
                strokeWidth={4}
              />
            </MapView>
          </MapErrorBoundary>
        </View>

        {/* Live Distance & ETA Info Bar */}
        {ride.status === 'in_progress' && etaInfo && (
          <GlassCard style={styles.etaInfoBar}>
            <View style={styles.etaInfoRow}>
              <View style={styles.etaMetric}>
                <Feather name="map-pin" size={16} color={colors.primaryLight} />
                <Text style={styles.etaMetricVal}>{etaInfo.formattedDistance}</Text>
                <Text style={styles.etaMetricLabel}>Remaining</Text>
              </View>
              <View style={styles.etaDivider} />
              <View style={styles.etaMetric}>
                <Feather name="clock" size={16} color={colors.accent} />
                <Text style={styles.etaMetricVal}>{etaInfo.formattedEta}</Text>
                <Text style={styles.etaMetricLabel}>Est. Arrival</Text>
              </View>
            </View>
          </GlassCard>
        )}

        {/* Route Details Card */}
        <GlassCard style={styles.routeCard}>
          <View style={styles.routeRow}>
            <Feather name="map-pin" size={18} color={colors.accent} />
            <Text style={styles.locationLabel}>From: <Text style={styles.locationVal}>{typeof ride.from === 'object' ? ride.from.address : ride.from}</Text></Text>
          </View>
          <View style={styles.dashedLine} />
          <View style={styles.routeRow}>
            <Feather name="navigation" size={18} color={colors.primary} />
            <Text style={styles.locationLabel}>To: <Text style={styles.locationVal}>{typeof ride.to === 'object' ? ride.to.address : ride.to}</Text></Text>
          </View>
        </GlassCard>

        {/* Info Grid */}
        <View style={styles.grid}>
          <GlassCard style={styles.gridCell}>
            <Feather name="calendar" size={18} color={colors.primary} />
            <Text style={styles.gridLabel}>Date</Text>
            <Text style={styles.gridVal}>{new Date(ride.date).toLocaleDateString()}</Text>
          </GlassCard>

          <GlassCard style={styles.gridCell}>
            <Feather name="clock" size={18} color={colors.primary} />
            <Text style={styles.gridLabel}>Time</Text>
            <Text style={styles.gridVal}>{ride.time}</Text>
          </GlassCard>

          <GlassCard style={styles.gridCell}>
            <Feather name="users" size={18} color={colors.primary} />
            <Text style={styles.gridLabel}>Seats Left</Text>
            <SeatSegmentedIndicator total={ride.seats} available={ride.seatsAvailable} size="small" />
          </GlassCard>

          <GlassCard style={styles.gridCell}>
            <Feather name="dollar-sign" size={18} color={colors.primary} />
            <Text style={styles.gridLabel}>Fare per seat</Text>
            <Text style={styles.gridVal}>
              {dynamicPerPersonFare ? `PKR ${dynamicPerPersonFare}` : 'Free'}
            </Text>
            {ride.splitFare && <Text style={styles.splitFareBadge}>🤝 Split Fare</Text>}
          </GlassCard>
        </View>

        {/* Cost Splitting Explanation Banner */}
        {ride.splitFare && ride.fare && (
          <View style={styles.splitExplainer}>
            <Feather name="info" size={14} color={colors.primary} style={{ marginRight: 6 }} />
            <Text style={styles.splitExplainerText}>
              Total trip petrol cost is PKR {ride.fare}. Estimated share with {confirmedCount + 1} students is ~PKR {dynamicPerPersonFare} each.
            </Text>
          </View>
        )}

        {/* Driver Profile Card */}
        <Text style={styles.sectionTitle}>Driver & Vehicle</Text>
        <GlassCard style={styles.driverCard}>
          <TouchableOpacity 
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.base }}
            onPress={() => navigation.navigate('UserProfile', { id: ride.driver?._id })}
          >
            <View style={styles.avatarLarge}>
              <Text style={styles.avatarLetterLarge}>{ride.driver?.name?.charAt(0)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.driverName}>{ride.driver?.name}</Text>
              <Text style={styles.driverSub}>
                {ride.driver?.department} • ⭐ {ride.driver?.communityRating || '5.0'}
              </Text>
              {ride.driver?.noShowCount > 0 && (
                <Text style={styles.driverReliability}>
                  ⚠️ {ride.driver.noShowCount} missed pickups reported
                </Text>
              )}
            </View>
          </TouchableOpacity>
          {!isDriver && (
            <TouchableOpacity style={styles.chatBtn} onPress={() => handleInitiateChat()}>
              <Feather name="message-square" size={18} color={colors.primary} />
            </TouchableOpacity>
          )}
        </GlassCard>

        {/* Prominent Message Driver Button for Passengers */}
        {!isDriver && (
          <TouchableOpacity 
            style={styles.messageDriverBannerBtn} 
            onPress={() => handleInitiateChat()}
            activeOpacity={0.8}
          >
            <Feather name="message-circle" size={18} color={colors.primary} />
            <Text style={styles.messageDriverBannerText}>Message Driver Directly</Text>
          </TouchableOpacity>
        )}

        {/* Vehicle Details & Safety Card */}
        <GlassCard style={styles.vehicleCard}>
          <View style={styles.vehicleInfoRow}>
            <View style={styles.vehicleIconBadge}>
              <Feather name="truck" size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.vehicleTitle}>{ride.vehicleModel || 'Vehicle'} · {ride.vehicleColor || 'Color'}</Text>
              <Text style={styles.vehiclePlate}>Plate: {ride.plateNumber || 'N/A'}</Text>
            </View>
            {ride.genderPreference === 'same_gender_only' && (
              <View style={styles.sameGenderBadge}>
                <Feather name="shield" size={12} color="#C084FC" style={{ marginRight: 4 }} />
                <Text style={styles.sameGenderBadgeText}>Same Gender Only</Text>
              </View>
            )}
          </View>
        </GlassCard>

        {/* Driver Controls: Start Ride / Complete Ride */}
        {isDriver && ride.status !== 'completed' && ride.status !== 'cancelled' && (
          <View style={styles.driverLifecycleControls}>
            {ride.status === 'active' ? (
              <AnimatedButton
                title="Start Ride 🚗"
                onPress={() => handleRideStatusTransition('in_progress')}
                loading={actionLoading}
                variant="primary"
                style={styles.lifecycleBtn}
              />
            ) : ride.status === 'in_progress' ? (
              <AnimatedButton
                title="Complete Ride ✓"
                onPress={() => handleRideStatusTransition('completed')}
                loading={actionLoading}
                variant="success"
                style={styles.lifecycleBtn}
              />
            ) : null}
          </View>
        )}

        {/* Driver Request Dashboard */}
        {isDriver && (
          <View style={{ marginTop: spacing.xl }}>
            <View style={styles.requestHeaderRow}>
              <Text style={styles.sectionTitle}>Passenger Requests</Text>
              <Text style={styles.capacityCounter}>
                {pendingRequests.length} pending · {ride.seatsAvailable} seat{ride.seatsAvailable === 1 ? '' : 's'} left
              </Text>
            </View>

            {ride.passengers?.length === 0 ? (
              <Text style={styles.emptyText}>No requests submitted yet.</Text>
            ) : (
              ride.passengers.map((p, idx) => {
                const isAcceptDisabled = ride.seatsAvailable <= 0 && p.status === 'pending';

                return (
                  <Animated.View key={idx} entering={FadeInRight.delay(idx * 60)}>
                    <GlassCard style={styles.passengerCard}>
                      <TouchableOpacity 
                        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}
                        onPress={() => navigation.navigate('UserProfile', { id: p.user?._id })}
                      >
                        <View style={styles.avatarPlaceholder}>
                          <Text style={styles.avatarLetter}>{p.user?.name?.charAt(0)}</Text>
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.passengerName}>{p.user?.name}</Text>
                          <Text style={styles.passengerStatus}>
                            {p.status === 'confirmed' ? '✓ Confirmed Passenger' : `Status: ${p.status.toUpperCase()}`}
                          </Text>
                        </View>
                      </TouchableOpacity>
                      
                      {/* Driver message passenger button */}
                      <TouchableOpacity 
                        style={styles.passengerChatBtn}
                        onPress={() => handleInitiateChat(p.user)}
                      >
                        <Feather name="message-square" size={14} color={colors.primary} />
                      </TouchableOpacity>

                      {p.status === 'pending' ? (
                        <View style={styles.actionRow}>
                          <TouchableOpacity 
                            style={[
                              styles.actionBtn, 
                              styles.acceptBtn,
                              isAcceptDisabled && styles.actionBtnDisabled
                            ]}
                            disabled={isAcceptDisabled}
                            onPress={() => handleStatusUpdate(p.user?._id, 'confirmed')}
                          >
                            <Feather name="check" size={16} color="#FFFFFF" />
                          </TouchableOpacity>
                          <TouchableOpacity 
                            style={[styles.actionBtn, styles.rejectBtn]}
                            onPress={() => handleStatusUpdate(p.user?._id, 'rejected')}
                          >
                            <Feather name="x" size={16} color="#FFFFFF" />
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <Text style={[
                          styles.badgeStatusText,
                          p.status === 'confirmed' ? { color: colors.accent } : { color: colors.danger }
                        ]}>
                          {p.status.toUpperCase()}
                        </Text>
                      )}
                    </GlassCard>
                  </Animated.View>
                );
              })
            )}

            {/* Waitlist Section for Driver */}
            {ride.waitlist && ride.waitlist.length > 0 && (
              <View style={{ marginTop: spacing.md }}>
                <Text style={styles.waitlistHeader}>Waitlist ({ride.waitlist.length} waiting)</Text>
                {ride.waitlist.map((w, idx) => (
                  <View key={idx} style={styles.waitlistCard}>
                    <Text style={styles.waitlistName}>#{idx + 1} {w.user?.name || 'Student'}</Text>
                    <Text style={styles.waitlistSub}>Auto-promotes if a confirmed seat opens</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        {/* Non-driver Request & Waitlist Button */}
        {!isDriver && ride.status === 'active' && (
          <View style={{ marginTop: spacing.xxl, marginBottom: spacing.xl }}>
            {requestStatus === 'none' ? (
              ride.seatsAvailable === 0 ? (
                <AnimatedButton
                  title="Join Waitlist"
                  variant="purple"
                  loading={actionLoading}
                  onPress={handleJoinWaitlist}
                />
              ) : (
                <AnimatedButton
                  title="Request Ride Spot"
                  variant="primary"
                  loading={actionLoading}
                  onPress={handleRequestRide}
                />
              )
            ) : requestStatus === 'confirmed' ? (
              <GlassCard style={[styles.statusBanner, styles.statusBannerConfirmed]}>
                <Feather name="check-circle" size={20} color={colors.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.statusBannerText, { color: colors.accent }]}>Spot Confirmed 🎉</Text>
                  <Text style={styles.statusBannerSub}>You are a confirmed passenger on this ride.</Text>
                </View>
                <TouchableOpacity onPress={handleCancelMyRequest} style={styles.cancelSpotBtn}>
                  <Text style={styles.cancelSpotText}>Cancel</Text>
                </TouchableOpacity>
              </GlassCard>
            ) : requestStatus === 'waitlisted' ? (
              <GlassCard style={[styles.statusBanner, styles.statusBannerWaitlisted]}>
                <Feather name="clock" size={20} color="#C084FC" />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.statusBannerText, { color: '#C084FC' }]}>On Waitlist 📋</Text>
                  <Text style={styles.statusBannerSub}>You will be auto-promoted if a passenger cancels.</Text>
                </View>
                <TouchableOpacity onPress={handleCancelMyRequest} style={styles.cancelSpotBtn}>
                  <Text style={styles.cancelSpotText}>Leave</Text>
                </TouchableOpacity>
              </GlassCard>
            ) : (
              <GlassCard style={[styles.statusBanner, styles.statusBannerPending]}>
                <Feather name="hourglass" size={20} color={colors.warning} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.statusBannerText, { color: colors.warning }]}>Request Pending ⏳</Text>
                  <Text style={styles.statusBannerSub}>Waiting for driver confirmation.</Text>
                </View>
                <TouchableOpacity onPress={handleCancelMyRequest} style={styles.cancelSpotBtn}>
                  <Text style={styles.cancelSpotText}>Cancel</Text>
                </TouchableOpacity>
              </GlassCard>
            )}
          </View>
        )}

        {/* Rate Driver Button when completed */}
        {!isDriver && (ride.status === 'completed' || requestStatus === 'confirmed') && (
          <AnimatedButton
            title="Rate Driver ⭐"
            variant="outline"
            onPress={() => navigation.navigate('RateRidePartner', {
              rideId: id,
              targetUserId: (ride.driver?._id || ride.driver)?.toString()
            })}
            style={{ marginTop: spacing.md }}
          />
        )}
      </ScrollView>

      <Toast ref={toastRef} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', padding: spacing.base, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  headerTitle: { flex: 1, ...typography.h3, color: colors.text, fontWeight: '700', marginLeft: spacing.sm },
  moreBtn: { padding: spacing.xs },
  scrollContainer: { padding: spacing.xl },
  liveTrackingBanner: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(16, 185, 129, 0.15)', borderWidth: 1, borderColor: colors.accent, borderRadius: radii.md, padding: spacing.base, marginBottom: spacing.md },
  livePulseDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent, marginRight: spacing.sm },
  liveTrackingText: { ...typography.bodySmall, color: colors.accent, fontWeight: '700', flex: 1 },
  staleText: { fontSize: 10, color: colors.warning, fontWeight: '700' },
  completedBanner: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(16, 185, 129, 0.1)', padding: spacing.base, borderRadius: radii.md, marginBottom: spacing.md, borderWidth: 1, borderColor: 'rgba(16, 185, 129, 0.3)' },
  completedText: { ...typography.bodySmall, color: colors.accent, fontWeight: '600' },
  cancelledBanner: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(239, 68, 68, 0.1)', padding: spacing.base, borderRadius: radii.md, marginBottom: spacing.md, borderWidth: 1, borderColor: 'rgba(239, 68, 68, 0.3)' },
  cancelledText: { ...typography.bodySmall, color: colors.danger, fontWeight: '600' },
  detailMapCard: { height: 210, borderRadius: radii.lg, overflow: 'hidden', marginBottom: spacing.sm, borderWidth: 1, borderColor: colors.border },
  detailMap: { ...StyleSheet.absoluteFillObject },
  markerBubble: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', elevation: 3 },
  movingCarPin: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#2563EB', alignItems: 'center', justifyContent: 'center', borderWidth: 2.5, borderColor: '#FFFFFF', elevation: 6 },
  etaInfoBar: { borderRadius: radii.lg, padding: spacing.base, marginBottom: spacing.base, backgroundColor: 'rgba(30, 41, 59, 0.85)' },
  etaInfoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  etaMetric: { alignItems: 'center', gap: 2 },
  etaMetricVal: { ...typography.h3, color: colors.text, fontWeight: '700' },
  etaMetricLabel: { ...typography.caption, color: colors.textSecondary },
  etaDivider: { width: 1, height: 30, backgroundColor: colors.border },
  routeCard: { borderRadius: radii.lg, padding: spacing.xl, marginBottom: spacing.base },
  routeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  locationLabel: { ...typography.body, color: colors.textSecondary },
  locationVal: { fontWeight: '700', color: colors.text },
  dashedLine: { height: 20, width: 2, borderStyle: 'dashed', borderWidth: 1, borderColor: colors.border, marginLeft: 9, marginVertical: 4 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.base, marginBottom: spacing.base },
  gridCell: { width: '47%', borderRadius: radii.md, padding: spacing.base, alignItems: 'center', gap: 4 },
  gridLabel: { ...typography.caption, color: colors.textSecondary },
  gridVal: { ...typography.bodyLarge, fontWeight: '700', color: colors.text },
  splitFareBadge: { fontSize: 10, color: colors.accent, fontWeight: '700' },
  splitExplainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(99, 102, 241, 0.1)', padding: spacing.sm, borderRadius: radii.md, borderWidth: 1, borderColor: 'rgba(99, 102, 241, 0.2)', marginBottom: spacing.base },
  splitExplainerText: { ...typography.caption, color: colors.primaryLight, flex: 1 },
  sectionTitle: { ...typography.h3, color: colors.text, fontWeight: '700', marginBottom: spacing.sm },
  driverCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.base, padding: spacing.base, borderRadius: radii.lg, marginBottom: spacing.xs },
  avatarLarge: { width: 48, height: 48, borderRadius: radii.full, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  avatarLetterLarge: { ...typography.h2, color: colors.primary, fontWeight: '700' },
  driverName: { ...typography.bodyLarge, fontWeight: '700', color: colors.text },
  driverSub: { ...typography.bodySmall, color: colors.textSecondary },
  driverReliability: { fontSize: 11, color: colors.warning, marginTop: 2 },
  vehicleCard: { borderRadius: radii.md, padding: spacing.base, marginBottom: spacing.base, backgroundColor: 'rgba(30, 41, 59, 0.5)' },
  vehicleInfoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.base },
  vehicleIconBadge: { width: 36, height: 36, borderRadius: radii.sm, backgroundColor: colors.primary + '15', alignItems: 'center', justifyContent: 'center' },
  vehicleTitle: { ...typography.body, fontWeight: '700', color: colors.text },
  vehiclePlate: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  sameGenderBadge: { flexDirection: 'row', alignItems: 'center', paddingVertical: 4, paddingHorizontal: 8, borderRadius: radii.full, backgroundColor: 'rgba(192, 132, 252, 0.15)', borderWidth: 1, borderColor: '#C084FC' },
  sameGenderBadgeText: { fontSize: 10, color: '#C084FC', fontWeight: '700' },
  chatBtn: { width: 40, height: 40, borderRadius: radii.full, borderWidth: 1.5, borderColor: colors.primary, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(99, 102, 241, 0.1)' },
  messageDriverBannerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.base,
    backgroundColor: 'rgba(99, 102, 241, 0.12)',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: 'rgba(99, 102, 241, 0.3)',
    marginBottom: spacing.base,
  },
  messageDriverBannerText: {
    ...typography.bodySmall,
    color: colors.primary,
    fontWeight: '700',
  },
  passengerChatBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(99, 102, 241, 0.1)',
    marginRight: spacing.xs,
  },
  driverLifecycleControls: { marginTop: spacing.sm, marginBottom: spacing.base },
  lifecycleBtn: { width: '100%' },
  requestHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.xs },
  capacityCounter: { ...typography.caption, color: colors.textSecondary, fontWeight: '600' },
  passengerCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.base, padding: spacing.base, borderRadius: radii.md, marginBottom: spacing.sm },
  avatarPlaceholder: { width: 36, height: 36, borderRadius: radii.full, backgroundColor: colors.backgroundAlt, alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { ...typography.body, fontWeight: '700', color: colors.textSecondary },
  passengerName: { ...typography.body, fontWeight: '700', color: colors.text },
  passengerStatus: { ...typography.bodySmall, color: colors.textSecondary },
  actionRow: { flexDirection: 'row', gap: spacing.sm },
  actionBtn: { width: 32, height: 32, borderRadius: radii.sm, alignItems: 'center', justifyContent: 'center' },
  actionBtnDisabled: { opacity: 0.35 },
  acceptBtn: { backgroundColor: colors.accent },
  rejectBtn: { backgroundColor: colors.danger },
  badgeStatusText: { ...typography.bodySmall, fontWeight: '800' },
  waitlistHeader: { ...typography.caption, color: colors.textSecondary, fontWeight: '700', marginBottom: 4 },
  waitlistCard: { padding: spacing.sm, borderRadius: radii.sm, backgroundColor: 'rgba(192, 132, 252, 0.08)', borderWidth: 1, borderColor: 'rgba(192, 132, 252, 0.2)', marginBottom: 4 },
  waitlistName: { ...typography.bodySmall, fontWeight: '700', color: '#C084FC' },
  waitlistSub: { fontSize: 11, color: colors.textTertiary },
  statusBanner: { flexDirection: 'row', alignItems: 'center', padding: spacing.base, borderRadius: radii.md, gap: spacing.sm },
  statusBannerConfirmed: { borderColor: colors.accent },
  statusBannerPending: { borderColor: colors.warning },
  statusBannerWaitlisted: { borderColor: '#C084FC' },
  statusBannerText: { ...typography.bodyLarge, fontWeight: '700' },
  statusBannerSub: { ...typography.caption, color: colors.textSecondary },
  cancelSpotBtn: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: radii.sm, backgroundColor: 'rgba(239, 68, 68, 0.15)', borderWidth: 1, borderColor: colors.danger },
  cancelSpotText: { ...typography.caption, color: colors.danger, fontWeight: '700' },
  emptyText: { ...typography.body, color: colors.textTertiary, textAlign: 'center', paddingVertical: spacing.base },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center' }
});
