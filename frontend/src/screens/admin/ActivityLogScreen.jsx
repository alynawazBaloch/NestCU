import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  RefreshControl,
  ScrollView
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { colors, spacing, typography, radii, shadows, getTheme } from '../../theme';
import api from '../../utils/api';
import { useAuthStore } from '../../store/authStore';
import AdminEmptyState from '../../components/admin/AdminEmptyState';

const ACTION_FILTERS = [
  { id: '', label: 'All Actions' },
  { id: 'approve_hostel', label: 'Approve Hostel' },
  { id: 'reject_hostel', label: 'Reject Hostel' },
  { id: 'request_changes_hostel', label: 'Changes Req.' },
  { id: 'bulk_approve_hostels', label: 'Bulk Approve' },
  { id: 'suspend_user', label: 'Suspend User' },
  { id: 'ban_user', label: 'Ban User' },
  { id: 'reinstate_user', label: 'Reinstate' },
  { id: 'warn_user', label: 'Warn User' },
  { id: 'resolve_report', label: 'Resolve Report' },
  { id: 'dismiss_report', label: 'Dismiss Report' },
  { id: 'acknowledge_emergency', label: 'Acknowledge SOS' },
  { id: 'announcement', label: 'Announcement' },
  { id: 'remove_content', label: 'Remove Content' },
  { id: 'change_role', label: 'Role Change' },
  { id: 'toggle_exam_week', label: 'Exam Week' }
];

export default function ActivityLogScreen({ navigation }) {
  const { isDark } = useAuthStore();
  const theme = getTheme(isDark);
  const activeColors = theme.colors;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [logs, setLogs] = useState([]);
  const [actionFilter, setActionFilter] = useState('');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchLogs = async (pageNum = 1, append = false) => {
    try {
      const url = `/admin/audit-log?page=${pageNum}&limit=20${actionFilter ? `&action=${actionFilter}` : ''}`;
      const res = await api.get(url);
      const newLogs = res.data.logs || [];
      if (append) {
        setLogs(prev => [...prev, ...newLogs]);
      } else {
        setLogs(newLogs);
      }
      setPage(res.data.page || 1);
      setTotalPages(res.data.totalPages || 1);
    } catch (err) {
      console.error('Error fetching audit logs:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    fetchLogs(1, false);
  }, [actionFilter]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchLogs(1, false);
  };

  const handleLoadMore = () => {
    if (!loadingMore && page < totalPages) {
      setLoadingMore(true);
      fetchLogs(page + 1, true);
    }
  };

  const getActionColor = (action) => {
    if (action.includes('approve') || action.includes('reinstate')) return colors.accent;
    if (action.includes('ban') || action.includes('reject') || action.includes('remove')) return colors.danger;
    if (action.includes('suspend') || action.includes('warn') || action.includes('changes')) return colors.warning;
    if (action.includes('emergency') || action.includes('announcement')) return '#8B5CF6';
    return colors.primary;
  };

  const formatActionTitle = (action) => {
    return action.replace(/_/g, ' ').toUpperCase();
  };

  const renderLogCard = ({ item }) => {
    const actionColor = getActionColor(item.action);
    const dateStr = new Date(item.createdAt).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    return (
      <View style={[styles.card, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}>
        <View style={styles.cardHeader}>
          <View style={[styles.actionBadge, { backgroundColor: actionColor + '18' }]}>
            <Text style={[styles.actionBadgeText, { color: actionColor }]}>
              {formatActionTitle(item.action)}
            </Text>
          </View>
          <Text style={styles.dateText}>{dateStr}</Text>
        </View>

        <View style={styles.detailsRow}>
          <Text style={styles.detailLabel}>Target: </Text>
          <Text style={styles.detailValue}>
            {item.targetType} {item.targetId ? `(#${String(item.targetId).slice(-6)})` : ''}
          </Text>
        </View>

        {item.reason ? (
          <View style={styles.reasonBox}>
            <Text style={styles.reasonLabel}>Reason / Notes:</Text>
            <Text style={styles.reasonText}>{item.reason}</Text>
          </View>
        ) : null}

        <View style={styles.adminFooter}>
          <Feather name="shield" size={13} color={colors.textTertiary} />
          <Text style={styles.adminText}>
            Logged by: <Text style={{ fontWeight: '700', color: colors.text }}>{item.admin?.name || 'Admin'}</Text> ({item.admin?.email || 'N/A'})
          </Text>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: activeColors.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: activeColors.surface, borderBottomColor: activeColors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Feather name="arrow-left" size={24} color={activeColors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1, alignItems: 'center' }}>
          <Text style={[styles.headerTitle, { color: activeColors.text }]}>Admin Activity Log</Text>
          <Text style={styles.headerSub}>Read-only audit trail</Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      {/* Filter Chips */}
      <View style={[styles.filterWrapper, { backgroundColor: activeColors.surface, borderBottomColor: activeColors.border }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
          {ACTION_FILTERS.map(f => {
            const isActive = actionFilter === f.id;
            return (
              <TouchableOpacity
                key={f.id}
                onPress={() => setActionFilter(f.id)}
                style={[
                  styles.filterChip,
                  isActive
                    ? [styles.filterChipActive, { backgroundColor: activeColors.primary, borderColor: activeColors.primary }]
                    : { backgroundColor: activeColors.background, borderColor: activeColors.border }
                ]}
              >
                <Text style={[
                  styles.filterChipText,
                  isActive ? { color: '#FFFFFF' } : { color: activeColors.textSecondary }
                ]}>
                  {f.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={logs}
          keyExtractor={(item) => item._id}
          renderItem={renderLogCard}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.3}
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator size="small" color={colors.primary} style={{ marginVertical: spacing.base }} />
            ) : null
          }
          ListEmptyComponent={
            <AdminEmptyState
              icon="file-text"
              title="No Logs Recorded"
              subtitle="No admin actions match the selected filter."
            />
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.base,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backBtn: { padding: spacing.xs },
  headerTitle: { ...typography.h3, fontWeight: '700' },
  headerSub: { fontSize: 11, color: colors.textTertiary, marginTop: 1 },
  filterWrapper: { maxHeight: 52, borderBottomWidth: 1 },
  filterScroll: { paddingHorizontal: spacing.base, alignItems: 'center', gap: spacing.xs },
  filterChip: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.xs,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  filterChipActive: {
    backgroundColor: colors.primary,
  },
  filterChipText: { ...typography.caption, fontWeight: '700' },
  listContent: { padding: spacing.base },
  card: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.base,
    marginBottom: spacing.base,
    ...shadows.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  actionBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.sm,
  },
  actionBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  dateText: {
    fontSize: 11,
    color: colors.textTertiary,
  },
  detailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  detailLabel: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  detailValue: {
    ...typography.caption,
    fontWeight: '600',
    color: colors.text,
  },
  reasonBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: radii.sm,
    padding: spacing.sm,
    marginVertical: spacing.xs,
    borderLeftWidth: 3,
    borderLeftColor: colors.primary,
  },
  reasonLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: 2,
  },
  reasonText: {
    ...typography.body,
    fontSize: 12,
    color: colors.text,
    fontStyle: 'italic',
  },
  adminFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  adminText: {
    fontSize: 11,
    color: colors.textSecondary,
  },
});
