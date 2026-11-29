import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Alert
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInRight } from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import { colors, typography, spacing, radii, shadows } from '../../theme';
import api from '../../utils/api';
import SkeletonShimmer from '../../components/animated/SkeletonShimmer';
import Toast from '../../components/animated/Toast';
import GlassCard from '../../components/glass/GlassCard';
import RoutePreviewBadge from '../../components/rides/RoutePreviewBadge';
import SeatSegmentedIndicator from '../../components/rides/SeatSegmentedIndicator';

export default function MyRidesScreen({ navigation }) {
  const toastRef = useRef(null);
  const [activeTab, setActiveTab] = useState('Driver'); // 'Driver' | 'Passenger'
  const [postedRides, setPostedRides] = useState([]);
  const [requestedRides, setRequestedRides] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchMyRidesData = async () => {
    setLoading(true);
    try {
      if (activeTab === 'Driver') {
        const response = await api.get('/rides/my/posted');
        const data = response.data;
        setPostedRides(Array.isArray(data) ? data : (Array.isArray(data?.rides) ? data.rides : []));
      } else {
        const response = await api.get('/rides/my/requested');
        const data = response.data;
        setRequestedRides(Array.isArray(data) ? data : (Array.isArray(data?.requests) ? data.requests : []));
      }
    } catch (e) {
      console.error(e);
      toastRef.current?.show('Failed to fetch details', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMyRidesData();
  }, [activeTab]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchMyRidesData();
    setRefreshing(false);
  };

  const handleCancelSeries = (recurringGroupId) => {
    Alert.alert(
      'Cancel Entire Recurring Series?',
      'This will cancel all upcoming occurrences in this series and notify all passengers.',
      [
        { text: 'Keep Series', style: 'cancel' },
        {
          text: 'Cancel All Future',
          style: 'destructive',
          onPress: async () => {
            try {
              const res = await api.delete(`/rides/series/${recurringGroupId}`);
              toastRef.current?.show(res.data.message || 'Recurring series cancelled', 'success');
              await fetchMyRidesData();
            } catch (err) {
              const msg = err.response?.data?.error || 'Failed to cancel series';
              toastRef.current?.show(msg, 'error');
            }
          }
        }
      ]
    );
  };

  const renderStatusBadge = (status) => {
    switch (status) {
      case 'in_progress':
        return <Text style={[styles.statusBadge, styles.statusInProgress]}>🚗 IN PROGRESS</Text>;
      case 'completed':
        return <Text style={[styles.statusBadge, styles.statusCompleted]}>✓ COMPLETED</Text>;
      case 'cancelled':
        return <Text style={[styles.statusBadge, styles.statusCancelled]}>CANCELLED</Text>;
      case 'confirmed':
        return <Text style={[styles.statusBadge, styles.statusConfirmed]}>✓ CONFIRMED</Text>;
      case 'waitlisted':
        return <Text style={[styles.statusBadge, styles.statusWaitlisted]}>📋 WAITLISTED</Text>;
      case 'pending':
        return <Text style={[styles.statusBadge, styles.statusPending]}>⏳ PENDING</Text>;
      case 'rejected':
        return <Text style={[styles.statusBadge, styles.statusCancelled]}>DECLINED</Text>;
      case 'active':
      default:
        return <Text style={[styles.statusBadge, styles.statusActive]}>ACTIVE</Text>;
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: spacing.xs }}>
          <Feather name="arrow-left" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>My Rides</Text>
      </View>

      {/* Tabs */}
      <View style={styles.tabContainer}>
        <TouchableOpacity 
          style={[styles.tab, activeTab === 'Driver' && styles.tabActive]}
          onPress={() => setActiveTab('Driver')}
        >
          <Text style={[styles.tabText, activeTab === 'Driver' && styles.tabTextActive]}>As Driver</Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={[styles.tab, activeTab === 'Passenger' && styles.tabActive]}
          onPress={() => setActiveTab('Passenger')}
        >
          <Text style={[styles.tabText, activeTab === 'Passenger' && styles.tabTextActive]}>As Passenger</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.skeletonList}>
          <SkeletonShimmer height={120} style={styles.skeletonCard} />
          <SkeletonShimmer height={120} style={styles.skeletonCard} />
          <SkeletonShimmer height={120} style={styles.skeletonCard} />
        </View>
      ) : activeTab === 'Driver' ? (
        postedRides.length === 0 ? (
          <View style={styles.empty}>
            <Feather name="navigation" size={56} color={colors.textTertiary} />
            <Text style={styles.emptyTitle}>No Rides Posted</Text>
            <Text style={styles.emptyText}>You haven't offered any campus rides yet.</Text>
            <TouchableOpacity 
              style={styles.postRideBtn}
              onPress={() => navigation.navigate('PostRide')}
            >
              <Text style={styles.postRideBtnText}>Offer a Ride</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={postedRides}
            keyExtractor={(item) => item._id}
            contentContainerStyle={styles.listContent}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.primary} />}
            renderItem={({ item, index }) => (
              <Animated.View entering={FadeInRight.delay(index * 50)}>
                <TouchableOpacity 
                  activeOpacity={0.9}
                  onPress={() => navigation.navigate('RideDetail', { id: item._id })}
                >
                  <GlassCard style={styles.rideCard}>
                    <View style={styles.cardTopRow}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={styles.timeText}>
                          {new Date(item.date).toLocaleDateString()} @ {item.time}
                        </Text>
                        {item.recurringGroupId && (
                          <View style={styles.recurringPill}>
                            <Text style={styles.recurringPillText}>🔁 Recurring</Text>
                          </View>
                        )}
                      </View>
                      {renderStatusBadge(item.status)}
                    </View>

                    <RoutePreviewBadge from={item.from} to={item.to} />

                    <View style={styles.cardBottomRow}>
                      <SeatSegmentedIndicator total={item.seats} available={item.seatsAvailable} size="small" />
                      <Text style={styles.requestCountText}>
                        {item.passengers?.filter(p => p.status === 'pending').length || 0} pending request{item.passengers?.filter(p => p.status === 'pending').length === 1 ? '' : 's'}
                      </Text>
                    </View>

                    {/* Manage recurring series action */}
                    {item.recurringGroupId && item.status === 'active' && (
                      <TouchableOpacity
                        style={styles.manageSeriesBtn}
                        onPress={() => handleCancelSeries(item.recurringGroupId)}
                      >
                        <Feather name="trash-2" size={13} color={colors.danger} style={{ marginRight: 4 }} />
                        <Text style={styles.manageSeriesText}>Cancel Future Occurrences</Text>
                      </TouchableOpacity>
                    )}
                  </GlassCard>
                </TouchableOpacity>
              </Animated.View>
            )}
          />
        )
      ) : (
        requestedRides.length === 0 ? (
          <View style={styles.empty}>
            <Feather name="users" size={56} color={colors.textTertiary} />
            <Text style={styles.emptyTitle}>No Requested Rides</Text>
            <Text style={styles.emptyText}>You haven't requested or joined any rides yet.</Text>
            <TouchableOpacity 
              style={styles.postRideBtn}
              onPress={() => navigation.navigate('RidesHome')}
            >
              <Text style={styles.postRideBtnText}>Find a Ride</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={requestedRides}
            keyExtractor={(item) => item._id}
            contentContainerStyle={styles.listContent}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.primary} />}
            renderItem={({ item, index }) => {
              const ride = item.ride;
              if (!ride) return null;
              return (
                <Animated.View entering={FadeInRight.delay(index * 50)}>
                  <TouchableOpacity 
                    activeOpacity={0.9}
                    onPress={() => navigation.navigate('RideDetail', { id: ride._id })}
                  >
                    <GlassCard style={styles.rideCard}>
                      <View style={styles.cardTopRow}>
                        <Text style={styles.timeText}>
                          {new Date(ride.date).toLocaleDateString()} @ {ride.time}
                        </Text>
                        {renderStatusBadge(item.status)}
                      </View>

                      <RoutePreviewBadge from={ride.from} to={ride.to} />

                      <View style={styles.cardBottomRow}>
                        <Text style={styles.driverInfoText}>
                          Driver: <Text style={{ color: colors.text, fontWeight: '700' }}>{ride.driver?.name || 'Student'}</Text>
                        </Text>
                        <Text style={styles.fareText}>
                          {ride.fare ? `PKR ${ride.fare}` : 'Free'}
                        </Text>
                      </View>
                      
                      {ride.status === 'completed' && item.status === 'confirmed' && (
                        <TouchableOpacity 
                          style={styles.rateBtn}
                          onPress={() => navigation.navigate('RateRidePartner', {
                            rideId: ride._id,
                            targetUserId: ride.driver?._id
                          })}
                        >
                          <Feather name="star" size={14} color={colors.warning} style={{ marginRight: 4 }} />
                          <Text style={styles.rateBtnText}>Rate Driver</Text>
                        </TouchableOpacity>
                      )}
                    </GlassCard>
                  </TouchableOpacity>
                </Animated.View>
              );
            }}
          />
        )
      )}

      <Toast ref={toastRef} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', padding: spacing.base, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  headerTitle: { flex: 1, ...typography.h3, color: colors.text, fontWeight: '700', marginLeft: spacing.sm },
  tabContainer: { flexDirection: 'row', backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  tab: { flex: 1, alignItems: 'center', paddingVertical: spacing.md, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: colors.primary },
  tabText: { ...typography.body, color: colors.textSecondary, fontWeight: '600' },
  tabTextActive: { color: colors.primary, fontWeight: '700' },
  skeletonList: { padding: spacing.xl, gap: spacing.base },
  skeletonCard: { borderRadius: radii.md },
  listContent: { padding: spacing.xl, gap: spacing.base },
  rideCard: { borderRadius: radii.lg, padding: spacing.base, marginVertical: 2 },
  cardTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.xs },
  timeText: { ...typography.bodySmall, color: colors.textSecondary, fontWeight: '600' },
  recurringPill: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: radii.full, backgroundColor: 'rgba(192, 132, 252, 0.15)', borderWidth: 1, borderColor: '#C084FC' },
  recurringPillText: { fontSize: 10, color: '#C084FC', fontWeight: '700' },
  statusBadge: { fontSize: 10, paddingVertical: 2, paddingHorizontal: 7, borderRadius: radii.full, fontWeight: '800', overflow: 'hidden' },
  statusActive: { backgroundColor: 'rgba(99, 102, 241, 0.15)', color: colors.primaryLight },
  statusInProgress: { backgroundColor: 'rgba(16, 185, 129, 0.2)', color: colors.accent },
  statusCompleted: { backgroundColor: 'rgba(16, 185, 129, 0.15)', color: colors.accent },
  statusCancelled: { backgroundColor: 'rgba(239, 68, 68, 0.15)', color: colors.danger },
  statusConfirmed: { backgroundColor: 'rgba(16, 185, 129, 0.2)', color: colors.accent },
  statusPending: { backgroundColor: 'rgba(245, 158, 11, 0.15)', color: colors.warning },
  statusWaitlisted: { backgroundColor: 'rgba(192, 132, 252, 0.2)', color: '#C084FC' },
  cardBottomRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.xs },
  requestCountText: { ...typography.caption, color: colors.textTertiary },
  driverInfoText: { ...typography.caption, color: colors.textSecondary },
  fareText: { ...typography.caption, color: colors.primaryLight, fontWeight: '700' },
  manageSeriesBtn: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm, paddingTop: spacing.xs, borderTopWidth: 1, borderTopColor: colors.border },
  manageSeriesText: { ...typography.caption, color: colors.danger, fontWeight: '700' },
  rateBtn: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', marginTop: spacing.sm, paddingVertical: 4, paddingHorizontal: spacing.sm, borderWidth: 1, borderColor: colors.warning, borderRadius: radii.sm, backgroundColor: 'rgba(245, 158, 11, 0.1)' },
  rateBtnText: { ...typography.caption, color: colors.warning, fontWeight: '700' },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xxxl, marginTop: 40 },
  emptyTitle: { ...typography.h2, color: colors.text, marginTop: spacing.base },
  emptyText: { ...typography.body, color: colors.textSecondary, marginTop: spacing.xs, textAlign: 'center', marginBottom: spacing.xl },
  postRideBtn: { paddingVertical: spacing.sm, paddingHorizontal: spacing.xl, borderRadius: radii.md, backgroundColor: colors.primary },
  postRideBtnText: { ...typography.body, color: '#FFF', fontWeight: '700' }
});
