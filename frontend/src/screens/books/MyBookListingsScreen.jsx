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
import Animated, { FadeInRight, FadeInDown } from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import { colors, typography, spacing, radii, shadows } from '../../theme';
import api from '../../utils/api';
import { useAuthStore } from '../../store/authStore';
import SkeletonShimmer from '../../components/animated/SkeletonShimmer';
import Toast from '../../components/animated/Toast';
import BookCoverPlaceholder from '../../components/books/BookCoverPlaceholder';

export default function MyBookListingsScreen({ navigation }) {
  const { user: currentUser } = useAuthStore();
  const toastRef = useRef(null);

  const [activeTab, setActiveTab] = useState('available'); // 'available' | 'sold' | 'saved'
  const [books, setBooks] = useState([]);
  const [savedBooks, setSavedBooks] = useState([]);
  const [staleBooks, setStaleBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchStaleListings = async () => {
    try {
      const res = await api.get('/books/seller/stale-check');
      if (res.data?.hasStaleListings) {
        setStaleBooks(res.data.staleBooks || []);
      } else {
        setStaleBooks([]);
      }
    } catch (e) {
      // ignore
    }
  };

  const fetchBooks = async () => {
    setLoading(true);
    try {
      if (activeTab === 'saved') {
        const res = await api.get('/books/saved');
        setSavedBooks(res.data.savedBooks || []);
      } else {
        const userId = currentUser?._id || currentUser?.id;
        const res = await api.get('/books', {
          params: {
            seller: userId,
            status: activeTab
          }
        });
        setBooks(res.data.books || []);
      }
    } catch (e) {
      console.error(e);
      toastRef.current?.show('Failed to fetch books', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBooks();
    fetchStaleListings();
  }, [activeTab]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([fetchBooks(), fetchStaleListings()]);
    setRefreshing(false);
  };

  const handleToggleStatus = async (id, currentStatus) => {
    const nextStatus = currentStatus === 'available' ? 'sold' : 'available';
    try {
      await api.put(`/books/${id}/status`, { status: nextStatus });
      toastRef.current?.show(`Marked as ${nextStatus}!`, 'success');
      fetchBooks();
      fetchStaleListings();
    } catch (err) {
      toastRef.current?.show('Failed to update status', 'error');
    }
  };

  const handleDismissStale = (bookId) => {
    setStaleBooks(prev => prev.filter(b => b._id !== bookId));
    toastRef.current?.show('Listing marked as still active', 'info');
  };

  const handleDelete = (id) => {
    Alert.alert('Delete Book', 'Permanently remove this book listing?', [
      { text: 'Cancel', style: 'cancel' },
      { 
        text: 'Delete', 
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/books/${id}`);
            toastRef.current?.show('Listing deleted', 'success');
            fetchBooks();
          } catch (e) {
            toastRef.current?.show('Failed to delete book', 'error');
          }
        }
      }
    ]);
  };

  const handleRemoveSaved = async (bookId) => {
    try {
      await api.post(`/books/${bookId}/save`);
      setSavedBooks(prev => prev.filter(b => b._id !== bookId));
      toastRef.current?.show('Removed from wishlist', 'success');
    } catch (err) {
      toastRef.current?.show('Failed to remove item', 'error');
    }
  };

  const displayList = activeTab === 'saved' ? savedBooks : books;

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity 
          onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('BookMarketplace')} 
          style={styles.backBtn}
          hitSlop={10}
        >
          <Feather name="arrow-left" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>My Books & Wishlist</Text>
      </View>

      {/* Tabs */}
      <View style={styles.tabContainer}>
        <TouchableOpacity 
          style={[styles.tab, activeTab === 'available' && styles.tabActive]}
          onPress={() => setActiveTab('available')}
        >
          <Text style={[styles.tabText, activeTab === 'available' && styles.tabTextActive]}>Active</Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={[styles.tab, activeTab === 'sold' && styles.tabActive]}
          onPress={() => setActiveTab('sold')}
        >
          <Text style={[styles.tabText, activeTab === 'sold' && styles.tabTextActive]}>Sold</Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={[styles.tab, activeTab === 'saved' && styles.tabActive]}
          onPress={() => setActiveTab('saved')}
        >
          <Text style={[styles.tabText, activeTab === 'saved' && styles.tabTextActive]}>Wishlist ❤️</Text>
        </TouchableOpacity>
      </View>

      {/* Stale Listing Nudge Banner */}
      {staleBooks.length > 0 && activeTab === 'available' && (
        <Animated.View entering={FadeInDown} style={styles.staleBanner}>
          <View style={styles.staleIcon}>
            <Feather name="clock" size={20} color={colors.warning} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.staleTitle}>Still Available?</Text>
            <Text style={styles.staleSub}>
              "{staleBooks[0].title}" has been listed for over 14 days. Did you sell it in person?
            </Text>
            <View style={styles.staleActions}>
              <TouchableOpacity 
                style={styles.staleBtnSold}
                onPress={() => handleToggleStatus(staleBooks[0]._id, 'available')}
              >
                <Text style={styles.staleBtnSoldText}>Mark as Sold</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={styles.staleBtnKeep}
                onPress={() => handleDismissStale(staleBooks[0]._id)}
              >
                <Text style={styles.staleBtnKeepText}>Keep Active</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Animated.View>
      )}

      {loading ? (
        <View style={styles.skeletonList}>
          <SkeletonShimmer height={100} style={styles.skeletonCard} />
          <SkeletonShimmer height={100} style={styles.skeletonCard} />
        </View>
      ) : displayList.length === 0 ? (
        <View style={styles.empty}>
          <Feather name="book-open" size={48} color={colors.textTertiary} />
          <Text style={styles.emptyTitle}>
            {activeTab === 'saved' ? 'Your wishlist is empty' : 'No books found'}
          </Text>
          <Text style={styles.emptyText}>
            {activeTab === 'saved' 
              ? 'Tap the heart icon on any textbook in the marketplace to save it here.' 
              : activeTab === 'available' 
                ? 'You currently do not have any active textbook listings.' 
                : 'No sold books recorded.'}
          </Text>
        </View>
      ) : (
        <FlatList
          data={displayList}
          keyExtractor={(item) => item._id}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
          renderItem={({ item, index }) => {
            const isSavedTab = activeTab === 'saved';
            const isUnavailable = item.isNoLongerAvailable || item.status === 'sold' || item.status === 'unavailable';

            return (
              <Animated.View entering={FadeInRight.delay(index * 40)}>
                <TouchableOpacity 
                  style={[styles.listingCard, isUnavailable && isSavedTab && styles.listingCardDisabled]}
                  disabled={isUnavailable && isSavedTab}
                  onPress={() => {
                    if (!isUnavailable) {
                      navigation.navigate('BookDetail', { id: item._id });
                    }
                  }}
                  activeOpacity={0.85}
                >
                  <BookCoverPlaceholder
                    title={item.title}
                    author={item.author}
                    courseCode={item.courseCode}
                    coverPhoto={item.coverPhoto}
                    isBundle={item.isBundle}
                    height={80}
                    style={{ width: 65 }}
                    compact
                  />

                  <View style={styles.infoCol}>
                    <Text style={styles.titleText} numberOfLines={1}>{item.title}</Text>
                    <Text style={styles.authorText} numberOfLines={1}>by {item.author}</Text>
                    
                    {item.isBundle && (
                      <View style={styles.bundleBadge}>
                        <Feather name="package" size={10} color={colors.primary} />
                        <Text style={styles.bundleBadgeText}>Course Bundle</Text>
                      </View>
                    )}

                    {isSavedTab && isUnavailable ? (
                      <View style={styles.unavailableBadge}>
                        <Text style={styles.unavailableBadgeText}>No longer available</Text>
                      </View>
                    ) : (
                      <Text style={styles.priceText}>
                        {item.exchangeOnly ? '🔄 Exchange Only' : `PKR ${item.price?.toLocaleString()}`}
                      </Text>
                    )}
                  </View>

                  <View style={styles.actionCol}>
                    {isSavedTab ? (
                      <TouchableOpacity 
                        onPress={() => handleRemoveSaved(item._id)} 
                        style={styles.removeSavedBtn}
                      >
                        <Feather name="trash-2" size={16} color={colors.danger} />
                      </TouchableOpacity>
                    ) : (
                      <>
                        <TouchableOpacity 
                          style={[styles.toggleBtn, item.status === 'sold' ? styles.toggleBtnSold : styles.toggleBtnAvail]}
                          onPress={() => handleToggleStatus(item._id, item.status)}
                        >
                          <Text style={styles.toggleBtnText}>
                            {item.status === 'available' ? 'Mark Sold' : 'Mark Active'}
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity onPress={() => handleDelete(item._id)} style={styles.deleteBtn}>
                          <Feather name="trash-2" size={16} color={colors.danger} />
                        </TouchableOpacity>
                      </>
                    )}
                  </View>
                </TouchableOpacity>
              </Animated.View>
            );
          }}
        />
      )}

      <Toast ref={toastRef} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', padding: spacing.base, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  backBtn: { padding: spacing.xs },
  headerTitle: { flex: 1, ...typography.h3, color: colors.text, fontWeight: '700', marginLeft: spacing.sm },
  tabContainer: { flexDirection: 'row', backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  tab: { flex: 1, alignItems: 'center', paddingVertical: spacing.md, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: colors.primary },
  tabText: { ...typography.bodySmall, color: colors.textSecondary, fontWeight: '600' },
  tabTextActive: { color: colors.primary, fontWeight: '700' },
  staleBanner: {
    flexDirection: 'row',
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: radii.md,
    margin: spacing.base,
    padding: spacing.base,
    gap: spacing.sm,
    ...shadows.card
  },
  staleIcon: { width: 36, height: 36, borderRadius: radii.full, backgroundColor: '#FEF3C7', alignItems: 'center', justifyContent: 'center' },
  staleTitle: { ...typography.bodySmall, fontWeight: '800', color: '#92400E' },
  staleSub: { ...typography.caption, color: '#B45309', marginTop: 2, lineHeight: 16 },
  staleActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  staleBtnSold: { backgroundColor: colors.primary, paddingVertical: 4, paddingHorizontal: spacing.sm, borderRadius: radii.xs },
  staleBtnSoldText: { fontSize: 11, color: '#FFFFFF', fontWeight: '700' },
  staleBtnKeep: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, paddingVertical: 4, paddingHorizontal: spacing.sm, borderRadius: radii.xs },
  staleBtnKeepText: { fontSize: 11, color: colors.textSecondary, fontWeight: '600' },
  skeletonList: { padding: spacing.base, gap: spacing.base },
  skeletonCard: { borderRadius: radii.md },
  listContent: { padding: spacing.base, gap: spacing.base, paddingBottom: 60 },
  listingCard: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radii.md, padding: spacing.sm, borderWidth: 1, borderColor: colors.border, ...shadows.card, alignItems: 'center', gap: spacing.sm },
  listingCardDisabled: { opacity: 0.6, backgroundColor: colors.backgroundAlt },
  infoCol: { flex: 1, gap: 2 },
  titleText: { ...typography.body, fontWeight: '700', color: colors.text },
  authorText: { ...typography.caption, color: colors.textSecondary },
  bundleBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: colors.primaryLight, paddingVertical: 1, paddingHorizontal: 5, borderRadius: radii.xs, alignSelf: 'flex-start', marginTop: 2 },
  bundleBadgeText: { fontSize: 9, color: colors.primary, fontWeight: '700' },
  unavailableBadge: { backgroundColor: '#FEE2E2', paddingVertical: 2, paddingHorizontal: 6, borderRadius: radii.xs, alignSelf: 'flex-start', marginTop: 4 },
  unavailableBadgeText: { fontSize: 10, color: '#DC2626', fontWeight: '700' },
  priceText: { ...typography.bodySmall, fontWeight: '800', color: colors.accent, marginTop: 2 },
  actionCol: { alignItems: 'flex-end', gap: spacing.sm },
  toggleBtn: { paddingVertical: 4, paddingHorizontal: spacing.sm, borderRadius: radii.xs },
  toggleBtnAvail: { backgroundColor: colors.accentLight },
  toggleBtnSold: { backgroundColor: colors.backgroundAlt },
  toggleBtnText: { fontSize: 11, fontWeight: '700', color: colors.text },
  deleteBtn: { padding: 4 },
  removeSavedBtn: { padding: spacing.xs, backgroundColor: '#FEE2E2', borderRadius: radii.sm },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xxxl, marginTop: 40 },
  emptyTitle: { ...typography.h3, color: colors.text, marginTop: spacing.base },
  emptyText: { ...typography.bodySmall, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.xs, lineHeight: 18 }
});
