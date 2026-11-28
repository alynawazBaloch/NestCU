import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
  RefreshControl,
  ScrollView
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { colors, spacing, typography, radii, shadows, getTheme } from '../../theme';
import api from '../../utils/api';
import { useAuthStore } from '../../store/authStore';
import { useSocket } from '../../context/SocketContext';
import AdminStatusBadge from '../../components/admin/AdminStatusBadge';
import AdminEmptyState from '../../components/admin/AdminEmptyState';
import UndoToast from '../../components/admin/UndoToast';

const OUTCOME_ACTIONS = [
  { id: 'none', label: 'Mark Resolved (No Action)', desc: 'Close report without penalties' },
  { id: 'remove_content', label: 'Take Down Content', desc: 'Soft-delete reported listing/post & notify owner' },
  { id: 'warn_user', label: 'Warn User', desc: 'Send official account warning notification' },
  { id: 'suspend_user', label: 'Suspend User (3 Days)', desc: 'Temporary account lock' }
];

export default function ReportsScreen({ navigation }) {
  const { user, isDark } = useAuthStore();
  const theme = getTheme(isDark);
  const activeColors = theme.colors;
  const socketContext = useSocket();

  const [activeTab, setActiveTab] = useState('pending'); // 'pending', 'resolved', 'dismissed'
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [reports, setReports] = useState([]);

  // Resolve dialog state with actionable outcome
  const [selectedReport, setSelectedReport] = useState(null);
  const [selectedOutcome, setSelectedOutcome] = useState('none');
  const [resolutionReason, setResolutionReason] = useState('');
  const [showResolveModal, setShowResolveModal] = useState(false);
  const [showDismissModal, setShowDismissModal] = useState(false);
  const [dismissNotes, setDismissNotes] = useState('');
  const [processing, setProcessing] = useState(false);

  // Undo Toast state
  const [toast, setToast] = useState({ visible: false, message: '', onUndo: null });

  const showUndoToast = (message, onUndo) => {
    setToast({ visible: true, message, onUndo });
    setTimeout(() => {
      setToast(prev => ({ ...prev, visible: false }));
    }, 4500);
  };

  const fetchReports = async (status) => {
    try {
      const res = await api.get(`/admin/reports?status=${status}`);
      let list = res.data.reports || [];
      // Sort emergency priority reports to the very top
      list.sort((a, b) => {
        const aEmerg = a.priority === 'emergency' || a.type === 'safety_emergency';
        const bEmerg = b.priority === 'emergency' || b.type === 'safety_emergency';
        if (aEmerg && !bEmerg) return -1;
        if (bEmerg && !aEmerg) return 1;
        return new Date(b.createdAt) - new Date(a.createdAt);
      });
      setReports(list);
    } catch (err) {
      console.error('Error fetching reports:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    fetchReports(activeTab);
  }, [activeTab]);

  // Live Socket Alerts
  useEffect(() => {
    if (!socketContext) return;

    if (socketContext.joinRoom) {
      socketContext.joinRoom('admin:alerts');
    }

    const handleEmergencyAlert = () => {
      if (activeTab === 'pending') {
        fetchReports('pending');
      }
    };

    const handleEmergencyAck = (data) => {
      setReports(prev => prev.map(r => {
        if (r._id === data.reportId) {
          return {
            ...r,
            acknowledgedBy: data.acknowledgedBy,
            acknowledgedAt: data.acknowledgedAt
          };
        }
        return r;
      }));
    };

    if (socketContext.on) {
      socketContext.on('admin:safety_emergency', handleEmergencyAlert);
      socketContext.on('admin:emergency_acknowledged', handleEmergencyAck);
    }

    return () => {
      if (socketContext.off) {
        socketContext.off('admin:safety_emergency', handleEmergencyAlert);
        socketContext.off('admin:emergency_acknowledged', handleEmergencyAck);
      }
    };
  }, [socketContext, activeTab]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchReports(activeTab);
  };

  // Helper for calculating time since created
  const getTimeSince = (dateString) => {
    const diff = Math.floor((new Date() - new Date(dateString)) / 1000);
    if (diff < 60) return `${diff}s ago`;
    const mins = Math.floor(diff / 60);
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  };

  // Acknowledge SOS
  const handleAcknowledge = async (report) => {
    try {
      const res = await api.put(`/admin/reports/${report._id}/acknowledge`);
      const updatedReport = res.data.report;
      setReports(reports.map(r => r._id === report._id ? {
        ...r,
        acknowledgedBy: { _id: user.id || user._id, name: user.name },
        acknowledgedAt: updatedReport.acknowledgedAt
      } : r));
      showUndoToast('Emergency acknowledged. Team notified.');
    } catch (err) {
      console.error('Error acknowledging emergency:', err);
      Alert.alert('Error', 'Failed to acknowledge emergency.');
    }
  };

  // Resolve with Outcome
  const handleResolveSubmit = async () => {
    if (selectedOutcome !== 'none' && (!resolutionReason.trim() || resolutionReason.trim().length < 5)) {
      Alert.alert('Validation Error', 'A justification of at least 5 characters is required for this action.');
      return;
    }

    setProcessing(true);
    const prevList = [...reports];
    setReports(reports.filter(r => r._id !== selectedReport._id));
    setShowResolveModal(false);

    try {
      await api.put(`/admin/reports/${selectedReport._id}/resolve`, {
        action: selectedOutcome,
        reason: resolutionReason.trim(),
        notes: resolutionReason.trim()
      });
      showUndoToast(`Report resolved with action: ${selectedOutcome}`);
    } catch (err) {
      setReports(prevList);
      console.error('Error resolving report:', err);
      Alert.alert('Error', err.response?.data?.error || 'Failed to resolve report.');
    } finally {
      setProcessing(false);
    }
  };

  // Dismiss Report
  const handleDismissSubmit = async () => {
    setProcessing(true);
    const prevList = [...reports];
    setReports(reports.filter(r => r._id !== selectedReport._id));
    setShowDismissModal(false);

    try {
      await api.put(`/admin/reports/${selectedReport._id}/dismiss`, {
        notes: dismissNotes.trim()
      });
      showUndoToast('Report dismissed');
    } catch (err) {
      setReports(prevList);
      console.error('Error dismissing report:', err);
      Alert.alert('Error', 'Failed to dismiss report.');
    } finally {
      setProcessing(false);
    }
  };

  const handleViewItem = (item) => {
    if (item.type === 'safety_emergency' || item.module === 'rides') {
      navigation.navigate('RideDetail', { id: item.refId });
    } else if (item.type === 'user') {
      navigation.navigate('UserProfile', { id: item.refId });
    } else if (item.type === 'listing') {
      if (item.module === 'rides') navigation.navigate('RideDetail', { id: item.refId });
      else if (item.module === 'hostels') navigation.navigate('HostelDetail', { id: item.refId });
      else if (item.module === 'books') navigation.navigate('BookDetail', { id: item.refId });
      else if (item.module === 'tech') navigation.navigate('TechItemDetail', { id: item.refId });
    } else if (item.type === 'post') {
      if (item.module === 'fyp') navigation.navigate('FYPPostDetail', { id: item.refId });
      else if (item.module === 'coding') navigation.navigate('QuestionDetail', { id: item.refId });
      else if (item.module === 'resources') navigation.navigate('ResourceDetail', { id: item.refId });
    }
  };

  const renderReportCard = ({ item }) => {
    const isEmergency = item.priority === 'emergency' || item.type === 'safety_emergency';
    const isAcked = !!item.acknowledgedBy;
    const timeSinceStr = getTimeSince(item.createdAt);

    return (
      <View style={[styles.card, { backgroundColor: activeColors.surface, borderColor: activeColors.border }, isEmergency && styles.emergencyCard]}>
        {/* Red SOS Banner */}
        {isEmergency && (
          <View style={styles.emergencyBanner}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
              <Feather name="alert-triangle" size={16} color="#FFFFFF" />
              <Text style={styles.emergencyBannerText}>🚨 SAFETY EMERGENCY (RIDE SOS)</Text>
            </View>
            <View style={styles.timeTag}>
              <Feather name="clock" size={11} color="#FFFFFF" />
              <Text style={styles.timeTagText}>{timeSinceStr}</Text>
            </View>
          </View>
        )}

        <View style={styles.cardHeader}>
          <View style={styles.headerLeft}>
            <AdminStatusBadge status={item.status} size="small" />
            <View style={[styles.moduleBadge, { backgroundColor: colors.primary + '14' }]}>
              <Text style={[styles.moduleText, { color: colors.primary }]}>{item.module.toUpperCase()}</Text>
            </View>
            {item.outcomeAction && item.outcomeAction !== 'none' && (
              <View style={[styles.moduleBadge, { backgroundColor: '#8B5CF618' }]}>
                <Text style={[styles.moduleText, { color: '#8B5CF6' }]}>ACTION: {item.outcomeAction.toUpperCase()}</Text>
              </View>
            )}
          </View>
          {!isEmergency && <Text style={styles.dateText}>{timeSinceStr}</Text>}
        </View>

        <Text style={[styles.reasonText, isEmergency && { fontWeight: '700', color: colors.danger }]}>
          {item.reason}
        </Text>

        <View style={styles.reporterInfo}>
          <Text style={styles.reporterText}>Reported by: {item.reporter?.name || 'Anonymous Student'} ({item.reporter?.email || 'N/A'})</Text>
        </View>

        {/* SOS Vehicle & Emergency Meta */}
        {item.metadata?.vehicle && (
          <View style={styles.emergencyMetaBox}>
            <Text style={styles.emergencyMetaTitle}>Live Trip & Vehicle Details:</Text>
            <Text style={styles.emergencyMetaText}>
              Vehicle: {item.metadata.vehicle.model} · {item.metadata.vehicle.color} (Plate: {item.metadata.vehicle.plate})
            </Text>
            {item.metadata.driver && (
              <Text style={styles.emergencyMetaText}>Driver: {item.metadata.driver.name} · Phone: {item.metadata.driver.phone || 'N/A'}</Text>
            )}
          </View>
        )}

        {/* SOS Acknowledge Status / Action */}
        {isEmergency && (
          <View style={styles.ackSection}>
            {isAcked ? (
              <View style={styles.ackedNotice}>
                <Feather name="check-circle" size={14} color="#15803D" />
                <Text style={styles.ackedText}>
                  Acknowledged by {item.acknowledgedBy?.name || 'Admin'} at {new Date(item.acknowledgedAt || item.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </Text>
              </View>
            ) : (
              <TouchableOpacity
                onPress={() => handleAcknowledge(item)}
                style={styles.ackBtn}
              >
                <Feather name="shield" size={14} color="#FFFFFF" />
                <Text style={styles.ackBtnText}>Acknowledge SOS Alert</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* View Offending Item Button */}
        <TouchableOpacity 
          onPress={() => handleViewItem(item)}
          style={[styles.viewLink, isEmergency && styles.viewEmergencyLink]}
        >
          <Feather name="external-link" size={14} color={isEmergency ? '#FFFFFF' : colors.primary} />
          <Text style={[styles.viewLinkText, isEmergency && { color: '#FFFFFF', fontWeight: '700' }]}>
            {isEmergency ? 'View Ride Live Tracking & Route Details' : 'View Offending Content Details'}
          </Text>
        </TouchableOpacity>

        {/* Action Buttons for Pending Reports */}
        {activeTab === 'pending' && (
          <View style={styles.actionsRow}>
            <TouchableOpacity 
              onPress={() => {
                setSelectedReport(item);
                setSelectedOutcome('none');
                setResolutionReason('');
                setShowResolveModal(true);
              }}
              style={[styles.btn, styles.resolveBtn]}
            >
              <Feather name="check" size={14} color="#fff" />
              <Text style={styles.btnText}>Resolve & Action</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              onPress={() => {
                setSelectedReport(item);
                setDismissNotes('');
                setShowDismissModal(true);
              }}
              style={[styles.btn, styles.dismissBtn]}
            >
              <Feather name="x" size={14} color="#fff" />
              <Text style={styles.btnText}>Dismiss</Text>
            </TouchableOpacity>
          </View>
        )}

        {item.resolutionNotes && (
          <View style={styles.notesContainer}>
            <Text style={styles.notesTitle}>Resolution Notes (by {item.resolvedBy?.name || 'Admin'}):</Text>
            <Text style={styles.notesText}>"{item.resolutionNotes}"</Text>
          </View>
        )}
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
        <Text style={[styles.headerTitle, { color: activeColors.text }]}>Reports Moderation</Text>
        <TouchableOpacity onPress={onRefresh} style={styles.backBtn}>
          <Feather name="refresh-cw" size={18} color={activeColors.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* Tabs */}
      <View style={[styles.tabsContainer, { backgroundColor: activeColors.surface, borderBottomColor: activeColors.border }]}>
        {['pending', 'resolved', 'dismissed'].map(tab => {
          const isActive = activeTab === tab;
          return (
            <TouchableOpacity
              key={tab}
              onPress={() => setActiveTab(tab)}
              style={[styles.tab, isActive && [styles.tabActive, { borderBottomColor: activeColors.primary }]]}
            >
              <Text style={[styles.tabText, isActive && { color: activeColors.primary, fontWeight: '700' }]}>
                {tab.toUpperCase()}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={reports}
          keyExtractor={(item) => item._id}
          renderItem={renderReportCard}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            <AdminEmptyState
              icon="check-circle"
              title="No Reports Found"
              subtitle={`There are no ${activeTab} reports in the moderation queue.`}
              iconColor={colors.accent}
            />
          }
        />
      )}

      {/* Upgraded Resolve with Outcome Modal */}
      <Modal visible={showResolveModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Resolve Report</Text>
              <TouchableOpacity onPress={() => setShowResolveModal(false)}>
                <Feather name="x" size={22} color={colors.textTertiary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <Text style={styles.label}>Select Enforcement Action</Text>
              <View style={styles.outcomeList}>
                {OUTCOME_ACTIONS.map(o => {
                  const isSel = selectedOutcome === o.id;
                  return (
                    <TouchableOpacity
                      key={o.id}
                      onPress={() => setSelectedOutcome(o.id)}
                      style={[styles.outcomeCard, isSel && styles.outcomeCardActive]}
                    >
                      <View style={[styles.radioDot, isSel && styles.radioDotActive]} />
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.outcomeLabel, isSel && { color: colors.primary }]}>{o.label}</Text>
                        <Text style={styles.outcomeDesc}>{o.desc}</Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.label}>Resolution Notes & Explanation</Text>
              <TextInput
                value={resolutionReason}
                onChangeText={setResolutionReason}
                placeholder="Explain the justification for this action (minimum 5 characters)..."
                placeholderTextColor={colors.textTertiary}
                multiline
                numberOfLines={3}
                style={styles.modalInput}
              />

              <View style={styles.modalBtnRow}>
                <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowResolveModal(false)}>
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionBtn, { backgroundColor: colors.accent }]}
                  onPress={handleResolveSubmit}
                  disabled={processing}
                >
                  {processing ? (
                    <ActivityIndicator size="small" color="#fff" />
                  ) : (
                    <Text style={styles.actionBtnText}>Confirm Resolution</Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Dismiss Modal */}
      <Modal visible={showDismissModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Dismiss Report</Text>
              <TouchableOpacity onPress={() => setShowDismissModal(false)}>
                <Feather name="x" size={22} color={colors.textTertiary} />
              </TouchableOpacity>
            </View>

            <Text style={styles.label}>Dismissal Reason / Notes (Optional)</Text>
            <TextInput
              value={dismissNotes}
              onChangeText={setDismissNotes}
              placeholder="e.g. False alarm, report resolved offline..."
              placeholderTextColor={colors.textTertiary}
              multiline
              numberOfLines={3}
              style={styles.modalInput}
            />

            <View style={styles.modalBtnRow}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowDismissModal(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: colors.textSecondary }]}
                onPress={handleDismissSubmit}
                disabled={processing}
              >
                {processing ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.actionBtnText}>Confirm Dismiss</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Undo Toast */}
      <UndoToast
        visible={toast.visible}
        message={toast.message}
        onUndo={toast.onUndo}
        onDismiss={() => setToast(prev => ({ ...prev, visible: false }))}
      />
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
  },
  backBtn: { padding: spacing.xs },
  headerTitle: { ...typography.h3, fontWeight: '700' },
  tabsContainer: {
    flexDirection: 'row',
    borderBottomWidth: 1,
  },
  tab: {
    flex: 1,
    paddingVertical: spacing.sm + 2,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: {
    borderBottomColor: colors.primary,
  },
  tabText: { ...typography.caption, fontWeight: '700', color: colors.textSecondary },
  listContent: { padding: spacing.base, paddingBottom: 60 },
  card: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.base,
    marginBottom: spacing.base,
    ...shadows.sm,
  },
  emergencyCard: {
    borderColor: '#DC2626',
    borderWidth: 1.5,
  },
  emergencyBanner: {
    backgroundColor: '#DC2626',
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.sm,
    borderRadius: radii.sm,
    marginBottom: spacing.sm,
  },
  emergencyBannerText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  timeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(0,0,0,0.25)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.sm,
  },
  timeTagText: { fontSize: 10, color: '#FFFFFF', fontWeight: '700' },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  moduleBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: radii.sm },
  moduleText: { fontSize: 9, fontWeight: '800' },
  dateText: { fontSize: 11, color: colors.textTertiary },
  reasonText: { ...typography.body, fontWeight: '600', color: colors.text, marginVertical: spacing.xs },
  reporterInfo: { marginBottom: spacing.sm },
  reporterText: { fontSize: 11, color: colors.textSecondary },
  emergencyMetaBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FEE2E2',
    borderRadius: radii.sm,
    padding: spacing.sm,
    marginBottom: spacing.sm,
    gap: 2,
  },
  emergencyMetaTitle: { fontSize: 11, fontWeight: '800', color: '#991B1B' },
  emergencyMetaText: { fontSize: 11, color: '#B91C1C' },
  ackSection: { marginBottom: spacing.sm },
  ackBtn: {
    backgroundColor: '#DC2626',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: radii.md,
  },
  ackBtnText: { fontSize: 12, fontWeight: '800', color: '#FFFFFF' },
  ackedNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#DCFCE7',
    padding: spacing.sm,
    borderRadius: radii.md,
  },
  ackedText: { fontSize: 11, fontWeight: '700', color: '#15803D' },
  viewLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: spacing.xs,
    marginBottom: spacing.sm,
  },
  viewEmergencyLink: {
    backgroundColor: colors.danger,
    padding: spacing.sm,
    borderRadius: radii.md,
    justifyContent: 'center',
  },
  viewLinkText: { fontSize: 12, color: colors.primary, fontWeight: '600' },
  actionsRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs },
  btn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
  },
  resolveBtn: { backgroundColor: colors.accent },
  dismissBtn: { backgroundColor: colors.textSecondary },
  btnText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  notesContainer: {
    backgroundColor: '#F8FAFC',
    borderRadius: radii.sm,
    padding: spacing.sm,
    marginTop: spacing.sm,
    borderLeftWidth: 3,
    borderLeftColor: colors.accent,
  },
  notesTitle: { fontSize: 10, fontWeight: '700', color: colors.textSecondary },
  notesText: { fontSize: 12, color: colors.text, fontStyle: 'italic', marginTop: 2 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.65)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    padding: spacing.lg,
    maxHeight: '90%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.base,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    paddingBottom: spacing.sm,
  },
  modalTitle: { ...typography.h3, fontWeight: '700', color: colors.text },
  label: { ...typography.caption, fontWeight: '700', color: colors.textSecondary, marginBottom: spacing.xs, marginTop: spacing.sm },
  outcomeList: { gap: spacing.xs, marginBottom: spacing.sm },
  outcomeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm + 2,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#F8FAFC',
  },
  outcomeCardActive: {
    borderColor: colors.primary,
    backgroundColor: '#EFF6FF',
  },
  radioDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colors.textTertiary,
  },
  radioDotActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  outcomeLabel: { fontSize: 12, fontWeight: '700', color: colors.text },
  outcomeDesc: { fontSize: 10, color: colors.textSecondary, marginTop: 1 },
  modalInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.sm,
    fontSize: 13,
    color: colors.text,
    backgroundColor: '#F8FAFC',
    textAlignVertical: 'top',
    height: 80,
  },
  modalBtnRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.base },
  cancelBtn: {
    flex: 1,
    paddingVertical: spacing.sm + 2,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  cancelBtnText: { ...typography.body, fontWeight: '600', color: colors.textSecondary },
  actionBtn: {
    flex: 1.5,
    paddingVertical: spacing.sm + 2,
    borderRadius: radii.md,
    alignItems: 'center',
  },
  actionBtnText: { ...typography.body, fontWeight: '700', color: '#FFFFFF' },
});
