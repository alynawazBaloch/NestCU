import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  FlatList,
  TextInput,
  ActivityIndicator,
  Alert,
  Modal,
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

const STATUS_FILTERS = [
  { id: '', label: 'All Statuses' },
  { id: 'active', label: 'Active' },
  { id: 'suspended', label: 'Suspended' },
  { id: 'banned', label: 'Banned' }
];

const ROLE_FILTERS = [
  { id: '', label: 'All Roles' },
  { id: 'student', label: 'Students' },
  { id: 'admin', label: 'Admins' }
];

const DEPARTMENTS = ['All', 'BCS', 'BSE', 'BEE', 'CVE', 'BBA', 'PHY', 'MAT', 'ENG'];
const YEARS = ['All', '1st Year', '2nd Year', '3rd Year', '4th Year'];

export default function UserManagementScreen({ navigation }) {
  const { user: currentAdmin, isDark } = useAuthStore();
  const theme = getTheme(isDark);
  const activeColors = theme.colors;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('All');
  const [yearFilter, setYearFilter] = useState('All');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  // User detail state
  const [selectedUser, setSelectedUser] = useState(null);
  const [userDetailLoading, setUserDetailLoading] = useState(false);
  const [userDetailData, setUserDetailData] = useState(null);
  const [showDetailModal, setShowDetailModal] = useState(false);

  // Form Inputs
  const [suspendDays, setSuspendDays] = useState('3');
  const [showSuspendModal, setShowSuspendModal] = useState(false);
  const [showWarnModal, setShowWarnModal] = useState(false);
  const [warnReason, setWarnReason] = useState('');
  const [processing, setProcessing] = useState(false);

  // Destructive Confirm Modal
  const [confirmModal, setConfirmModal] = useState({
    visible: false,
    title: '',
    targetName: '',
    consequence: '',
    actionLabel: 'Confirm',
    requireReason: true,
    requirePassword: false,
    loading: false,
    onConfirm: null
  });

  // Undo Toast state
  const [toast, setToast] = useState({ visible: false, message: '', onUndo: null });

  const showUndoToast = (message, onUndo) => {
    setToast({ visible: true, message, onUndo });
    setTimeout(() => {
      setToast(prev => ({ ...prev, visible: false }));
    }, 4500);
  };

  const fetchUsers = async (pageNum = 1, append = false) => {
    try {
      let queryParams = `page=${pageNum}&limit=20&q=${encodeURIComponent(search)}`;
      if (statusFilter) queryParams += `&status=${statusFilter}`;
      if (roleFilter) queryParams += `&role=${roleFilter}`;
      if (deptFilter && deptFilter !== 'All') queryParams += `&department=${deptFilter}`;
      if (yearFilter && yearFilter !== 'All') queryParams += `&yearOfStudy=${yearFilter}`;

      const res = await api.get(`/admin/users?${queryParams}`);
      const fetchedUsers = res.data.users || [];
      if (append) {
        setUsers(prev => [...prev, ...fetchedUsers]);
      } else {
        setUsers(fetchedUsers);
      }
      setPage(res.data.page || 1);
      setTotalPages(res.data.totalPages || 1);
    } catch (err) {
      console.error('Error fetching users:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    fetchUsers(1, false);
  }, [statusFilter, roleFilter, deptFilter, yearFilter]);

  const handleSearchSubmit = () => {
    setLoading(true);
    fetchUsers(1, false);
  };

  const onRefresh = () => {
    setRefreshing(true);
    fetchUsers(1, false);
  };

  const handleLoadMore = () => {
    if (!loadingMore && page < totalPages) {
      setLoadingMore(true);
      fetchUsers(page + 1, true);
    }
  };

  // Open User Detail and fetch deep information
  const openUserDetail = async (user) => {
    setSelectedUser(user);
    setShowDetailModal(true);
    setUserDetailLoading(true);
    try {
      const res = await api.get(`/admin/users/${user._id}`);
      setUserDetailData(res.data);
    } catch (err) {
      console.error('Error fetching deep user details:', err);
    } finally {
      setUserDetailLoading(false);
    }
  };

  const isSelf = selectedUser && (selectedUser._id === currentAdmin?.id || selectedUser._id === currentAdmin?._id);
  const isTargetAdmin = selectedUser && selectedUser.role === 'admin';

  // ==========================================
  // MODERATION ACTIONS
  // ==========================================

  // Warn User
  const handleWarn = async () => {
    if (!warnReason.trim() || warnReason.trim().length < 5) {
      Alert.alert('Validation Error', 'Warning reason must be at least 5 characters.');
      return;
    }

    setProcessing(true);
    try {
      await api.put(`/admin/users/${selectedUser._id}/warn`, {
        reason: warnReason.trim()
      });
      setShowWarnModal(false);
      setWarnReason('');
      showUndoToast(`Warning issued to ${selectedUser.name}`);
      // Refresh user detail
      if (selectedUser) openUserDetail(selectedUser);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to send warning.');
    } finally {
      setProcessing(false);
    }
  };

  // Suspend User
  const handleSuspend = async () => {
    const days = parseInt(suspendDays, 10);
    if (isNaN(days) || days <= 0) {
      Alert.alert('Validation Error', 'Suspension duration must be a positive number of days.');
      return;
    }

    setProcessing(true);
    const prevStatus = selectedUser.status;
    const targetId = selectedUser._id;
    // Optimistic update
    setUsers(users.map(u => u._id === targetId ? { ...u, status: 'suspended' } : u));
    setShowSuspendModal(false);

    try {
      await api.put(`/admin/users/${targetId}/suspend`, {
        days,
        reason: `Temporary suspension (${days} days) by administration.`
      });
      showUndoToast(`Suspended ${selectedUser.name} for ${days} days`, async () => {
        // Undo suspension
        await api.put(`/admin/users/${targetId}/reinstate`);
        setUsers(users.map(u => u._id === targetId ? { ...u, status: prevStatus } : u));
      });
      setShowDetailModal(false);
    } catch (err) {
      setUsers(users.map(u => u._id === targetId ? { ...u, status: prevStatus } : u));
      Alert.alert('Error', err.response?.data?.error || 'Failed to suspend user.');
    } finally {
      setProcessing(false);
    }
  };

  // Ban User (Destructive)
  const openBanModal = () => {
    setConfirmModal({
      visible: true,
      title: `Ban ${selectedUser.name}?`,
      targetName: `${selectedUser.name} (${selectedUser.email})`,
      consequence: 'This account will be permanently banned from NestCU. The user will be logged out immediately and their email will be permanently blocked from registering again.',
      actionLabel: 'Confirm Permanent Ban',
      requireReason: true,
      reasonPlaceholder: 'Reason for permanent ban (minimum 5 characters)...',
      requirePassword: true,
      loading: false,
      onConfirm: async ({ reason, password }) => {
        setConfirmModal(prev => ({ ...prev, loading: true }));
        const prevStatus = selectedUser.status;
        const targetId = selectedUser._id;
        setUsers(users.map(u => u._id === targetId ? { ...u, status: 'banned' } : u));

        try {
          await api.put(`/admin/users/${targetId}/ban`, { reason, password });
          setConfirmModal(prev => ({ ...prev, visible: false, loading: false }));
          setShowDetailModal(false);
          showUndoToast(`Permanently banned ${selectedUser.name}`, async () => {
            // Undo ban
            await api.put(`/admin/users/${targetId}/reinstate`);
            setUsers(users.map(u => u._id === targetId ? { ...u, status: prevStatus } : u));
          });
        } catch (err) {
          setUsers(users.map(u => u._id === targetId ? { ...u, status: prevStatus } : u));
          setConfirmModal(prev => ({ ...prev, loading: false }));
          Alert.alert('Error', err.response?.data?.error || 'Failed to ban user.');
        }
      }
    });
  };

  // Reinstate User
  const handleReinstate = async () => {
    const targetId = selectedUser._id;
    const prevStatus = selectedUser.status;

    // Optimistic update
    setUsers(users.map(u => u._id === targetId ? { ...u, status: 'active' } : u));
    setShowDetailModal(false);

    try {
      await api.put(`/admin/users/${targetId}/reinstate`, { reason: 'Account reinstated by admin' });
      showUndoToast(`Reinstated account for ${selectedUser.name}`);
    } catch (err) {
      setUsers(users.map(u => u._id === targetId ? { ...u, status: prevStatus } : u));
      Alert.alert('Error', err.response?.data?.error || 'Failed to reinstate user.');
    }
  };

  // Render User Card
  const renderUserRow = ({ item }) => {
    return (
      <TouchableOpacity 
        style={[styles.userRow, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}
        onPress={() => openUserDetail(item)}
      >
        <ExpoImage
          source={item.avatarUrl ? { uri: item.avatarUrl } : require('../../../assets/placeholder-avatar.png')}
          style={styles.userAvatar}
        />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={[styles.userName, { color: activeColors.text }]}>{item.name}</Text>
            {item.role === 'admin' && (
              <View style={styles.adminRoleBadge}>
                <Text style={styles.adminRoleText}>ADMIN</Text>
              </View>
            )}
          </View>
          <Text style={styles.userEmail} numberOfLines={1}>{item.email}</Text>
          <Text style={styles.userDept}>{item.department || 'N/A'} · {item.yearOfStudy || 'N/A'}</Text>
        </View>

        <View style={styles.rightContainer}>
          <AdminStatusBadge status={item.status} size="small" />
          <Text style={styles.joinDate}>
            Joined {new Date(item.createdAt).toLocaleDateString([], { month: 'short', year: '2-digit' })}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: activeColors.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: activeColors.surface, borderBottomColor: activeColors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Feather name="arrow-left" size={24} color={activeColors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: activeColors.text }]}>User Management</Text>
        <TouchableOpacity onPress={onRefresh} style={styles.backBtn}>
          <Feather name="refresh-cw" size={18} color={activeColors.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* Search Input */}
      <View style={[styles.searchContainer, { backgroundColor: activeColors.surface }]}>
        <View style={[styles.searchWrapper, { backgroundColor: activeColors.background }]}>
          <Feather name="search" size={18} color={activeColors.textSecondary} />
          <TextInput
            placeholder="Search student by name or email..."
            value={search}
            onChangeText={setSearch}
            onSubmitEditing={handleSearchSubmit}
            style={[styles.searchInput, { color: activeColors.text }]}
            placeholderTextColor={activeColors.textSecondary}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => { setSearch(''); setLoading(true); fetchUsers(1, false); }}>
              <Feather name="x" size={18} color={activeColors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Status Filters */}
      <View style={[styles.filtersWrapper, { backgroundColor: activeColors.surface }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filtersScroll}>
          {STATUS_FILTERS.map((filter) => {
            const isActive = statusFilter === filter.id;
            return (
              <TouchableOpacity
                key={filter.id}
                onPress={() => setStatusFilter(filter.id)}
                style={[
                  styles.filterChip,
                  isActive 
                    ? [styles.filterChipActive, { backgroundColor: activeColors.primary, borderColor: activeColors.primary }] 
                    : { backgroundColor: activeColors.background, borderColor: activeColors.border }
                ]}
              >
                <Text style={[
                  styles.filterChipText,
                  isActive ? { color: '#fff' } : { color: activeColors.textSecondary }
                ]}>
                  {filter.label}
                </Text>
              </TouchableOpacity>
            );
          })}
          {ROLE_FILTERS.map((filter) => {
            const isActive = roleFilter === filter.id;
            return (
              <TouchableOpacity
                key={filter.id}
                onPress={() => setRoleFilter(filter.id)}
                style={[
                  styles.filterChip,
                  isActive 
                    ? [styles.filterChipActive, { backgroundColor: '#8B5CF6', borderColor: '#8B5CF6' }] 
                    : { backgroundColor: activeColors.background, borderColor: activeColors.border }
                ]}
              >
                <Text style={[
                  styles.filterChipText,
                  isActive ? { color: '#fff' } : { color: activeColors.textSecondary }
                ]}>
                  {filter.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* User List */}
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={users}
          keyExtractor={(item) => item._id}
          renderItem={renderUserRow}
          contentContainerStyle={styles.listContainer}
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
              icon="users"
              title="No Users Found"
              subtitle="No student accounts match the search or filter query."
            />
          }
        />
      )}

      {/* Upgraded User Detail Modal */}
      <Modal visible={showDetailModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: activeColors.surface }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: activeColors.text }]}>User Profile</Text>
              <TouchableOpacity onPress={() => setShowDetailModal(false)}>
                <Feather name="x" size={24} color={activeColors.text} />
              </TouchableOpacity>
            </View>

            {selectedUser && (
              <ScrollView showsVerticalScrollIndicator={false}>
                {/* Profile Header */}
                <View style={styles.detailsHeader}>
                  <ExpoImage
                    source={selectedUser.avatarUrl ? { uri: selectedUser.avatarUrl } : require('../../../assets/placeholder-avatar.png')}
                    style={styles.detailAvatar}
                  />
                  <Text style={[styles.detailName, { color: activeColors.text }]}>{selectedUser.name}</Text>
                  <Text style={styles.detailEmail}>{selectedUser.email}</Text>
                  <Text style={styles.detailSub}>{selectedUser.department} · {selectedUser.yearOfStudy}</Text>
                  
                  <View style={{ marginTop: 4 }}>
                    <AdminStatusBadge status={selectedUser.status} />
                  </View>
                </View>

                {/* Repeat Offender Alert */}
                {userDetailData?.isRepeatOffender && (
                  <View style={styles.offenderBox}>
                    <Feather name="alert-triangle" size={18} color="#DC2626" />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.offenderTitle}>⚠️ REPEAT OFFENDER</Text>
                      <Text style={styles.offenderDesc}>
                        This student has received {userDetailData.warningsCount} warnings. Account suspension is recommended.
                      </Text>
                    </View>
                  </View>
                )}

                {/* Account Metadata Grid */}
                <Text style={styles.sectionHeader}>Account Activity</Text>
                <View style={styles.metaGrid}>
                  <View style={styles.metaCard}>
                    <Text style={styles.metaNumber}>{userDetailData?.listingsCount?.rides || 0}</Text>
                    <Text style={styles.metaLabel}>Rides Offered</Text>
                  </View>
                  <View style={styles.metaCard}>
                    <Text style={styles.metaNumber}>{userDetailData?.listingsCount?.hostels || 0}</Text>
                    <Text style={styles.metaLabel}>Hostels</Text>
                  </View>
                  <View style={styles.metaCard}>
                    <Text style={styles.metaNumber}>{userDetailData?.listingsCount?.books || 0}</Text>
                    <Text style={styles.metaLabel}>Books Sold</Text>
                  </View>
                  <View style={styles.metaCard}>
                    <Text style={styles.metaNumber}>{userDetailData?.listingsCount?.tech || 0}</Text>
                    <Text style={styles.metaLabel}>Tech Items</Text>
                  </View>
                </View>

                {/* Reports & Moderation History */}
                <Text style={styles.sectionHeader}>Moderation Record</Text>
                <View style={styles.recordBox}>
                  <View style={styles.recordRow}>
                    <Text style={styles.recordLabel}>Official Warnings:</Text>
                    <Text style={[styles.recordVal, { color: userDetailData?.warningsCount ? colors.warning : colors.accent }]}>
                      {userDetailData?.warningsCount || 0}
                    </Text>
                  </View>
                  <View style={styles.recordRow}>
                    <Text style={styles.recordLabel}>Reports Against User:</Text>
                    <Text style={[styles.recordVal, { color: userDetailData?.reportsAgainstCount ? colors.danger : colors.accent }]}>
                      {userDetailData?.reportsAgainstCount || 0}
                    </Text>
                  </View>
                  <View style={styles.recordRow}>
                    <Text style={styles.recordLabel}>Reports Filed By User:</Text>
                    <Text style={styles.recordVal}>{userDetailData?.reportsFiledCount || 0}</Text>
                  </View>
                  <View style={styles.recordRow}>
                    <Text style={styles.recordLabel}>Registration Date:</Text>
                    <Text style={styles.recordVal}>{new Date(selectedUser.createdAt).toLocaleDateString()}</Text>
                  </View>
                </View>

                {/* Moderation Actions Guard */}
                {isSelf ? (
                  <View style={styles.guardNotice}>
                    <Feather name="shield" size={16} color={colors.primary} />
                    <Text style={styles.guardText}>You cannot perform moderation actions on your own administrator account.</Text>
                  </View>
                ) : isTargetAdmin ? (
                  <View style={styles.guardNotice}>
                    <Feather name="shield" size={16} color={colors.primary} />
                    <Text style={styles.guardText}>Moderation actions cannot be performed on fellow administrators.</Text>
                  </View>
                ) : (
                  <View style={styles.moderationGrid}>
                    {/* Warn Action */}
                    <TouchableOpacity 
                      onPress={() => setShowWarnModal(true)}
                      style={[styles.modBtn, { backgroundColor: colors.warning }]}
                    >
                      <Feather name="alert-triangle" size={16} color="#fff" />
                      <Text style={styles.modBtnText}>Warn</Text>
                    </TouchableOpacity>

                    {/* Suspend Action */}
                    <TouchableOpacity 
                      onPress={() => setShowSuspendModal(true)}
                      style={[styles.modBtn, { backgroundColor: '#EA580C' }]}
                    >
                      <Feather name="clock" size={16} color="#fff" />
                      <Text style={styles.modBtnText}>Suspend</Text>
                    </TouchableOpacity>

                    {/* Ban Action */}
                    <TouchableOpacity 
                      onPress={openBanModal}
                      style={[styles.modBtn, { backgroundColor: colors.danger }]}
                    >
                      <Feather name="slash" size={16} color="#fff" />
                      <Text style={styles.modBtnText}>Ban</Text>
                    </TouchableOpacity>

                    {/* Reinstate Action (visible if suspended or banned) */}
                    {(selectedUser.status === 'suspended' || selectedUser.status === 'banned') && (
                      <TouchableOpacity 
                        onPress={handleReinstate}
                        style={[styles.modBtn, { backgroundColor: colors.accent }]}
                      >
                        <Feather name="check-circle" size={16} color="#fff" />
                        <Text style={styles.modBtnText}>Reinstate</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                )}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* Warn Modal */}
      <Modal visible={showWarnModal} transparent animationType="slide">
        <View style={styles.subModalOverlay}>
          <View style={styles.subModalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Send Official Warning</Text>
              <TouchableOpacity onPress={() => setShowWarnModal(false)}>
                <Feather name="x" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>
            <Text style={styles.label}>Reason for Warning (Required, min 5 chars)</Text>
            <TextInput
              placeholder="e.g. Inappropriate messages sent in marketplace..."
              value={warnReason}
              onChangeText={setWarnReason}
              style={styles.input}
              placeholderTextColor={colors.textTertiary}
            />
            <TouchableOpacity 
              onPress={handleWarn}
              disabled={processing}
              style={styles.actionBtn}
            >
              {processing ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.actionBtnText}>Send Warning</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Suspend Modal */}
      <Modal visible={showSuspendModal} transparent animationType="slide">
        <View style={styles.subModalOverlay}>
          <View style={styles.subModalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Suspend Account</Text>
              <TouchableOpacity onPress={() => setShowSuspendModal(false)}>
                <Feather name="x" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>
            <Text style={styles.label}>Suspension Duration (Days)</Text>
            <TextInput
              value={suspendDays}
              onChangeText={setSuspendDays}
              keyboardType="number-pad"
              style={styles.input}
              placeholderTextColor={colors.textTertiary}
            />
            <TouchableOpacity 
              onPress={handleSuspend}
              disabled={processing}
              style={[styles.actionBtn, { backgroundColor: '#EA580C' }]}
            >
              {processing ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.actionBtnText}>Confirm Suspension</Text>}
            </TouchableOpacity>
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
  searchContainer: { paddingHorizontal: spacing.base, paddingTop: spacing.base, paddingBottom: spacing.xs },
  searchWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radii.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border
  },
  searchInput: { flex: 1, ...typography.body },
  filtersWrapper: { maxHeight: 50, marginBottom: spacing.xs },
  filtersScroll: { paddingHorizontal: spacing.base, alignItems: 'center', gap: spacing.xs },
  filterChip: {
    paddingHorizontal: spacing.base,
    paddingVertical: 6,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  filterChipActive: { backgroundColor: colors.primary },
  filterChipText: { ...typography.caption, fontWeight: '700' },
  listContainer: { padding: spacing.base, paddingBottom: 60 },
  userRow: {
    flexDirection: 'row',
    padding: spacing.base,
    borderRadius: radii.md,
    borderWidth: 1,
    marginBottom: spacing.sm,
    alignItems: 'center',
    gap: spacing.base,
    ...shadows.sm
  },
  userAvatar: { width: 44, height: 44, borderRadius: 22 },
  userName: { ...typography.body, fontWeight: '700' },
  adminRoleBadge: {
    backgroundColor: '#8B5CF620',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  adminRoleText: { fontSize: 9, fontWeight: '800', color: '#7C3AED' },
  userEmail: { fontSize: 11, color: colors.textTertiary },
  userDept: { ...typography.caption, color: colors.textSecondary },
  rightContainer: { alignItems: 'flex-end', gap: spacing.xs },
  joinDate: { fontSize: 9, color: colors.textTertiary },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: spacing.base },
  modalContent: { padding: spacing.lg, borderRadius: radii.lg, maxHeight: '85%', ...shadows.md },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.sm },
  modalTitle: { ...typography.h3, fontWeight: '700' },
  detailsHeader: { alignItems: 'center', gap: spacing.xs, borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: spacing.base, marginBottom: spacing.sm },
  detailAvatar: { width: 64, height: 64, borderRadius: 32, borderWidth: 2, borderColor: colors.primary },
  detailName: { ...typography.h4, fontWeight: '700' },
  detailEmail: { ...typography.body, color: colors.textTertiary },
  detailSub: { ...typography.body, color: colors.textSecondary },
  offenderBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: radii.md,
    padding: spacing.sm,
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
    marginBottom: spacing.base,
  },
  offenderTitle: { fontSize: 11, fontWeight: '800', color: '#B91C1C' },
  offenderDesc: { fontSize: 10, color: '#991B1B', lineHeight: 14, marginTop: 1 },
  sectionHeader: { ...typography.caption, fontWeight: '800', color: colors.textSecondary, textTransform: 'uppercase', marginBottom: spacing.xs },
  metaGrid: { flexDirection: 'row', gap: spacing.xs, marginBottom: spacing.base },
  metaCard: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: radii.md,
    padding: spacing.sm,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  metaNumber: { fontSize: 16, fontWeight: '800', color: colors.text },
  metaLabel: { fontSize: 9, fontWeight: '700', color: colors.textSecondary, marginTop: 2, textAlign: 'center' },
  recordBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: radii.md,
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.base,
    gap: 4,
  },
  recordRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  recordLabel: { fontSize: 11, color: colors.textSecondary },
  recordVal: { fontSize: 11, fontWeight: '700', color: colors.text },
  guardNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: '#EFF6FF',
    padding: spacing.base,
    borderRadius: radii.md,
    marginTop: spacing.xs,
  },
  guardText: { fontSize: 11, color: colors.primary, flex: 1, lineHeight: 16 },
  moderationGrid: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.sm },
  modBtn: { flex: 1, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 4, paddingVertical: spacing.sm + 2, borderRadius: radii.md },
  modBtnText: { ...typography.caption, color: '#fff', fontWeight: '700' },
  subModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  subModalContent: { backgroundColor: '#FFFFFF', padding: spacing.lg, borderTopLeftRadius: radii.lg, borderTopRightRadius: radii.lg, gap: spacing.base },
  label: { ...typography.caption, fontWeight: '700', color: colors.textSecondary },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, padding: spacing.sm, ...typography.body, color: colors.text },
  actionBtn: { backgroundColor: colors.primary, paddingVertical: spacing.base, borderRadius: radii.md, alignItems: 'center' },
  actionBtnText: { ...typography.body, color: '#fff', fontWeight: '700' }
});
