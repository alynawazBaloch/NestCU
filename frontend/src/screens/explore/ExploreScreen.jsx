import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  StatusBar,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Feather } from '@expo/vector-icons';
import { colors, typography, radii, shadows } from '../../theme';
import { useTheme } from '../../context/ThemeContext';
import api, { isRequestCanceled, retryOnNetworkError } from '../../utils/api';
import { fetchWithCache } from '../../utils/queryCache';
import { useTabBarScroll } from '../../context/TabBarScrollContext';
import { triggerHaptic } from '../../utils/haptics';
import GlassCard from '../../components/glass/GlassCard';
import FilterChip from '../../components/animated/FilterChip';
import PillSearchBar from '../../components/common/PillSearchBar';
import CommandPaletteModal from '../../components/common/CommandPaletteModal';
import SkeletonShimmer from '../../components/animated/SkeletonShimmer';

const MODULE_FILTERS = [
  { key: 'all', label: 'All Items' },
  { key: 'ride', label: '🚗 Rides' },
  { key: 'hostel', label: '🏠 Hostels' },
  { key: 'book', label: '📚 Books' },
  { key: 'tech', label: '💻 Tech' },
];

const MODULE_THEMES = {
  ride: {
    label: 'Ride',
    icon: 'navigation',
    badgeBg: '#EFF6FF',
    badgeText: '#2563EB',
    gradient: ['#2563EB', '#1D4ED8'],
  },
  hostel: {
    label: 'Hostel',
    icon: 'home',
    badgeBg: '#ECFDF5',
    badgeText: '#059669',
    gradient: ['#059669', '#047857'],
  },
  book: {
    label: 'Book',
    icon: 'book',
    badgeBg: '#F5F3FF',
    badgeText: '#7C3AED',
    gradient: ['#7C3AED', '#6D28D9'],
  },
  tech: {
    label: 'Tech',
    icon: 'cpu',
    badgeBg: '#FFFBEB',
    badgeText: '#D97706',
    gradient: ['#D97706', '#B45309'],
  },
};

function formatRelativeTime(dateStr) {
  if (!dateStr) return '';
  const now = new Date();
  const date = new Date(dateStr);
  const diffSecs = Math.floor((now - date) / 1000);

  if (diffSecs < 60) return 'Just now';
  const diffMins = Math.floor(diffSecs / 60);
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export default function ExploreScreen({ navigation }) {
  const { isDark, colors: themeColors } = useTheme();
  const { handleTabBarScroll } = useTabBarScroll();
  const [items, setItems] = useState([]);
  const [selectedModule, setSelectedModule] = useState('all');
  const [cursor, setCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const abortControllerRef = useRef(null);

  // Fetch feed items
  const fetchFeed = useCallback(async (isRefresh = false, mod = selectedModule, cur = null) => {
    if (!cur && abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = !cur ? new AbortController() : null;
    if (controller) {
      abortControllerRef.current = controller;
    }

    if (isRefresh) {
      setRefreshing(true);
      setError(null);
    } else if (cur) {
      setLoadingMore(true);
    } else {
      setError(null);
    }

    try {
      let url = `/explore?module=${mod}&limit=20`;
      if (cur) {
        url += `&cursor=${cur}`;
      }

      if (!cur) {
        await fetchWithCache(
          `explore:${mod}`,
          async () => {
            const res = await retryOnNetworkError(
              () => api.get(url, { signal: controller?.signal }),
              { retries: 1, delayMs: 800, signal: controller?.signal }
            );
            return {
              items: res.data.items || [],
              nextCursor: res.data.nextCursor || null,
              hasMore: Boolean(res.data.hasMore),
            };
          },
          {
            onData: (cached) => {
              if (controller?.signal?.aborted) return;
              setItems(cached?.items || []);
              setCursor(cached?.nextCursor || null);
              setHasMore(Boolean(cached?.hasMore));
              setError(null);
              setLoadingInitial(false);
            },
          }
        );
      } else {
        const res = await retryOnNetworkError(() => api.get(url), { retries: 1, delayMs: 800 });
        const newItems = res.data.items || [];
        const nextCur = res.data.nextCursor || null;
        const more = Boolean(res.data.hasMore);

        setItems(prev => [...prev, ...newItems]);
        setCursor(nextCur);
        setHasMore(more);
      }
    } catch (err) {
      if (isRequestCanceled(err) || controller?.signal?.aborted) {
        return;
      }
      console.warn('Explore feed error:', err?.message || err);
      setError(err?.response?.data?.error || 'Failed to load explore feed. Please try again.');
    } finally {
      if (!controller || !controller.signal.aborted) {
        setLoadingInitial(false);
        setLoadingMore(false);
        setRefreshing(false);
      }
    }
  }, [selectedModule]);

  // Initial load or module switch
  useEffect(() => {
    setCursor(null);
    setHasMore(false);
    fetchFeed(false, selectedModule, null);
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [selectedModule, fetchFeed]);

  const handleRefresh = () => {
    triggerHaptic('impactLight');
    fetchFeed(true, selectedModule, null);
  };

  const handleLoadMore = () => {
    if (hasMore && !loadingMore && !loadingInitial && cursor) {
      fetchFeed(false, selectedModule, cursor);
    }
  };

  const handleCardPress = (item) => {
    triggerHaptic('selection');
    switch (item.type) {
      case 'ride':
        navigation.navigate('RideDetail', { id: item.id });
        break;
      case 'hostel':
        navigation.navigate('HostelDetail', { id: item.id });
        break;
      case 'book':
        navigation.navigate('BookDetail', { id: item.id });
        break;
      case 'tech':
        navigation.navigate('TechItemDetail', { id: item.id });
        break;
      default:
        break;
    }
  };

  // Render Card Item
  const renderItem = ({ item }) => {
    const theme = MODULE_THEMES[item.type] || MODULE_THEMES.book;
    const timeAgo = formatRelativeTime(item.createdAt);

    return (
      <TouchableOpacity
        activeOpacity={0.88}
        onPress={() => handleCardPress(item)}
        style={styles.cardTouchable}
      >
        <GlassCard style={[styles.cardWrap, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
          <View style={styles.cardContent}>
            {/* Visual Media Thumbnail */}
            <View style={[styles.thumbnailContainer, { backgroundColor: themeColors.surfaceAlt }]}>
              {item.imageUrl ? (
                <ExpoImage
                  source={{ uri: item.imageUrl }}
                  style={styles.thumbnailImage}
                  contentFit="cover"
                  transition={200}
                />
              ) : (
                <LinearGradient
                  colors={theme.gradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.thumbnailFallback}
                >
                  <Feather name={theme.icon} size={28} color="rgba(255,255,255,0.8)" />
                </LinearGradient>
              )}

              {/* Module Tag Badge */}
              <View style={[styles.moduleBadge, { backgroundColor: theme.badgeBg }]}>
                <Feather name={theme.icon} size={11} color={theme.badgeText} style={{ marginRight: 4 }} />
                <Text style={[styles.moduleBadgeText, { color: theme.badgeText }]}>
                  {theme.label}
                </Text>
              </View>
            </View>

            {/* Info Column */}
            <View style={styles.infoCol}>
              <View style={styles.infoHeaderRow}>
                <Text style={[styles.titleText, { color: themeColors.text }]} numberOfLines={2}>
                  {item.title}
                </Text>
              </View>

              <Text style={[styles.subtitleText, { color: themeColors.textSecondary }]} numberOfLines={1}>
                {item.subtitle}
              </Text>

              <View style={styles.cardFooter}>
                {item.price !== null && item.price !== undefined ? (
                  <View style={[styles.priceBadge, { backgroundColor: themeColors.surfaceAlt, borderColor: themeColors.border }]}>
                    <Text style={[styles.priceLabel, { color: themeColors.text }]}>
                      {typeof item.price === 'number'
                        ? item.type === 'hostel'
                          ? `PKR ${item.price.toLocaleString()}/mo`
                          : `PKR ${item.price.toLocaleString()}`
                        : item.price}
                    </Text>
                  </View>
                ) : (
                  <View />
                )}

                {timeAgo ? (
                  <Text style={[styles.timeAgoText, { color: themeColors.textTertiary }]}>{timeAgo}</Text>
                ) : null}
              </View>
            </View>
          </View>
        </GlassCard>
      </TouchableOpacity>
    );
  };

  // Render Skeleton Placeholders
  const renderSkeletons = () => (
    <View style={styles.skeletonContainer}>
      {[1, 2, 3, 4].map(idx => (
        <View key={idx} style={[styles.skeletonCard, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
          <SkeletonShimmer width={100} height={100} style={{ borderRadius: radii.md }} />
          <View style={{ flex: 1, marginLeft: 14, gap: 8 }}>
            <SkeletonShimmer width="40%" height={14} style={{ borderRadius: radii.sm }} />
            <SkeletonShimmer width="90%" height={18} style={{ borderRadius: radii.sm }} />
            <SkeletonShimmer width="60%" height={14} style={{ borderRadius: radii.sm }} />
            <SkeletonShimmer width="35%" height={20} style={{ borderRadius: radii.md, marginTop: 4 }} />
          </View>
        </View>
      ))}
    </View>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: themeColors.background }]} edges={['top']}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={themeColors.background} />

      {/* Header Section */}
      <View style={styles.header}>
        <View>
          <Text style={[styles.screenTitle, { color: themeColors.text }]}>Explore</Text>
          <Text style={[styles.screenSub, { color: themeColors.textSecondary }]}>Everything happening on campus</Text>
        </View>
        <TouchableOpacity
          style={[styles.searchIconBtn, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}
          onPress={() => setShowCommandPalette(true)}
          activeOpacity={0.8}
        >
          <Feather name="search" size={20} color={themeColors.text} />
        </TouchableOpacity>
      </View>

      {/* ⌘K Trigger Bar */}
      <View style={styles.searchBarSection}>
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => setShowCommandPalette(true)}
        >
          <View pointerEvents="none">
            <PillSearchBar
              placeholder="Search campus listings... (⌘K)"
              editable={false}
              onFilterPress={() => setShowCommandPalette(true)}
            />
          </View>
        </TouchableOpacity>
      </View>

      {/* Module Filter Chips */}
      <View style={[styles.filterBar, { borderBottomColor: themeColors.border }]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterScroll}
        >
          {MODULE_FILTERS.map(f => (
            <FilterChip
              key={f.key}
              label={f.label}
              selected={selectedModule === f.key}
              onPress={() => {
                if (selectedModule !== f.key) {
                  setSelectedModule(f.key);
                }
              }}
            />
          ))}
        </ScrollView>
      </View>

      {/* Main Feed Content */}
      {loadingInitial ? (
        renderSkeletons()
      ) : error ? (
        <View style={styles.errorBox}>
          <Feather name="alert-circle" size={48} color={colors.danger} />
          <Text style={[styles.errorTitle, { color: themeColors.text }]}>Could not load feed</Text>
          <Text style={[styles.errorSub, { color: themeColors.textSecondary }]}>{error}</Text>
          <TouchableOpacity
            style={[styles.retryBtn, { backgroundColor: themeColors.primary }]}
            onPress={() => fetchFeed(false, selectedModule, null)}
          >
            <Feather name="refresh-cw" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : items.length === 0 ? (
        <View style={styles.emptyBox}>
          <LinearGradient
            colors={isDark ? ['#1E293B', '#0F172A'] : ['#F1F5F9', '#E2E8F0']}
            style={styles.emptyIconCircle}
          >
            <Feather name="compass" size={42} color={themeColors.textSecondary} />
          </LinearGradient>
          <Text style={[styles.emptyTitle, { color: themeColors.text }]}>No active listings found</Text>
          <Text style={[styles.emptySub, { color: themeColors.textSecondary }]}>
            {selectedModule === 'all'
              ? 'Be the first to share a ride, textbook, or tech gadget on campus!'
              : `There are currently no active ${selectedModule} listings.`}
          </Text>
          <TouchableOpacity
            style={[styles.refreshEmptyBtn, { backgroundColor: isDark ? 'rgba(37, 99, 235, 0.2)' : '#EFF6FF' }]}
            onPress={handleRefresh}
          >
            <Feather name="refresh-cw" size={15} color={themeColors.primary} style={{ marginRight: 6 }} />
            <Text style={[styles.refreshEmptyBtnText, { color: themeColors.primary }]}>Refresh Feed</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={items}
          renderItem={renderItem}
          keyExtractor={(item) => `${item.type}-${item.id}`}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          onScroll={handleTabBarScroll}
          scrollEventThrottle={16}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              colors={['#2563EB']}
              tintColor="#2563EB"
            />
          }
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footerLoader}>
                <ActivityIndicator size="small" color="#2563EB" />
                <Text style={styles.footerLoaderText}>Loading more listings...</Text>
              </View>
            ) : hasMore ? (
              <View style={{ height: 30 }} />
            ) : (
              <View style={styles.endOfFeed}>
                <Text style={styles.endOfFeedText}>You're all caught up ✨</Text>
              </View>
            )
          }
        />
      )}

      {/* ⌘K Command Palette Modal */}
      <CommandPaletteModal
        visible={showCommandPalette}
        onClose={() => setShowCommandPalette(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 10,
  },
  screenTitle: {
    ...typography.h1,
    fontSize: 28,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.5,
  },
  screenSub: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
    marginTop: 2,
  },
  searchIconBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBarSection: {
    paddingHorizontal: 20,
    marginTop: 6,
    marginBottom: 10,
  },
  filterBar: {
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    paddingBottom: 12,
  },
  filterScroll: {
    paddingHorizontal: 20,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 118,
  },
  cardTouchable: {
    marginBottom: 12,
  },
  cardWrap: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...shadows.card,
  },
  cardContent: {
    flexDirection: 'row',
    padding: 12,
    alignItems: 'center',
  },
  thumbnailContainer: {
    width: 104,
    height: 104,
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#F1F5F9',
  },
  thumbnailImage: {
    width: '100%',
    height: '100%',
  },
  thumbnailFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  moduleBadge: {
    position: 'absolute',
    top: 6,
    left: 6,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radii.full,
    ...shadows.card,
  },
  moduleBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  infoCol: {
    flex: 1,
    marginLeft: 14,
    justifyContent: 'space-between',
    minHeight: 100,
  },
  infoHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  titleText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 20,
  },
  subtitleText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
    marginTop: 4,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
  },
  priceBadge: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.sm,
  },
  priceLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
  },
  timeAgoText: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '500',
  },
  skeletonContainer: {
    paddingHorizontal: 20,
    paddingTop: 16,
    gap: 14,
  },
  skeletonCard: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  errorBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30,
    gap: 10,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 6,
  },
  errorSub: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#181A1F',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: radii.full,
    marginTop: 10,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  emptyBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 8,
  },
  emptyIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  emptySub: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 280,
  },
  refreshEmptyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: radii.full,
    marginTop: 12,
  },
  refreshEmptyBtnText: {
    color: '#2563EB',
    fontSize: 13,
    fontWeight: '700',
  },
  footerLoader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 18,
    gap: 8,
  },
  footerLoaderText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
  endOfFeed: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  endOfFeedText: {
    fontSize: 12,
    color: '#94A3B8',
    fontWeight: '600',
    letterSpacing: 0.2,
  },
});
