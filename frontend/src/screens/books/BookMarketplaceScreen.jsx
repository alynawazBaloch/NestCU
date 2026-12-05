import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  ScrollView,
  TextInput,
  Modal
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import Animated, { FadeInUp, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import { colors, typography, spacing, radii, shadows } from '../../theme';
import { useTheme } from '../../context/ThemeContext';
import api, { isRequestCanceled, retryOnNetworkError } from '../../utils/api';
import { fetchWithCache } from '../../utils/queryCache';
import FilterChip from '../../components/animated/FilterChip';
import SkeletonShimmer from '../../components/animated/SkeletonShimmer';
import BottomSheet from '../../components/animated/BottomSheet';
import AnimatedButton from '../../components/animated/AnimatedButton';
import Toast from '../../components/animated/Toast';
import BookCoverPlaceholder from '../../components/books/BookCoverPlaceholder';
import PillSearchBar from '../../components/common/PillSearchBar';

const CONDITION_COLORS = {
  'Like New': { text: '#059669', bg: '#D1FAE5', border: '#10B981' },
  'Good': { text: '#2563EB', bg: '#DBEAFE', border: '#3B82F6' },
  'Fair': { text: '#D97706', bg: '#FEF3C7', border: '#F59E0B' },
  'Poor': { text: '#DC2626', bg: '#FEE2E2', border: '#EF4444' }
};

function WishlistButton({ isSaved, onPress }) {
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }]
  }));

  const handlePress = () => {
    scale.value = withSpring(1.3, { damping: 4, stiffness: 200 }, () => {
      scale.value = withSpring(1);
    });
    onPress();
  };

  return (
    <TouchableOpacity onPress={handlePress} style={styles.wishlistBtn} activeOpacity={0.8}>
      <Animated.View style={animatedStyle}>
        <Feather 
          name="heart" 
          size={18} 
          color={isSaved ? colors.danger : 'rgba(255,255,255,0.85)'} 
          style={isSaved ? { shadowColor: colors.danger, shadowRadius: 4 } : null}
        />
      </Animated.View>
    </TouchableOpacity>
  );
}

export default function BookMarketplaceScreen({ navigation }) {
  const { isDark, colors: activeColors } = useTheme();
  const toastRef = useRef(null);
  const filterSheetRef = useRef(null);
  const abortControllerRef = useRef(null);

  const [books, setBooks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savedBookIds, setSavedBookIds] = useState(new Set());

  // Filters
  const [search, setSearch] = useState('');
  const [selectedSemester, setSelectedSemester] = useState('');
  const [selectedCondition, setSelectedCondition] = useState('');
  const [exchangeOnly, setExchangeOnly] = useState(false);
  const [isBundleOnly, setIsBundleOnly] = useState(false);

  // Saved Search / Alert Modal
  const [alertModalVisible, setAlertModalVisible] = useState(false);
  const [alertMaxPrice, setAlertMaxPrice] = useState('');
  const [savingAlert, setSavingAlert] = useState(false);

  const fetchSavedBooks = async () => {
    try {
      const res = await api.get('/books/saved');
      const ids = new Set((res.data.savedBooks || []).map(b => b._id));
      setSavedBookIds(ids);
    } catch (e) {
      // ignore
    }
  };

  const fetchBooks = useCallback(async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const url = `/books?semester=${selectedSemester}&condition=${selectedCondition}&exchangeOnly=${exchangeOnly}&isBundle=${isBundleOnly}&q=${encodeURIComponent(search)}`;
    let hadCache = false;
    try {
      await fetchWithCache(
        `books:${url}`,
        async () => {
          const response = await retryOnNetworkError(
            () => api.get(url, { signal: controller.signal }),
            { retries: 1, delayMs: 800, signal: controller.signal }
          );
          return response.data.books || [];
        },
        {
          onData: (list, { fromCache }) => {
            if (controller.signal.aborted) return;
            if (fromCache) hadCache = true;
            setBooks(Array.isArray(list) ? list : []);
            setLoading(false);
          },
        }
      );
      fetchSavedBooks();
    } catch (e) {
      if (isRequestCanceled(e) || controller.signal.aborted) return;
      console.error(e);
      if (!hadCache) {
        toastRef.current?.show('Failed to fetch books', 'error');
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [selectedSemester, selectedCondition, exchangeOnly, isBundleOnly, search]);

  useEffect(() => {
    fetchBooks();
  }, [fetchBooks]);

  useFocusEffect(
    useCallback(() => {
      fetchBooks();
      return () => {
        if (abortControllerRef.current) {
          abortControllerRef.current.abort();
        }
      };
    }, [fetchBooks])
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchBooks();
    setRefreshing(false);
  };

  const handleSearch = () => {
    fetchBooks();
  };

  const clearFilters = () => {
    setSelectedSemester('');
    setSelectedCondition('');
    setExchangeOnly(false);
    setIsBundleOnly(false);
    setSearch('');
  };

  const handleToggleWishlist = async (bookId) => {
    try {
      const res = await api.post(`/books/${bookId}/save`);
      setSavedBookIds(prev => {
        const next = new Set(prev);
        if (res.data.isSaved) {
          next.add(bookId);
        } else {
          next.delete(bookId);
        }
        return next;
      });
      toastRef.current?.show(res.data.message, 'success');
    } catch (err) {
      toastRef.current?.show('Failed to update wishlist', 'error');
    }
  };

  const handleSaveAlert = async () => {
    setSavingAlert(true);
    try {
      await api.post('/books/saved-searches', {
        courseCode: search.trim() || undefined,
        semester: selectedSemester || undefined,
        condition: selectedCondition || undefined,
        maxPrice: alertMaxPrice ? parseFloat(alertMaxPrice) : undefined,
        q: search.trim() || undefined
      });
      setSavingAlert(false);
      setAlertModalVisible(false);
      toastRef.current?.show('Price alert saved! You will receive push notifications.', 'success');
    } catch (err) {
      setSavingAlert(false);
      toastRef.current?.show('Failed to create alert', 'error');
    }
  };

  const hasActiveFilters = selectedSemester || selectedCondition || exchangeOnly || isBundleOnly || search;

  const semesters = ['1', '2', '3', '4', '5', '6', '7', '8'];
  const conditions = ['Like New', 'Good', 'Fair', 'Poor'];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: activeColors.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: activeColors.surface, borderBottomColor: activeColors.border }]}>
        <TouchableOpacity onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTab')} style={styles.backBtn} hitSlop={10}>
          <Feather name="arrow-left" size={24} color={activeColors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: activeColors.text }]}>Books Marketplace</Text>
        <TouchableOpacity
          onPress={() => navigation.navigate('MyBookListings')}
          style={[styles.myListingsBtn, isDark && { backgroundColor: 'rgba(37, 99, 235, 0.2)' }]}
        >
          <Feather name="book" size={16} color={activeColors.primary} />
          <Text style={[styles.myListingsBtnText, { color: activeColors.primary }]}>My Books</Text>
        </TouchableOpacity>
      </View>

      {/* Search Input using PillSearchBar */}
      <View style={{ paddingHorizontal: spacing.base, marginTop: spacing.sm, marginBottom: spacing.xs }}>
        <PillSearchBar
          value={search}
          onChangeText={setSearch}
          onSubmitEditing={handleSearch}
          onFilterPress={() => filterSheetRef.current?.show()}
          placeholder="Search title, author, course code..."
        />
      </View>

      {/* Filter Row */}
      <View style={[styles.filtersRow, { backgroundColor: activeColors.surface, borderBottomColor: activeColors.border }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filtersScroll}>
          <FilterChip 
            label={selectedSemester ? `Sem ${selectedSemester}` : "Semester"} 
            selected={!!selectedSemester} 
            onPress={() => filterSheetRef.current?.show()} 
          />
          <FilterChip 
            label={selectedCondition ? selectedCondition : "Condition"} 
            selected={!!selectedCondition} 
            onPress={() => filterSheetRef.current?.show()} 
          />
          <FilterChip 
            label="🔄 Exchange Only" 
            selected={exchangeOnly} 
            onPress={() => setExchangeOnly(!exchangeOnly)} 
          />
          <FilterChip 
            label="📦 Bundles" 
            selected={isBundleOnly} 
            onPress={() => setIsBundleOnly(!isBundleOnly)} 
          />

          {/* Price Alert / Save Search Button */}
          <TouchableOpacity 
            style={[styles.alertChip, isDark && { backgroundColor: 'rgba(37, 99, 235, 0.2)' }]}
            onPress={() => setAlertModalVisible(true)}
          >
            <Feather name="bell" size={13} color={activeColors.primary} />
            <Text style={[styles.alertChipText, { color: activeColors.primary }]}>Set Alert</Text>
          </TouchableOpacity>

          {hasActiveFilters && (
            <TouchableOpacity onPress={clearFilters} style={styles.clearFiltersBtn}>
              <Text style={styles.clearFiltersBtnText}>Clear All</Text>
            </TouchableOpacity>
          )}
        </ScrollView>
      </View>

      {/* Book Grid / List */}
      {loading ? (
        <View style={styles.skeletonGrid}>
          <SkeletonShimmer height={220} style={styles.skeletonCard} />
          <SkeletonShimmer height={220} style={styles.skeletonCard} />
        </View>
      ) : books.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Feather name="book-open" size={60} color={activeColors.textTertiary} />
          <Text style={[styles.emptyTitle, { color: activeColors.text }]}>
            {hasActiveFilters ? "No matching books found" : "No textbooks listed yet"}
          </Text>
          <Text style={[styles.emptyText, { color: activeColors.textSecondary }]}>
            {hasActiveFilters 
              ? "Try adjusting or clearing your filters to see more listings." 
              : "Be the first student to list a textbook or bundle on campus!"}
          </Text>
          {hasActiveFilters ? (
            <AnimatedButton 
              title="Clear All Filters" 
              onPress={clearFilters} 
              style={{ marginTop: spacing.base, width: 180 }}
            />
          ) : (
            <AnimatedButton 
              title="List a Book 📚" 
              onPress={() => navigation.navigate('ListBook')} 
              style={{ marginTop: spacing.base, width: 180 }}
            />
          )}
        </View>
      ) : (
        <FlatList
          data={books}
          keyExtractor={(item) => item._id}
          numColumns={2}
          columnWrapperStyle={styles.columnWrapper}
          contentContainerStyle={styles.gridContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={activeColors.primary} />}
          renderItem={({ item, index }) => {
            const isSaved = savedBookIds.has(item._id);
            const condColor = CONDITION_COLORS[item.condition] || CONDITION_COLORS['Good'];

            return (
              <Animated.View 
                entering={FadeInUp.delay(index * 40).springify()} 
                style={styles.gridItem}
              >
                <TouchableOpacity 
                  activeOpacity={0.9} 
                  style={[styles.bookCard, { backgroundColor: activeColors.card, borderColor: activeColors.border }]}
                  onPress={() => navigation.navigate('BookDetail', { id: item._id })}
                >
                  {/* Typographic / Photo Cover */}
                  <View style={styles.coverWrapper}>
                    <BookCoverPlaceholder
                      title={item.title}
                      author={item.author}
                      courseCode={item.courseCode}
                      coverPhoto={item.coverPhoto}
                      isBundle={item.isBundle}
                      height={140}
                      compact
                    />
                    <WishlistButton 
                      isSaved={isSaved} 
                      onPress={() => handleToggleWishlist(item._id)} 
                    />
                  </View>

                  {/* Info Section */}
                  <View style={styles.infoCol}>
                    <Text style={[styles.bookTitle, { color: activeColors.text }]} numberOfLines={2}>{item.title}</Text>
                    <Text style={[styles.bookAuthor, { color: activeColors.textSecondary }]} numberOfLines={1}>by {item.author}</Text>
                    
                    <View style={styles.badgesRow}>
                      {item.semester && (
                        <View style={[styles.semesterBadge, isDark && { backgroundColor: 'rgba(37, 99, 235, 0.2)' }]}>
                          <Text style={[styles.semesterBadgeText, { color: activeColors.primary }]}>Sem {item.semester}</Text>
                        </View>
                      )}
                      <View style={[styles.conditionBadge, { backgroundColor: condColor.bg, borderColor: condColor.border }]}>
                        <Text style={[styles.conditionBadgeText, { color: condColor.text }]}>{item.condition}</Text>
                      </View>
                    </View>

                    <Text style={styles.priceText} numberOfLines={1}>
                      {item.exchangeOnly ? '🔄 Exchange Only' : `PKR ${item.price?.toLocaleString()}`}
                    </Text>
                  </View>
                </TouchableOpacity>
              </Animated.View>
            );
          }}
        />
      )}

      {/* Floating Action Button */}
      <TouchableOpacity 
        style={styles.fab} 
        onPress={() => navigation.navigate('ListBook')}
        activeOpacity={0.85}
      >
        <Feather name="plus" size={26} color="#FFFFFF" />
      </TouchableOpacity>

      {/* Filter Bottom Sheet */}
      <BottomSheet ref={filterSheetRef} title="Filter Textbooks">
        <Text style={[styles.sheetSectionTitle, { color: activeColors.textSecondary }]}>Filter by Semester</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalOptions}>
          {semesters.map(sem => (
            <TouchableOpacity 
              key={sem} 
              style={[
                styles.optionChip,
                { backgroundColor: activeColors.surfaceAlt, borderColor: activeColors.border },
                selectedSemester === sem && styles.optionChipActive,
              ]}
              onPress={() => setSelectedSemester(selectedSemester === sem ? '' : sem)}
            >
              <Text style={[styles.optionChipText, { color: activeColors.textSecondary }, selectedSemester === sem && styles.optionChipTextActive]}>Sem {sem}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <Text style={[styles.sheetSectionTitle, { color: activeColors.textSecondary }]}>Filter by Condition</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.horizontalOptions}>
          {conditions.map(cond => {
            const isSelected = selectedCondition === cond;
            const condColor = CONDITION_COLORS[cond];
            return (
              <TouchableOpacity 
                key={cond} 
                style={[
                  styles.optionChip,
                  { backgroundColor: activeColors.surfaceAlt, borderColor: activeColors.border },
                  isSelected && { backgroundColor: condColor.bg, borderColor: condColor.border }
                ]}
                onPress={() => setSelectedCondition(isSelected ? '' : cond)}
              >
                <Text style={[styles.optionChipText, { color: activeColors.textSecondary }, isSelected && { color: condColor.text, fontWeight: '700' }]}>{cond}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <AnimatedButton 
          title="Apply Filters" 
          onPress={() => filterSheetRef.current?.hide()}
          style={{ marginTop: spacing.xl }}
        />
      </BottomSheet>

      {/* Saved Search / Price Alert Modal */}
      <Modal visible={alertModalVisible} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={[styles.alertModalCard, { backgroundColor: activeColors.card, borderWidth: 1, borderColor: activeColors.border }]}>
            <View style={styles.alertModalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Feather name="bell" size={20} color={activeColors.primary} />
                <Text style={[styles.alertModalTitle, { color: activeColors.text }]}>Save Search & Price Alert</Text>
              </View>
              <TouchableOpacity onPress={() => setAlertModalVisible(false)} style={{ padding: 4 }}>
                <Feather name="x" size={20} color={activeColors.text} />
              </TouchableOpacity>
            </View>

            <Text style={[styles.alertModalSub, { color: activeColors.textSecondary }]}>
              Get instant push notifications whenever a student lists a book matching these criteria:
            </Text>

            <View style={[styles.criteriaCard, { backgroundColor: activeColors.surfaceAlt }]}>
              <Text style={[styles.criteriaText, { color: activeColors.text }]}>• Search: {search || 'Any textbook'}</Text>
              {selectedSemester && <Text style={[styles.criteriaText, { color: activeColors.text }]}>• Semester: {selectedSemester}</Text>}
              {selectedCondition && <Text style={[styles.criteriaText, { color: activeColors.text }]}>• Condition: {selectedCondition}</Text>}
            </View>

            <TextInput
              style={[styles.alertInput, { backgroundColor: activeColors.inputBg, borderColor: activeColors.border, color: activeColors.text }]}
              placeholder="Maximum Price (PKR, optional)"
              value={alertMaxPrice}
              onChangeText={setAlertMaxPrice}
              keyboardType="numeric"
              placeholderTextColor={activeColors.textTertiary}
            />

            <AnimatedButton
              title="Create Alert 🔔"
              onPress={handleSaveAlert}
              loading={savingAlert}
              style={{ marginTop: spacing.sm }}
            />
          </View>
        </View>
      </Modal>

      <Toast ref={toastRef} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', padding: spacing.base, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  backBtn: { padding: spacing.xs },
  headerTitle: { flex: 1, ...typography.h3, color: colors.text, fontWeight: '700', marginLeft: spacing.sm },
  myListingsBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: spacing.xs, paddingHorizontal: spacing.sm, borderRadius: radii.sm, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.primaryLight },
  myListingsBtnText: { ...typography.caption, color: colors.primary, fontWeight: '700' },
  searchBarContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, paddingHorizontal: spacing.base, marginHorizontal: spacing.base, marginTop: spacing.sm, marginBottom: spacing.xs, borderRadius: radii.md, borderWidth: 1.5, borderColor: colors.border, height: 44 },
  searchInput: { flex: 1, ...typography.body, color: colors.text },
  filtersRow: { paddingVertical: spacing.xs, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  filtersScroll: { paddingHorizontal: spacing.base, gap: spacing.xs, alignItems: 'center' },
  alertChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6, paddingHorizontal: 10, borderRadius: radii.full, borderWidth: 1.5, borderColor: colors.primary, backgroundColor: colors.primaryLight },
  alertChipText: { ...typography.caption, color: colors.primary, fontWeight: '700' },
  clearFiltersBtn: { paddingVertical: 6, paddingHorizontal: 8 },
  clearFiltersBtnText: { ...typography.caption, color: colors.danger, fontWeight: '700' },
  gridContent: { padding: spacing.sm, paddingBottom: 80 },
  columnWrapper: { justifyContent: 'space-between', paddingHorizontal: spacing.xs },
  gridItem: { width: '48.5%', marginBottom: spacing.sm },
  skeletonGrid: { flexDirection: 'row', justifyContent: 'space-between', padding: spacing.base, gap: spacing.base },
  skeletonCard: { flex: 1, borderRadius: radii.md },
  bookCard: { backgroundColor: colors.surface, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border, overflow: 'hidden', ...shadows.card },
  coverWrapper: { position: 'relative' },
  wishlistBtn: { position: 'absolute', top: 8, right: 8, width: 32, height: 32, borderRadius: radii.full, backgroundColor: 'rgba(15, 23, 42, 0.65)', alignItems: 'center', justifyContent: 'center', zIndex: 10 },
  infoCol: { padding: spacing.sm, gap: 3 },
  bookTitle: { ...typography.body, fontWeight: '700', color: colors.text, lineHeight: 18 },
  bookAuthor: { ...typography.caption, color: colors.textSecondary },
  badgesRow: { flexDirection: 'row', gap: 4, marginTop: 4, flexWrap: 'wrap' },
  semesterBadge: { paddingVertical: 2, paddingHorizontal: 6, borderRadius: radii.xs, backgroundColor: colors.primaryLight },
  semesterBadgeText: { fontSize: 9, color: colors.primary, fontWeight: '700' },
  conditionBadge: { paddingVertical: 2, paddingHorizontal: 6, borderRadius: radii.xs, borderWidth: 1 },
  conditionBadgeText: { fontSize: 9, fontWeight: '700' },
  priceText: { ...typography.body, fontWeight: '800', color: colors.accent, marginTop: 4 },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xxxl, marginTop: 40 },
  emptyTitle: { ...typography.h3, color: colors.text, marginTop: spacing.base, textAlign: 'center' },
  emptyText: { ...typography.bodySmall, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.xs },
  fab: { position: 'absolute', bottom: spacing.xxl, right: spacing.xl, width: 56, height: 56, borderRadius: radii.full, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', ...shadows.elevated, zIndex: 99 },
  sheetSectionTitle: { ...typography.label, color: colors.textSecondary, marginTop: spacing.base, marginBottom: spacing.sm },
  horizontalOptions: { gap: spacing.sm, paddingBottom: spacing.sm },
  optionChip: { paddingVertical: spacing.xs, paddingHorizontal: spacing.base, borderRadius: radii.full, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  optionChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  optionChipText: { ...typography.bodySmall, color: colors.textSecondary, fontWeight: '600' },
  optionChipTextActive: { color: '#FFFFFF', fontWeight: '700' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: spacing.xl },
  alertModalCard: { backgroundColor: colors.surface, borderRadius: radii.lg, padding: spacing.xl, gap: spacing.base, ...shadows.elevated },
  alertModalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  alertModalTitle: { ...typography.h3, color: colors.text, fontWeight: '800' },
  alertModalSub: { ...typography.bodySmall, color: colors.textSecondary },
  criteriaCard: { backgroundColor: colors.backgroundAlt, padding: spacing.base, borderRadius: radii.md, gap: 4 },
  criteriaText: { ...typography.caption, color: colors.text, fontWeight: '600' },
  alertInput: { backgroundColor: colors.background, borderWidth: 1.5, borderColor: colors.border, borderRadius: radii.md, paddingHorizontal: spacing.base, paddingVertical: spacing.sm, ...typography.body, color: colors.text }
});
