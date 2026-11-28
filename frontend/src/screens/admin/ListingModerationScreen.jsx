import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  FlatList,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
  RefreshControl
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { colors, spacing, typography, radii, shadows, getTheme } from '../../theme';
import api from '../../utils/api';
import { useAuthStore } from '../../store/authStore';
import AdminStatusBadge from '../../components/admin/AdminStatusBadge';
import AdminEmptyState from '../../components/admin/AdminEmptyState';
import DestructiveConfirmModal from '../../components/admin/DestructiveConfirmModal';
import UndoToast from '../../components/admin/UndoToast';

export default function ListingModerationScreen({ navigation }) {
  const { isDark } = useAuthStore();
  const theme = getTheme(isDark);
  const activeColors = theme.colors;

  const [activeTab, setActiveTab] = useState('hostels'); // 'hostels', 'books', 'tech', 'rides'
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Hostels state
  const [hostels, setHostels] = useState([]);
  const [selectedHostelIds, setSelectedHostelIds] = useState([]);
  const [bulkApproving, setBulkApproving] = useState(false);

  // Flagged items state for books, tech, rides
  const [flaggedItems, setFlaggedItems] = useState([]);

  // Modals state
  const [confirmModal, setConfirmModal] = useState({
    visible: false,
    title: '',
    targetName: '',
    consequence: '',
    actionLabel: 'Confirm',
    onConfirm: null,
    requireReason: true,
    reasonPlaceholder: '',
    requirePassword: false,
    loading: false
  });

  // Request Changes Modal
  const [showChangesModal, setShowChangesModal] = useState(false);
  const [changeNotes, setChangeNotes] = useState('');
  const [targetHostelForChanges, setTargetHostelForChanges] = useState(null);
  const [submittingChanges, setSubmittingChanges] = useState(false);

  // Undo Toast state
  const [toast, setToast] = useState({ visible: false, message: '', onUndo: null });

  const showUndoToast = (message, onUndo) => {
    setToast({ visible: true, message, onUndo });
    setTimeout(() => {
      setToast(prev => ({ ...prev, visible: false }));
    }, 4500);
  };

  const fetchHostels = async () => {
    try {
      const res = await api.get('/admin/hostels/pending');
      setHostels(res.data.hostels || []);
    } catch (err) {
      console.error('Error fetching pending hostels:', err);
    }
  };

  const fetchFlagged = async (moduleName) => {
    try {
      const res = await api.get(`/admin/flagged/${moduleName}`);
      setFlaggedItems(res.data.flaggedList || []);
    } catch (err) {
      console.error(`Error fetching flagged ${moduleName}:`, err);
    }
  };

  const loadData = async () => {
    setLoading(true);
    if (activeTab === 'hostels') {
      await fetchHostels();
    } else {
      await fetchFlagged(activeTab);
    }
    setLoading(false);
    setRefreshing(false);
  };

  useEffect(() => {
    setSelectedHostelIds([]);
    loadData();
  }, [activeTab]);

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  // ==========================================
  // HOSTEL ACTIONS
  // ==========================================
  const handleApproveHostel = async (hostel) => {
    // Optimistic UI update
    const prevList = [...hostels];
    setHostels(hostels.filter(h => h._id !== hostel._id));

    try {
      await api.put(`/admin/hostels/${hostel._id}/approve`);
      showUndoToast(`Approved "${hostel.name}"`, () => {
        // Rollback / Undo by requesting review
        api.put(`/admin/hostels/${hostel._id}/request-changes`, { reason: 'Undoing accidental approval.' });
        setHostels(prevList);
      });
    } catch (err) {
      setHostels(prevList);
      Alert.alert('Error', 'Failed to approve hostel.');
    }
  };

  const handleBulkApprove = async () => {
    if (selectedHostelIds.length === 0) return;
    setBulkApproving(true);
    try {
      await api.put('/admin/hostels/bulk-approve', { ids: selectedHostelIds });
      Alert.alert('Success', `Approved ${selectedHostelIds.length} listings.`);
      setHostels(hostels.filter(h => !selectedHostelIds.includes(h._id)));
      setSelectedHostelIds([]);
    } catch (err) {
      console.error('Error bulk approving hostels:', err);
      Alert.alert('Error', 'Failed to bulk approve hostels.');
    } finally {
      setBulkApproving(false);
    }
  };

  const toggleSelectHostel = (id) => {
    if (selectedHostelIds.includes(id)) {
      setSelectedHostelIds(selectedHostelIds.filter(i => i !== id));
    } else {
      setSelectedHostelIds([...selectedHostelIds, id]);
    }
  };

  const openRejectHostelModal = (hostel) => {
    setConfirmModal({
      visible: true,
      title: 'Reject Hostel Listing',
      targetName: hostel.name,
      consequence: 'The listing will be soft-deleted, marked as rejected, and removed from student search. The owner will be notified with your reason.',
      actionLabel: 'Reject Listing',
      requireReason: true,
      reasonPlaceholder: 'Reason for rejection (e.g., fraudulent pictures, wrong address)...',
      requirePassword: false,
      loading: false,
      onConfirm: async ({ reason }) => {
        setConfirmModal(prev => ({ ...prev, loading: true }));
        try {
          await api.put(`/admin/hostels/${hostel._id}/reject`, { reason });
          setHostels(hostels.filter(h => h._id !== hostel._id));
          setConfirmModal(prev => ({ ...prev, visible: false, loading: false }));
          showUndoToast(`Rejected "${hostel.name}"`);
        } catch (err) {
          setConfirmModal(prev => ({ ...prev, loading: false }));
          Alert.alert('Error', err.response?.data?.error || 'Failed to reject hostel.');
        }
      }
    });
  };

  const openRequestChangesModal = (hostel) => {
    setTargetHostelForChanges(hostel);
    setChangeNotes('');
    setShowChangesModal(true);
  };

  const submitRequestChanges = async () => {
    if (!changeNotes.trim() || changeNotes.trim().length < 5) {
      Alert.alert('Validation Error', 'Change notes must be at least 5 characters.');
      return;
    }

    setSubmittingChanges(true);
    try {
      await api.put(`/admin/hostels/${targetHostelForChanges._id}/request-changes`, {
        reason: changeNotes.trim()
      });
      setHostels(hostels.filter(h => h._id !== targetHostelForChanges._id));
      setShowChangesModal(false);
      showUndoToast(`Changes requested for "${targetHostelForChanges.name}"`);
    } catch (err) {
      console.error('Error requesting changes:', err);
      Alert.alert('Error', err.response?.data?.error || 'Failed to request changes.');
    } finally {
      setSubmittingChanges(false);
    }
  };

  // ==========================================
  // FLAGGED ITEMS ACTIONS (Books, Tech, Rides)
  // ==========================================
  const openRemoveContentModal = (flaggedItem) => {
    setConfirmModal({
      visible: true,
      title: `Remove Flagged ${activeTab.slice(0, -1).toUpperCase()}`,
      targetName: `Item #${String(flaggedItem.refId).slice(-6)}`,
      consequence: 'This listing will be permanently removed from public marketplace and search results. The owner will be notified with your reason.',
      actionLabel: 'Remove Content',
      requireReason: true,
      reasonPlaceholder: 'Reason for content removal (minimum 5 characters)...',
      requirePassword: true,
      loading: false,
      onConfirm: async ({ reason, password }) => {
        setConfirmModal(prev => ({ ...prev, loading: true }));
        try {
          await api.delete(`/admin/content/${activeTab}/${flaggedItem.refId}`, {
            data: { reason, password }
          });
          setFlaggedItems(flaggedItems.filter(f => f.refId !== flaggedItem.refId));
          setConfirmModal(prev => ({ ...prev, visible: false, loading: false }));
          showUndoToast(`Removed flagged item`);
        } catch (err) {
          setConfirmModal(prev => ({ ...prev, loading: false }));
          Alert.alert('Error', err.response?.data?.error || 'Failed to remove content.');
        }
      }
    });
  };

  const handleDismissFlags = async (flaggedItem) => {
    try {
      for (const rep of flaggedItem.reports) {
        await api.put(`/admin/reports/${rep._id}/dismiss`, { notes: 'Dismissed by admin in moderation tab' });
      }
      setFlaggedItems(flaggedItems.filter(f => f.refId !== flaggedItem.refId));
      showUndoToast('Dismissed reports for this item');
    } catch (err) {
      console.error('Error dismissing reports:', err);
      Alert.alert('Error', 'Failed to dismiss reports.');
    }
  };

  // ==========================================
  // RENDER CARDS
  // ==========================================
  const renderHostelCard = ({ item }) => {
    const isSelected = selectedHostelIds.includes(item._id);
    const isReReview = item.status === 're_review';
    const amenities = item.amenities || [];

    return (
      <View style={[styles.card, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}>
        {/* Selection Bar */}
        <View style={styles.topRow}>
          <TouchableOpacity
            style={styles.checkboxRow}
            onPress={() => toggleSelectHostel(item._id)}
          >
            <View style={[styles.checkbox, isSelected && styles.checkboxActive]}>
              {isSelected && <Feather name="check" size={12} color="#FFFFFF" />}
            </View>
            <Text style={styles.checkboxLabel}>Select for Bulk Approve</Text>
          </TouchableOpacity>

          <AdminStatusBadge status={isReReview ? 're_review' : 'pending'} size="small" />
        </View>

        {/* Photo Scroll */}
        {item.photos && item.photos.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.photoScroll}>
            {item.photos.map((p, idx) => (
              <ExpoImage key={idx} source={{ uri: p }} style={styles.cardPhoto} />
            ))}
          </ScrollView>
        ) : (
          <View style={styles.noPhotoPlaceholder}>
            <Feather name="image" size={28} color={activeColors.textTertiary} />
            <Text style={[styles.noPhotoText, { color: activeColors.textTertiary }]}>No Photos Uploaded</Text>
          </View>
        )}

        <View style={styles.cardBody}>
          <Text style={[styles.cardName, { color: activeColors.text }]}>{item.name}</Text>
          <Text style={styles.cardPrice}>
            Rs. {item.pricePerMonth || item.rent || 0}/month · {item.genderPolicy || item.genderRestriction || 'Any'} Hostel
          </Text>
          
          <View style={styles.infoRow}>
            <Feather name="map-pin" size={13} color={colors.textSecondary} />
            <Text style={styles.infoText} numberOfLines={1}>{item.address}</Text>
          </View>

          <TouchableOpacity 
            onPress={() => navigation.navigate('UserProfile', { id: item.owner?._id })}
            style={styles.ownerRow}
          >
            <ExpoImage
              source={item.owner?.avatarUrl ? { uri: item.owner.avatarUrl } : require('../../../assets/placeholder-avatar.png')}
              style={styles.ownerAvatar}
            />
            <Text style={styles.ownerName}>Owner: {item.owner?.name} ({item.owner?.email})</Text>
          </TouchableOpacity>

          {/* Amenities Chips */}
          {amenities.length > 0 && (
            <View style={styles.amenitiesRow}>
              {amenities.slice(0, 4).map((a, idx) => (
                <View key={idx} style={styles.amenityChip}>
                  <Text style={styles.amenityText}>{a}</Text>
                </View>
              ))}
            </View>
          )}

          {/* Action Buttons: Approve, Request Changes, Reject */}
          <View style={styles.actionsRow}>
            <TouchableOpacity 
              onPress={() => handleApproveHostel(item)} 
              style={[styles.btn, styles.approveBtn]}
            >
              <Feather name="check" size={15} color="#fff" />
              <Text style={styles.btnText}>Approve</Text>
            </TouchableOpacity>

            <TouchableOpacity 
              onPress={() => openRequestChangesModal(item)} 
              style={[styles.btn, styles.changesBtn]}
            >
              <Feather name="edit-3" size={15} color="#fff" />
              <Text style={styles.btnText}>Request Changes</Text>
            </TouchableOpacity>
            
            <TouchableOpacity 
              onPress={() => openRejectHostelModal(item)} 
              style={[styles.btn, styles.rejectBtn]}
            >
              <Feather name="x" size={15} color="#fff" />
              <Text style={styles.btnText}>Reject</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };

  const renderFlaggedCard = ({ item }) => {
    return (
      <View style={[styles.card, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}>
        <View style={styles.topRow}>
          <View style={[styles.flagBadge, { backgroundColor: colors.danger + '18' }]}>
            <Feather name="flag" size={13} color={colors.danger} />
            <Text style={styles.flagBadgeText}>{item.reportCount} REPORTS FILED</Text>
          </View>
          <Text style={styles.dateText}>ID: #{String(item.refId).slice(-6)}</Text>
        </View>

        <View style={styles.reportReasonsBox}>
          <Text style={styles.reportReasonsTitle}>Reported Reasons:</Text>
          {item.reports.map((r, idx) => (
            <Text key={idx} style={styles.reportReasonItem}>
              • "{r.reason}" (by {r.reporter?.name || 'Student'})
            </Text>
          ))}
        </View>

        <View style={styles.actionsRow}>
          <TouchableOpacity
            onPress={() => openRemoveContentModal(item)}
            style={[styles.btn, styles.rejectBtn, { flex: 1.5 }]}
          >
            <Feather name="trash-2" size={14} color="#FFFFFF" />
            <Text style={styles.btnText}>Remove Listing</Text>
          </TouchableOpacity>

          <TouchableOpacity
            onPress={() => handleDismissFlags(item)}
            style={[styles.btn, styles.dismissBtn, { flex: 1 }]}
          >
            <Feather name="check" size={14} color="#64748B" />
            <Text style={[styles.btnText, { color: '#64748B' }]}>Dismiss Flags</Text>
          </TouchableOpacity>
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
        <Text style={[styles.headerTitle, { color: activeColors.text }]}>Listing Moderation</Text>
        <TouchableOpacity onPress={onRefresh} style={styles.backBtn}>
          <Feather name="refresh-cw" size={18} color={activeColors.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* Tabs */}
      <View style={[styles.tabsWrapper, { backgroundColor: activeColors.surface, borderBottomColor: activeColors.border }]}>
        {[
          { id: 'hostels', label: 'Hostels (Review)', count: hostels.length },
          { id: 'books', label: 'Flagged Books' },
          { id: 'tech', label: 'Flagged Tech' },
          { id: 'rides', label: 'Flagged Rides' }
        ].map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <TouchableOpacity
              key={tab.id}
              onPress={() => setActiveTab(tab.id)}
              style={[
                styles.tabChip,
                isActive 
                  ? [styles.tabChipActive, { backgroundColor: activeColors.primary, borderColor: activeColors.primary }] 
                  : { backgroundColor: activeColors.background, borderColor: activeColors.border }
              ]}
            >
              <Text style={[
                styles.tabChipText,
                isActive ? { color: '#fff' } : { color: activeColors.textSecondary }
              ]}>
                {tab.label} {tab.count !== undefined ? `(${tab.count})` : ''}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Bulk action toolbar for Hostels */}
      {activeTab === 'hostels' && selectedHostelIds.length > 0 && (
        <View style={styles.bulkToolbar}>
          <Text style={styles.bulkCount}>{selectedHostelIds.length} listings selected</Text>
          <TouchableOpacity
            style={styles.bulkApproveBtn}
            onPress={handleBulkApprove}
            disabled={bulkApproving}
          >
            {bulkApproving ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <>
                <Feather name="check-circle" size={14} color="#FFFFFF" />
                <Text style={styles.bulkApproveText}>Approve Selected</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      )}

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : activeTab === 'hostels' ? (
        <FlatList
          data={hostels}
          keyExtractor={(item) => item._id}
          renderItem={renderHostelCard}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            <AdminEmptyState
              icon="home"
              title="No Pending Hostels"
              subtitle="All hostel listings have been reviewed and approved."
              iconColor={colors.accent}
            />
          }
        />
      ) : (
        <FlatList
          data={flaggedItems}
          keyExtractor={(item) => String(item.refId)}
          renderItem={renderFlaggedCard}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            <AdminEmptyState
              icon="shield"
              title={`No Flagged ${activeTab.toUpperCase()}`}
              subtitle={`The ${activeTab} queue is clear of reported violations.`}
              iconColor={colors.accent}
            />
          }
        />
      )}

      {/* Request Changes Modal */}
      <Modal visible={showChangesModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Request Changes</Text>
              <TouchableOpacity onPress={() => setShowChangesModal(false)}>
                <Feather name="x" size={22} color={colors.textTertiary} />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalTarget}>Hostel: {targetHostelForChanges?.name}</Text>
            <Text style={styles.modalSubtitle}>
              Send a note to the owner explaining what needs to be changed (e.g. upload clear pictures, fix pricing). This will not reject or delete the listing.
            </Text>

            <TextInput
              value={changeNotes}
              onChangeText={setChangeNotes}
              placeholder="Explain required adjustments (minimum 5 characters)..."
              placeholderTextColor={colors.textTertiary}
              multiline
              numberOfLines={4}
              style={styles.textInput}
            />

            <View style={styles.modalBtnRow}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowChangesModal(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionBtn, { backgroundColor: colors.warning }]}
                onPress={submitRequestChanges}
                disabled={submittingChanges}
              >
                {submittingChanges ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.actionBtnText}>Send Note</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Destructive Confirm Modal */}
      <DestructiveConfirmModal
        visible={confirmModal.visible}
        title={confirmModal.title}
        targetName={confirmModal.targetName}
        consequence={confirmModal.consequence}
        actionLabel={confirmModal.actionLabel}
        requireReason={confirmModal.requireReason}
        reasonPlaceholder={confirmModal.reasonPlaceholder}
        requirePassword={confirmModal.requirePassword}
        loading={confirmModal.loading}
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal(prev => ({ ...prev, visible: false }))}
      />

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
  tabsWrapper: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.xs,
    flexDirection: 'row',
    gap: spacing.xs,
    borderBottomWidth: 1,
  },
  tabChip: {
    paddingHorizontal: spacing.base,
    paddingVertical: 7,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  tabChipActive: {
    backgroundColor: colors.primary,
  },
  tabChipText: { ...typography.caption, fontWeight: '700' },
  bulkToolbar: {
    backgroundColor: '#EFF6FF',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: '#DBEAFE',
  },
  bulkCount: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  bulkApproveBtn: {
    backgroundColor: colors.accent,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.md,
  },
  bulkApproveText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  listContent: { padding: spacing.base, paddingBottom: 60 },
  card: {
    borderRadius: radii.md,
    borderWidth: 1,
    marginBottom: spacing.base,
    overflow: 'hidden',
    ...shadows.sm,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: spacing.base,
    paddingBottom: spacing.xs,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  checkboxActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  checkboxLabel: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  photoScroll: { height: 130, marginVertical: spacing.xs },
  cardPhoto: { width: 180, height: 130, marginLeft: spacing.base, borderRadius: radii.md },
  noPhotoPlaceholder: {
    height: 90,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: spacing.base,
    borderRadius: radii.md,
    gap: 4,
  },
  noPhotoText: { fontSize: 11, fontWeight: '600' },
  cardBody: { padding: spacing.base },
  cardName: { ...typography.h4, fontWeight: '700' },
  cardPrice: { fontSize: 13, color: colors.accent, fontWeight: '700', marginVertical: 3 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  infoText: { fontSize: 12, color: colors.textSecondary },
  ownerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginVertical: spacing.sm,
    backgroundColor: '#F8FAFC',
    padding: spacing.xs + 2,
    borderRadius: radii.md,
  },
  ownerAvatar: { width: 24, height: 24, borderRadius: 12 },
  ownerName: { fontSize: 11, color: colors.textSecondary, fontWeight: '600' },
  amenitiesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginBottom: spacing.base },
  amenityChip: { backgroundColor: '#F1F5F9', paddingHorizontal: 6, paddingVertical: 2, borderRadius: radii.sm },
  amenityText: { fontSize: 9, color: colors.textSecondary, fontWeight: '600' },
  actionsRow: { flexDirection: 'row', gap: spacing.xs },
  btn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
  },
  approveBtn: { backgroundColor: colors.accent },
  changesBtn: { backgroundColor: colors.warning },
  rejectBtn: { backgroundColor: colors.danger },
  dismissBtn: { backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: colors.border },
  btnText: { fontSize: 11, fontWeight: '700', color: '#FFFFFF' },
  flagBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.sm,
  },
  flagBadgeText: { fontSize: 10, fontWeight: '800', color: colors.danger },
  dateText: { fontSize: 11, color: colors.textTertiary },
  reportReasonsBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FEE2E2',
    borderRadius: radii.md,
    padding: spacing.base,
    margin: spacing.base,
    marginTop: 0,
    gap: 4,
  },
  reportReasonsTitle: { fontSize: 11, fontWeight: '800', color: '#991B1B' },
  reportReasonItem: { fontSize: 11, color: '#B91C1C', lineHeight: 16 },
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
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  modalTitle: { ...typography.h3, fontWeight: '700', color: colors.text },
  modalTarget: { ...typography.body, fontWeight: '700', color: colors.warning, marginBottom: spacing.xs },
  modalSubtitle: { ...typography.caption, color: colors.textSecondary, marginBottom: spacing.base, lineHeight: 16 },
  textInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.sm,
    fontSize: 13,
    color: colors.text,
    backgroundColor: '#F8FAFC',
    textAlignVertical: 'top',
    height: 90,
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
