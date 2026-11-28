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
import { colors, spacing, typography, radii, getTheme } from '../../theme';
import api from '../../utils/api';
import { useAuthStore } from '../../store/authStore';

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'rides', label: 'Rides' },
  { id: 'books', label: 'Books' },
  { id: 'tech', label: 'Tech' }
];

export default function TransactionHistoryScreen({ navigation }) {
  const { isDark } = useAuthStore();
  const theme = getTheme(isDark);
  const activeColors = theme.colors;
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [history, setHistory] = useState([]);
  const [activeTab, setActiveTab] = useState('all');
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const fetchHistory = async (tab, pageNum = 1, append = false) => {
    try {
      const moduleParam = tab === 'all' ? '' : tab;
      const res = await api.get(`/profile/history?module=${moduleParam}&page=${pageNum}&limit=15`);
      const newItems = res.data.history || [];
      if (append) {
        setHistory(prev => [...prev, ...newItems]);
      } else {
        setHistory(newItems);
      }
      setHasMore(Boolean(res.data.hasMore));
      setPage(pageNum);
    } catch (err) {
      console.error('Error fetching history:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    setPage(1);
    fetchHistory(activeTab, 1, false);
  }, [activeTab]);

  const onRefresh = () => {
    setRefreshing(true);
    setPage(1);
    fetchHistory(activeTab, 1, false);
  };

  const handleLoadMore = () => {
    if (!hasMore || loadingMore || loading) return;
    setLoadingMore(true);
    fetchHistory(activeTab, page + 1, true);
  };

  const getModuleIcon = (module) => {
    switch (module) {
      case 'rides': return 'navigation';
      case 'books': return 'book';
      case 'tech': return 'cpu';
      default: return 'file-text';
    }
  };

  const handleCardPress = (item) => {
    if (item.isDeleted || item.statusCode === 'cancelled' || item.status === 'Unavailable') {
      Alert.alert('Unavailable', 'This item is no longer available.');
      return;
    }
    // Navigate to appropriate detail screen
    if (item.module === 'rides') {
      navigation.navigate('RideDetail', { id: item._id });
    } else if (item.module === 'books') {
      navigation.navigate('BookDetail', { id: item._id });
    } else if (item.module === 'tech') {
      navigation.navigate('TechItemDetail', { id: item._id });
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: activeColors.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: activeColors.surface, borderBottomColor: activeColors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Feather name="arrow-left" size={24} color={activeColors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: activeColors.text }]}>Transaction History</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Tabs Row */}
      <View style={[styles.tabsWrapper, { backgroundColor: activeColors.surface, borderBottomColor: activeColors.border }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsScroll}>
          {TABS.map((tab) => {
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
                  isActive ? [styles.tabChipTextActive, { color: '#fff' }] : { color: activeColors.textSecondary }
                ]}>
                  {tab.label}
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
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          {history.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Feather name="folder" size={48} color={activeColors.textTertiary} />
              <Text style={[styles.emptyText, { color: activeColors.textSecondary }]}>No transactions found for this module.</Text>
            </View>
          ) : (
            <View style={styles.timeline}>
              {history.map((item, index) => (
                <TouchableOpacity
                  key={index}
                  style={[styles.timelineCard, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}
                  onPress={() => handleCardPress(item)}
                  activeOpacity={0.8}
                >
                  <View style={styles.timelineIconWrapper}>
                    <View style={[styles.iconBg, { backgroundColor: activeColors.primary + '15' }]}>
                      <Feather name={getModuleIcon(item.module)} size={16} color={activeColors.primary} />
                    </View>
                    {index < history.length - 1 && <View style={[styles.timelineLine, { backgroundColor: activeColors.border }]} />}
                  </View>
                  
                  <View style={styles.cardContent}>
                    <View style={styles.titleRow}>
                      <Text style={[styles.cardTitle, { color: activeColors.text }]} numberOfLines={1}>{item.title}</Text>
                      <View style={styles.statusBadge}>
                        <Text style={styles.statusText}>{item.status || 'Active'}</Text>
                      </View>
                    </View>
                    <Text style={[styles.cardDesc, { color: activeColors.textSecondary }]} numberOfLines={2}>{item.description}</Text>
                    <Text style={[styles.cardDate, { color: activeColors.textTertiary }]}>
                      {new Date(item.date).toLocaleDateString([], {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric'
                      })}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}

              {hasMore && (
                <TouchableOpacity
                  style={[styles.loadMoreBtn, { borderColor: activeColors.border, backgroundColor: activeColors.surface }]}
                  onPress={handleLoadMore}
                  disabled={loadingMore}
                >
                  {loadingMore ? (
                    <ActivityIndicator size="small" color={activeColors.primary} />
                  ) : (
                    <Text style={[styles.loadMoreText, { color: activeColors.primary }]}>Load More History</Text>
                  )}
                </TouchableOpacity>
              )}
            </View>
          )}
        </ScrollView>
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
    justifyContent: 'space-between',
    padding: spacing.base,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface
  },
  backBtn: { padding: spacing.xs },
  headerTitle: { ...typography.h3, color: colors.text, fontWeight: '700' },
  tabsWrapper: { maxHeight: 52, marginVertical: spacing.xs },
  tabsScroll: { paddingHorizontal: spacing.base, alignItems: 'center', gap: spacing.sm },
  tabChip: {
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.xs,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border
  },
  tabChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary
  },
  tabChipText: { ...typography.body, color: colors.textSecondary, fontWeight: '600' },
  tabChipTextActive: { color: '#fff' },
  scrollContent: { padding: spacing.base },
  emptyContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: 80 },
  emptyText: { ...typography.body, color: colors.textSecondary, marginTop: spacing.base },
  timeline: { paddingLeft: spacing.xs },
  timelineCard: {
    flexDirection: 'row',
    marginBottom: spacing.base,
    gap: spacing.base
  },
  timelineIconWrapper: {
    alignItems: 'center',
    width: 32
  },
  iconBg: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center'
  },
  timelineLine: {
    flex: 1,
    width: 2,
    backgroundColor: colors.border,
    marginTop: spacing.xs
  },
  cardContent: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.base
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
    gap: spacing.xs
  },
  cardTitle: { ...typography.body, fontWeight: '700', color: colors.text, flex: 1 },
  statusBadge: {
    backgroundColor: colors.border,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.full
  },
  statusText: { fontSize: 10, fontWeight: '600', color: colors.textSecondary },
  cardDesc: { ...typography.body, color: colors.textSecondary, fontSize: 13, marginBottom: spacing.xs },
  cardDate: { ...typography.caption, color: colors.textTertiary },
  loadMoreBtn: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.base,
    borderRadius: radii.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.sm,
    marginBottom: spacing.base
  },
  loadMoreText: {
    ...typography.caption,
    fontWeight: '700'
  }
});
