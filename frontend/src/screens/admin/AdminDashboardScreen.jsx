import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  RefreshControl,
  Alert
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { colors, spacing, typography, radii, shadows, getTheme } from '../../theme';
import api from '../../utils/api';
import { useAuthStore } from '../../store/authStore';
import { useSocket } from '../../context/SocketContext';

export default function AdminDashboardScreen({ navigation }) {
  const { user, isDark } = useAuthStore();
  const theme = getTheme(isDark);
  const activeColors = theme.colors;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState(null);
  const [hasEmergency, setHasEmergency] = useState(false);

  const socketContext = useSocket();

  // Gate Check
  useEffect(() => {
    if (!user || user.role !== 'admin') {
      Alert.alert('Access Denied', 'Only administrators can access the admin panel.', [
        { text: 'OK', onPress: () => navigation.navigate('Home') }
      ]);
    }
  }, [user]);

  const fetchStats = async (fresh = false) => {
    try {
      const res = await api.get(`/admin/stats${fresh ? '?fresh=true' : ''}`);
      setStats(res.data);
    } catch (err) {
      console.error('Error fetching admin stats:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const checkEmergencyReports = async () => {
    try {
      const res = await api.get('/admin/reports?status=pending');
      const reports = res.data.reports || [];
      const hasUnackedEmerg = reports.some(r => 
        (r.priority === 'emergency' || r.type === 'safety_emergency') && !r.acknowledgedBy
      );
      setHasEmergency(hasUnackedEmerg);
    } catch (err) {
      // ignore
    }
  };

  useEffect(() => {
    fetchStats();
    checkEmergencyReports();
  }, []);

  // Real-time socket events for admin panel live updates
  useEffect(() => {
    if (!socketContext) return;

    if (socketContext.joinRoom) {
      socketContext.joinRoom('admin:alerts');
    }

    const handleStatsUpdated = () => {
      fetchStats(true);
      checkEmergencyReports();
    };

    const handleEmergencyAlert = (data) => {
      setHasEmergency(true);
      fetchStats(true);
    };

    const handleEmergencyAck = () => {
      checkEmergencyReports();
    };

    if (socketContext.on) {
      socketContext.on('admin:stats_updated', handleStatsUpdated);
      socketContext.on('admin:safety_emergency', handleEmergencyAlert);
      socketContext.on('admin:emergency_acknowledged', handleEmergencyAck);
    }

    return () => {
      if (socketContext.off) {
        socketContext.off('admin:stats_updated', handleStatsUpdated);
        socketContext.off('admin:safety_emergency', handleEmergencyAlert);
        socketContext.off('admin:emergency_acknowledged', handleEmergencyAck);
      }
      if (socketContext.leaveRoom) {
        socketContext.leaveRoom('admin:alerts');
      }
    };
  }, [socketContext]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchStats(true);
    checkEmergencyReports();
  };

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: activeColors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const chartData = stats?.registrationLineChart || [0, 0, 0, 0, 0, 0, 0];
  const maxVal = Math.max(...chartData, 1);

  // Render JS-only custom SVG chart
  const renderSVGLineChart = () => {
    return (
      <View style={[styles.chartWrapper, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}>
        <Text style={[styles.chartTitle, { color: activeColors.text }]}>7-Day User Registrations</Text>
        <View style={styles.chartContainer}>
          {chartData.map((val, idx) => {
            const pct = (val / maxVal) * 100;
            return (
              <View key={idx} style={styles.barColumn}>
                <Text style={styles.barValue}>{val}</Text>
                <View style={styles.barTrack}>
                  <View style={[styles.barFill, { height: `${pct}%` }]} />
                </View>
                <Text style={styles.barLabel}>Day {idx + 1}</Text>
              </View>
            );
          })}
        </View>
      </View>
    );
  };

  // Render Horizontal Bar Chart for Listings by Module
  const renderHorizontalBarChart = () => {
    const listData = stats?.listingsByModule || { rides: 0, hostels: 0, books: 0, tech: 0 };
    const items = [
      { key: 'Rides', val: listData.rides, color: '#3B82F6' },
      { key: 'Hostels', val: listData.hostels, color: '#10B981' },
      { key: 'Books', val: listData.books, color: '#F59E0B' },
      { key: 'Tech', val: listData.tech, color: '#EC4899' }
    ];
    const maxValList = Math.max(...items.map(i => i.val), 1);

    return (
      <View style={[styles.chartWrapper, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}>
        <Text style={[styles.chartTitle, { color: activeColors.text }]}>Active Listings Distribution</Text>
        <View style={styles.horizontalChart}>
          {items.map((item, idx) => {
            const pct = (item.val / maxValList) * 100;
            return (
              <View key={idx} style={styles.horizontalRow}>
                <Text style={styles.hLabel}>{item.key}</Text>
                <View style={styles.hBarContainer}>
                  <View style={[styles.hBarFill, { width: `${pct}%`, backgroundColor: item.color }]} />
                </View>
                <Text style={styles.hValue}>{item.val}</Text>
              </View>
            );
          })}
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: activeColors.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: activeColors.surface, borderBottomColor: activeColors.border }]}>
        <TouchableOpacity onPress={() => navigation.navigate('Home')} style={styles.backBtn}>
          <Feather name="arrow-left" size={24} color={activeColors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: activeColors.text }]}>Admin Panel</Text>
        <TouchableOpacity onPress={() => onRefresh()} style={styles.backBtn}>
          <Feather name="refresh-cw" size={18} color={activeColors.textSecondary} />
        </TouchableOpacity>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Emergency Alert Banner */}
        {hasEmergency && (
          <TouchableOpacity
            style={styles.emergencyBanner}
            onPress={() => navigation.navigate('Reports')}
          >
            <Feather name="alert-triangle" size={20} color="#FFFFFF" />
            <View style={{ flex: 1 }}>
              <Text style={styles.emergencyTitle}>🚨 CRITICAL SOS ALERT ACTIVE</Text>
              <Text style={styles.emergencySub}>An in-ride emergency requires immediate review & acknowledgment.</Text>
            </View>
            <Feather name="chevron-right" size={20} color="#FFFFFF" />
          </TouchableOpacity>
        )}

        {/* Stats Grid 2x2 */}
        {stats && (
          <View style={styles.statsGrid}>
            <View style={[styles.statsCard, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}>
              <Feather name="users" size={20} color={colors.primary} />
              <Text style={[styles.statsNumber, { color: activeColors.text }]}>{stats.totalUsers}</Text>
              <Text style={styles.statsLabel}>Total Users</Text>
              <Text style={styles.statsSub}>+{stats.usersThisWeek} this week</Text>
            </View>
            <View style={[styles.statsCard, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}>
              <Feather name="package" size={20} color={colors.accent} />
              <Text style={[styles.statsNumber, { color: activeColors.text }]}>{stats.activeListings}</Text>
              <Text style={styles.statsLabel}>Active Listings</Text>
              <Text style={styles.statsSub}>All verified modules</Text>
            </View>
            <View style={[styles.statsCard, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}>
              <Feather name="layers" size={20} color={colors.warning} />
              <Text style={[styles.statsNumber, { color: activeColors.text }]}>{stats.pendingReviews}</Text>
              <Text style={styles.statsLabel}>Pending Hostels</Text>
              <Text style={styles.statsSub}>Reviews awaiting approval</Text>
            </View>
            <View style={[styles.statsCard, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}>
              <Feather name="alert-triangle" size={20} color={colors.danger} />
              <Text style={[styles.statsNumber, { color: activeColors.text }]}>{stats.openReports}</Text>
              <Text style={styles.statsLabel}>Open Reports</Text>
              <Text style={styles.statsSub}>Action required</Text>
            </View>
          </View>
        )}

        {/* Custom Charts */}
        {renderSVGLineChart()}
        {renderHorizontalBarChart()}

        {/* Quick Actions Grid */}
        <Text style={[styles.sectionTitle, { color: activeColors.text }]}>Moderation & Control</Text>
        <View style={styles.actionsGrid}>
          {/* Hostel Approvals */}
          <TouchableOpacity 
            style={[styles.actionCard, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}
            onPress={() => navigation.navigate('ListingModeration')}
          >
            <View style={[styles.actionIconBg, { backgroundColor: colors.accent + '15' }]}>
              <Feather name="check-square" size={22} color={colors.accent} />
            </View>
            <Text style={[styles.actionTitle, { color: activeColors.text }]}>Listings</Text>
            {stats?.pendingReviews > 0 && (
              <View style={[styles.badge, { backgroundColor: colors.warning }]}>
                <Text style={styles.badgeText}>{stats.pendingReviews}</Text>
              </View>
            )}
          </TouchableOpacity>

          {/* Reports Review */}
          <TouchableOpacity 
            style={[styles.actionCard, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}
            onPress={() => navigation.navigate('Reports')}
          >
            <View style={[styles.actionIconBg, { backgroundColor: colors.danger + '15' }]}>
              <Feather name="flag" size={22} color={colors.danger} />
            </View>
            <Text style={[styles.actionTitle, { color: activeColors.text }]}>Reports</Text>
            {stats?.openReports > 0 && (
              <View style={[styles.badge, { backgroundColor: colors.danger }]}>
                <Text style={styles.badgeText}>{stats.openReports}</Text>
              </View>
            )}
          </TouchableOpacity>

          {/* User Manager */}
          <TouchableOpacity 
            style={[styles.actionCard, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}
            onPress={() => navigation.navigate('UserManagement')}
          >
            <View style={[styles.actionIconBg, { backgroundColor: colors.primary + '15' }]}>
              <Feather name="users" size={22} color={colors.primary} />
            </View>
            <Text style={[styles.actionTitle, { color: activeColors.text }]}>User Manager</Text>
          </TouchableOpacity>

          {/* Academic Hub */}
          <TouchableOpacity 
            style={[styles.actionCard, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}
            onPress={() => navigation.navigate('AcademicModeration')}
          >
            <View style={[styles.actionIconBg, { backgroundColor: colors.warning + '15' }]}>
              <Feather name="award" size={22} color={colors.warning} />
            </View>
            <Text style={[styles.actionTitle, { color: activeColors.text }]}>Academic Hub</Text>
          </TouchableOpacity>

          {/* Platform Announcements */}
          <TouchableOpacity 
            style={[styles.actionCard, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}
            onPress={() => navigation.navigate('Announcements')}
          >
            <View style={[styles.actionIconBg, { backgroundColor: '#8B5CF618' }]}>
              <Feather name="radio" size={22} color="#8B5CF6" />
            </View>
            <Text style={[styles.actionTitle, { color: activeColors.text }]}>Announcements</Text>
          </TouchableOpacity>

          {/* Activity Log */}
          <TouchableOpacity 
            style={[styles.actionCard, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}
            onPress={() => navigation.navigate('ActivityLog')}
          >
            <View style={[styles.actionIconBg, { backgroundColor: '#0EA5E918' }]}>
              <Feather name="file-text" size={22} color="#0EA5E9" />
            </View>
            <Text style={[styles.actionTitle, { color: activeColors.text }]}>Activity Log</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.base,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backBtn: { padding: spacing.xs },
  headerTitle: { ...typography.h3, fontWeight: '700' },
  scrollContent: { padding: spacing.base, paddingBottom: 40 },
  emergencyBanner: {
    backgroundColor: '#DC2626',
    borderRadius: radii.md,
    padding: spacing.base,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginBottom: spacing.base,
    ...shadows.md,
  },
  emergencyTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  emergencySub: {
    fontSize: 11,
    color: '#FEE2E2',
    marginTop: 2,
  },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.base },
  statsCard: {
    width: '48%',
    padding: spacing.base,
    borderRadius: radii.md,
    borderWidth: 1,
    ...shadows.sm,
    gap: spacing.xs
  },
  statsNumber: { ...typography.h2, fontWeight: '700' },
  statsLabel: { ...typography.body, color: colors.textSecondary, fontWeight: '600', fontSize: 13 },
  statsSub: { ...typography.caption, color: colors.textTertiary, fontSize: 11 },
  chartWrapper: {
    padding: spacing.base,
    borderRadius: radii.md,
    borderWidth: 1,
    marginBottom: spacing.base,
    ...shadows.sm
  },
  chartTitle: { ...typography.body, fontWeight: '700', marginBottom: spacing.base },
  chartContainer: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-end', height: 120, paddingTop: 10 },
  barColumn: { alignItems: 'center', width: 40 },
  barValue: { ...typography.caption, fontWeight: '600', color: colors.textSecondary, marginBottom: 2 },
  barTrack: { width: 12, height: 75, backgroundColor: colors.border, borderRadius: radii.full, justifyContent: 'flex-end' },
  barFill: { width: '100%', backgroundColor: colors.primary, borderRadius: radii.full },
  barLabel: { fontSize: 8, color: colors.textTertiary, marginTop: 4 },
  horizontalChart: { gap: spacing.sm },
  horizontalRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  hLabel: { width: 60, ...typography.caption, color: colors.textSecondary, fontWeight: '600' },
  hBarContainer: { flex: 1, height: 12, backgroundColor: colors.border, borderRadius: radii.full },
  hBarFill: { height: '100%', borderRadius: radii.full },
  hValue: { width: 24, ...typography.caption, color: colors.text, fontWeight: '700', textAlign: 'right' },
  sectionTitle: { ...typography.h4, fontWeight: '700', marginTop: spacing.sm, marginBottom: spacing.sm },
  actionsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  actionCard: {
    width: '31%',
    padding: spacing.base,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    position: 'relative',
    gap: spacing.xs,
    ...shadows.sm
  },
  actionIconBg: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center'
  },
  actionTitle: { fontSize: 12, fontWeight: '700', textAlign: 'center' },
  badge: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: colors.warning,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: radii.full
  },
  badgeText: { fontSize: 9, fontWeight: '800', color: '#fff' }
});
