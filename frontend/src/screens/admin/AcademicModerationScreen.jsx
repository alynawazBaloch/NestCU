import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Switch,
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { colors, spacing, typography, radii, shadows, getTheme } from '../../theme';
import api from '../../utils/api';
import { useAuthStore } from '../../store/authStore';
import AdminEmptyState from '../../components/admin/AdminEmptyState';
import DestructiveConfirmModal from '../../components/admin/DestructiveConfirmModal';
import UndoToast from '../../components/admin/UndoToast';

export default function AcademicModerationScreen({ navigation }) {
  const { isDark } = useAuthStore();
  const theme = getTheme(isDark);
  const activeColors = theme.colors;

  const [activeTab, setActiveTab] = useState('resources'); // 'resources', 'config'
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Exam Week Mode State
  const [examWeekMode, setExamWeekMode] = useState(false);
  const [resources, setResources] = useState([]);

  // Destructive Confirm Modal
  const [confirmModal, setConfirmModal] = useState({
    visible: false,
    title: '',
    targetName: '',
    consequence: '',
    actionLabel: 'Remove Post',
    requireReason: true,
    reasonPlaceholder: '',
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

  const fetchExamWeekMode = async () => {
    try {
      const res = await api.get('/admin/exam-week');
      setExamWeekMode(res.data.examWeekMode || false);
    } catch (err) {
      console.error('Error fetching exam week mode:', err);
    }
  };

  const fetchResources = async () => {
    try {
      const res = await api.get('/resources');
      setResources(res.data.resources || []);
    } catch (err) {
      console.error('Error fetching resources:', err);
    }
  };

  const loadData = async () => {
    setLoading(true);
    await Promise.all([fetchExamWeekMode(), fetchResources()]);
    setLoading(false);
    setRefreshing(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const handleToggleExamWeek = async (val) => {
    try {
      const res = await api.put('/admin/exam-week', { examWeekMode: val });
      setExamWeekMode(res.data.examWeekMode);
      showUndoToast(`Exam Week Mode is now ${res.data.examWeekMode ? 'ACTIVE' : 'INACTIVE'}`);
    } catch (err) {
      console.error('Error updating exam week mode:', err);
      Alert.alert('Error', 'Failed to toggle Exam Week Mode.');
    }
  };

  const handleToggleRecommend = async (id, currentVal) => {
    try {
      const res = await api.put(`/admin/resources/${id}/recommend`, {
        isRecommended: !currentVal
      });
      setResources(resources.map(r => r._id === id ? { ...r, isRecommended: res.data.resource.isRecommended } : r));
    } catch (err) {
      console.error('Error recommending resource:', err);
      Alert.alert('Error', 'Failed to update recommendation status.');
    }
  };

  const handleTogglePin = async (id, currentVal) => {
    try {
      const res = await api.put(`/admin/posts/${id}/pin`, {
        isPinned: !currentVal
      });
      const updatedItem = res.data.resource || res.data.post;
      setResources(resources.map(r => r._id === id ? { ...r, isPinned: updatedItem.isPinned } : r));
      showUndoToast(`Resource ${updatedItem.isPinned ? 'pinned to Exam Week' : 'unpinned'}`);
    } catch (err) {
      console.error('Error pinning resource:', err);
      Alert.alert('Error', 'Failed to update pin status.');
    }
  };

  const openRemoveModal = (item) => {
    setConfirmModal({
      visible: true,
      title: 'Remove Academic Resource',
      targetName: item.title,
      consequence: 'This file will be soft-deleted and removed from student access. The uploader will be notified with your reason.',
      actionLabel: 'Remove Resource',
      requireReason: true,
      reasonPlaceholder: 'Reason for removal (minimum 5 characters)...',
      loading: false,
      onConfirm: async ({ reason }) => {
        setConfirmModal(prev => ({ ...prev, loading: true }));
        try {
          await api.delete(`/admin/academic/posts/${item._id}`, {
            data: { reason }
          });
          setResources(resources.filter(r => r._id !== item._id));
          setConfirmModal(prev => ({ ...prev, visible: false, loading: false }));
          showUndoToast(`Removed "${item.title}"`);
        } catch (err) {
          setConfirmModal(prev => ({ ...prev, loading: false }));
          Alert.alert('Error', err.response?.data?.error || 'Failed to remove post.');
        }
      }
    });
  };

  const renderResourceItem = ({ item }) => {
    return (
      <View style={[styles.card, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}>
        <View style={styles.cardHeader}>
          <View style={styles.cardTitleCol}>
            <Text style={[styles.cardTitle, { color: activeColors.text }]} numberOfLines={1}>{item.title}</Text>
            <Text style={styles.cardSub}>{item.courseCode} · Semester {item.semester} · {item.type}</Text>
          </View>
          <View style={styles.badgeRow}>
            {item.isRecommended && (
              <View style={[styles.miniBadge, { backgroundColor: colors.accent + '18' }]}>
                <Text style={[styles.miniBadgeText, { color: colors.accent }]}>RECOMMENDED</Text>
              </View>
            )}
            {item.isPinned && (
              <View style={[styles.miniBadge, { backgroundColor: colors.warning + '18' }]}>
                <Text style={[styles.miniBadgeText, { color: colors.warning }]}>PINNED</Text>
              </View>
            )}
          </View>
        </View>

        <View style={styles.controlsRow}>
          {/* Recommend Switch */}
          <View style={styles.controlItem}>
            <Text style={styles.controlLabel}>Recommend</Text>
            <Switch
              value={item.isRecommended || false}
              onValueChange={() => handleToggleRecommend(item._id, item.isRecommended)}
              trackColor={{ false: colors.border, true: colors.accent }}
            />
          </View>

          {/* Pin Switch */}
          <View style={styles.controlItem}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Feather name="pin" size={13} color={colors.warning} />
              <Text style={styles.controlLabel}>Pin to Exam Week</Text>
            </View>
            <Switch
              value={item.isPinned || false}
              onValueChange={() => handleTogglePin(item._id, item.isPinned)}
              trackColor={{ false: colors.border, true: colors.warning }}
            />
          </View>

          {/* Remove Post Button */}
          <TouchableOpacity
            onPress={() => openRemoveModal(item)}
            style={styles.removeBtn}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          >
            <Feather name="trash-2" size={15} color={colors.danger} />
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
        <Text style={[styles.headerTitle, { color: activeColors.text }]}>Academic Moderation</Text>
        <TouchableOpacity onPress={onRefresh} style={styles.backBtn}>
          <Feather name="refresh-cw" size={18} color={activeColors.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* Tabs */}
      <View style={[styles.tabsRow, { backgroundColor: activeColors.surface, borderBottomColor: activeColors.border }]}>
        <TouchableOpacity 
          style={[styles.tabBtn, activeTab === 'resources' && [styles.tabBtnActive, { borderBottomColor: activeColors.primary }]]}
          onPress={() => setActiveTab('resources')}
        >
          <Text style={[styles.tabBtnText, activeTab === 'resources' && { color: activeColors.primary, fontWeight: '700' }]}>
            Resource Controls
          </Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={[styles.tabBtn, activeTab === 'config' && [styles.tabBtnActive, { borderBottomColor: activeColors.primary }]]}
          onPress={() => setActiveTab('config')}
        >
          <Text style={[styles.tabBtnText, activeTab === 'config' && { color: activeColors.primary, fontWeight: '700' }]}>
            Global Config
          </Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : activeTab === 'resources' ? (
        <FlatList
          data={resources}
          keyExtractor={(item) => item._id}
          renderItem={renderResourceItem}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            <AdminEmptyState
              icon="book-open"
              title="No Resources Available"
              subtitle="No academic resources found to moderate."
            />
          }
        />
      ) : (
        <ScrollView contentContainerStyle={styles.configContainer}>
          <View style={[styles.configCard, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}>
            <View style={styles.configHeader}>
              <Feather name="zap" size={22} color={colors.warning} style={{ marginRight: spacing.sm }} />
              <Text style={[styles.configTitle, { color: activeColors.text }]}>Exam Week Mode</Text>
            </View>
            <Text style={styles.configDesc}>
              Enabling this mode will immediately broadcast and display the Pinned Exam Resources banner on top of the Exam Prep & Study Files tab for all students.
            </Text>
            <View style={styles.configSwitchRow}>
              <Text style={[styles.switchStatusText, { color: activeColors.text }]}>
                Banner Status: {examWeekMode ? 'ACTIVE (DISPLAYING)' : 'INACTIVE (HIDDEN)'}
              </Text>
              <Switch
                value={examWeekMode}
                onValueChange={handleToggleExamWeek}
                trackColor={{ false: colors.border, true: colors.primary }}
              />
            </View>
          </View>
        </ScrollView>
      )}

      {/* Destructive Confirm Modal */}
      <DestructiveConfirmModal
        visible={confirmModal.visible}
        title={confirmModal.title}
        targetName={confirmModal.targetName}
        consequence={confirmModal.consequence}
        actionLabel={confirmModal.actionLabel}
        requireReason={confirmModal.requireReason}
        reasonPlaceholder={confirmModal.reasonPlaceholder}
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
  tabsRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: spacing.sm + 2,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabBtnActive: {
    borderBottomColor: colors.primary,
  },
  tabBtnText: { ...typography.body, color: colors.textSecondary, fontWeight: '600' },
  listContent: { padding: spacing.base, paddingBottom: 60 },
  card: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.base,
    marginBottom: spacing.base,
    ...shadows.sm,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: spacing.base },
  cardTitleCol: { flex: 1, marginRight: spacing.sm },
  cardTitle: { ...typography.body, fontWeight: '700' },
  cardSub: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  badgeRow: { flexDirection: 'row', gap: 4 },
  miniBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: radii.sm },
  miniBadgeText: { fontSize: 8, fontWeight: '800' },
  controlsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: spacing.base,
  },
  controlItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  controlLabel: { ...typography.caption, color: colors.textSecondary, fontWeight: '600' },
  removeBtn: {
    padding: spacing.xs,
    backgroundColor: '#FEF2F2',
    borderRadius: radii.sm,
  },
  configContainer: { padding: spacing.base },
  configCard: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.base,
    ...shadows.sm,
  },
  configHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  configTitle: { ...typography.h4, fontWeight: '700' },
  configDesc: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.base, fontSize: 13, lineHeight: 18 },
  configSwitchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: spacing.base,
  },
  switchStatusText: { ...typography.body, fontWeight: '700', fontSize: 12 },
});
