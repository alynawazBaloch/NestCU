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
  Dimensions,
  Image
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import { colors, typography, spacing, radii, shadows } from '../../theme';
import { useTheme } from '../../context/ThemeContext';
import api, { isRequestCanceled, retryOnNetworkError } from '../../utils/api';
import { fetchWithCache } from '../../utils/queryCache';
import SkeletonShimmer from '../../components/animated/SkeletonShimmer';
import BottomSheet from '../../components/animated/BottomSheet';
import AnimatedButton from '../../components/animated/AnimatedButton';
import Toast from '../../components/animated/Toast';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CARD_WIDTH = (SCREEN_WIDTH - spacing.xl * 2 - spacing.md) / 2;

export default function TechMarketplaceScreen({ navigation }) {
  const { isDark, colors: activeColors } = useTheme();
  const toastRef = useRef(null);
  const filterSheetRef = useRef(null);
  const abortControllerRef = useRef(null);

  const [techItems, setTechItems] = useState([]);
  const [savedItemIds, setSavedItemIds] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filters State
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [selectedCondition, setSelectedCondition] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [selectedBrand, setSelectedBrand] = useState('');
  const [selectedMinRam, setSelectedMinRam] = useState('');
  const [selectedAccessoryType, setSelectedAccessoryType] = useState('');
  const [warrantyOnly, setWarrantyOnly] = useState(false);
  const [bundleOnly, setBundleOnly] = useState(false);

  const categories = ['All', 'Laptop', 'Calculator', 'Tablet', 'Accessory', 'Other'];
  const conditions = ['Excellent', 'Good', 'Fair'];
  const laptopBrands = ['Apple', 'Dell', 'HP', 'Lenovo', 'Asus', 'Acer'];
  const ramOptions = [4, 8, 16, 32];
  const accessoryTypes = ['Charger', 'Mouse', 'Keyboard', 'Headphone', 'Bag/Sleeve', 'Hub/Adapter'];

  const fetchTechItems = useCallback(async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const params = {};
    if (selectedCategory && selectedCategory !== 'All') params.category = selectedCategory;
    if (selectedCondition) params.condition = selectedCondition;
    if (search) params.q = search;
    if (minPrice) params.priceMin = minPrice;
    if (maxPrice) params.priceMax = maxPrice;
    if (selectedBrand) params.brand = selectedBrand;
    if (selectedMinRam) params.minRam = selectedMinRam;
    if (selectedAccessoryType) params.accessoryType = selectedAccessoryType;
    if (warrantyOnly) params.hasWarranty = true;
    if (bundleOnly) params.isBundle = true;

    const cacheKey = `tech:${JSON.stringify(params)}`;
    let hadCache = false;
    try {
      await fetchWithCache(
        cacheKey,
        async () => {
          const [techRes, savedRes] = await Promise.all([
            retryOnNetworkError(
              () => api.get('/tech', { params, signal: controller.signal }),
              { retries: 1, delayMs: 800, signal: controller.signal }
            ),
            api.get('/tech/saved', { signal: controller.signal }).catch(() => ({ data: { savedTech: [] } }))
          ]);
          return {
            techItems: techRes.data.techItems || [],
            savedIds: (savedRes.data.savedTech || []).map(item => item._id),
          };
        },
        {
          onData: (cached, { fromCache }) => {
            if (controller.signal.aborted) return;
            if (fromCache) hadCache = true;
            setTechItems(cached?.techItems || []);
            setSavedItemIds(new Set(cached?.savedIds || []));
            setLoading(false);
          },
        }
      );
    } catch (e) {
      if (isRequestCanceled(e) || controller.signal.aborted) return;
      console.error('Error fetching tech items:', e);
      if (!hadCache) {
        toastRef.current?.show('Failed to fetch tech items', 'error');
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [
    selectedCategory, 
    selectedCondition, 
    search, 
    minPrice, 
    maxPrice, 
    selectedBrand, 
    selectedMinRam, 
    selectedAccessoryType, 
    warrantyOnly, 
    bundleOnly
  ]);

  useEffect(() => {
    fetchTechItems();
  }, [fetchTechItems]);

  useFocusEffect(
    useCallback(() => {
      fetchTechItems();
      return () => {
        if (abortControllerRef.current) {
          abortControllerRef.current.abort();
        }
      };
    }, [fetchTechItems])
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchTechItems();
    setRefreshing(false);
  };

  const handleToggleSave = async (itemId, e) => {
    e?.stopPropagation();
    try {
      const res = await api.post(`/tech/${itemId}/save`);
      setSavedItemIds(prev => {
        const next = new Set(prev);
        if (res.data.isSaved) {
          next.add(itemId);
        } else {
          next.delete(itemId);
        }
        return next;
      });
      toastRef.current?.show(res.data.message || (res.data.isSaved ? 'Added to wishlist' : 'Removed from wishlist'), 'success');
    } catch (err) {
      toastRef.current?.show('Failed to update wishlist', 'error');
    }
  };

  const clearFilters = () => {
    setSelectedCategory('All');
    setSelectedCondition('');
    setMinPrice('');
    setMaxPrice('');
    setSelectedBrand('');
    setSelectedMinRam('');
    setSelectedAccessoryType('');
    setWarrantyOnly(false);
    setBundleOnly(false);
    setSearch('');
    filterSheetRef.current?.hide();
  };

  const hasActiveFilters = selectedCategory !== 'All' || 
    selectedCondition || 
    search || 
    minPrice || 
    maxPrice || 
    selectedBrand || 
    selectedMinRam || 
    selectedAccessoryType || 
    warrantyOnly || 
    bundleOnly;

  const getConditionColor = (cond) => {
    switch (cond) {
      case 'Excellent': return { bg: 'rgba(16, 185, 129, 0.15)', text: '#10B981' };
      case 'Good': return { bg: 'rgba(37, 99, 235, 0.15)', text: colors.primary };
      case 'Fair': return { bg: 'rgba(245, 158, 11, 0.15)', text: '#F59E0B' };
      default: return { bg: colors.backgroundAlt, text: colors.textSecondary };
    }
  };

  const renderCardSpecBadge = (item) => {
    if (item.isBundle) {
      return (
        <View style={[styles.specTag, { backgroundColor: 'rgba(139, 92, 246, 0.15)' }]}>
          <Feather name="package" size={10} color="#8B5CF6" />
          <Text style={[styles.specTagText, { color: '#8B5CF6' }]}>
            Bundle · {item.bundleItems?.length || 'Multi'} items
          </Text>
        </View>
      );
    }
    if (item.category === 'Laptop' && (item.specs?.ram || item.specs?.processor)) {
      return (
        <View style={styles.specTag}>
          <Feather name="cpu" size={10} color={colors.primary} />
          <Text style={styles.specTagText} numberOfLines={1}>
            {[item.specs?.processor, item.specs?.ram ? `${item.specs.ram}GB` : null].filter(Boolean).join(' · ')}
          </Text>
        </View>
      );
    }
    if (item.category === 'Calculator' && item.specs?.model) {
      return (
        <View style={styles.specTag}>
          <Feather name="grid" size={10} color={colors.primary} />
          <Text style={styles.specTagText} numberOfLines={1}>
            {item.specs.model}
          </Text>
        </View>
      );
    }
    if (item.hasWarranty) {
      return (
        <View style={[styles.specTag, { backgroundColor: 'rgba(16, 185, 129, 0.12)' }]}>
          <Feather name="shield" size={10} color={colors.accent} />
          <Text style={[styles.specTagText, { color: colors.accent }]}>Under Warranty</Text>
        </View>
      );
    }
    return null;
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: activeColors.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: activeColors.surface, borderBottomColor: activeColors.border }]}>
        <TouchableOpacity 
          onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate('MainTab')} 
          hitSlop={10}
          style={styles.iconBtn}
        >
          <Feather name="arrow-left" size={22} color={activeColors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: activeColors.text }]}>Tech Resale</Text>
        <TouchableOpacity 
          onPress={() => navigation.navigate('MyTechListings')} 
          style={[styles.myListingsBtn, isDark && { backgroundColor: 'rgba(37, 99, 235, 0.2)' }]}
        >
          <Feather name="cpu" size={16} color={activeColors.primary} />
          <Text style={[styles.myListingsBtnText, { color: activeColors.primary }]}>My Tech</Text>
        </TouchableOpacity>
      </View>

      {/* Search Input Bar */}
      <View style={[styles.searchBarContainer, { backgroundColor: activeColors.inputBg, borderColor: activeColors.border }]}>
        <Feather name="search" size={18} color={activeColors.textSecondary} style={{ marginRight: spacing.sm }} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          onSubmitEditing={fetchTechItems}
          placeholder="Search laptops, specs, models, brands..."
          placeholderTextColor={activeColors.textTertiary}
          style={[styles.searchInput, { color: activeColors.text }]}
          returnKeyType="search"
        />
        {search ? (
          <TouchableOpacity onPress={() => { setSearch(''); }} style={{ padding: 4 }}>
            <Feather name="x" size={16} color={activeColors.textTertiary} />
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity 
          onPress={() => filterSheetRef.current?.show()} 
          style={[styles.filterActionBtn, { backgroundColor: activeColors.surfaceAlt }, hasActiveFilters && styles.filterActionBtnActive]}
        >
          <Feather 
            name="sliders" 
            size={18} 
            color={hasActiveFilters ? '#FFFFFF' : activeColors.textSecondary} 
          />
        </TouchableOpacity>
      </View>

      {/* Category Tabs with Underline */}
      <View style={[styles.categoryRow, { backgroundColor: activeColors.surface, borderBottomColor: activeColors.border }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryScroll}>
          {categories.map(cat => {
            const isActive = selectedCategory === cat;
            return (
              <TouchableOpacity 
                key={cat} 
                style={[styles.categoryTab, isActive && styles.categoryTabActive]}
                onPress={() => setSelectedCategory(cat)}
              >
                <Text style={[styles.categoryTabText, { color: activeColors.textSecondary }, isActive && styles.categoryTabTextActive]}>
                  {cat}
                </Text>
                {isActive && <View style={styles.activeUnderline} />}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Quick Active Filter Pills */}
      {hasActiveFilters && (
        <View style={[styles.filtersRow, { backgroundColor: activeColors.surface, borderBottomColor: activeColors.border }]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filtersScroll}>
            {selectedCondition ? (
              <View style={styles.activeFilterPill}>
                <Text style={styles.activeFilterPillText}>{selectedCondition}</Text>
                <TouchableOpacity onPress={() => setSelectedCondition('')}>
                  <Feather name="x" size={12} color={activeColors.primary} />
                </TouchableOpacity>
              </View>
            ) : null}
            {selectedBrand ? (
              <View style={styles.activeFilterPill}>
                <Text style={styles.activeFilterPillText}>Brand: {selectedBrand}</Text>
                <TouchableOpacity onPress={() => setSelectedBrand('')}>
                  <Feather name="x" size={12} color={activeColors.primary} />
                </TouchableOpacity>
              </View>
            ) : null}
            {selectedMinRam ? (
              <View style={styles.activeFilterPill}>
                <Text style={styles.activeFilterPillText}>RAM ≥ {selectedMinRam}GB</Text>
                <TouchableOpacity onPress={() => setSelectedMinRam('')}>
                  <Feather name="x" size={12} color={activeColors.primary} />
                </TouchableOpacity>
              </View>
            ) : null}
            {warrantyOnly ? (
              <View style={styles.activeFilterPill}>
                <Text style={styles.activeFilterPillText}>Warranty</Text>
                <TouchableOpacity onPress={() => setWarrantyOnly(false)}>
                  <Feather name="x" size={12} color={activeColors.primary} />
                </TouchableOpacity>
              </View>
            ) : null}
            {bundleOnly ? (
              <View style={styles.activeFilterPill}>
                <Text style={styles.activeFilterPillText}>Bundles Only</Text>
                <TouchableOpacity onPress={() => setBundleOnly(false)}>
                  <Feather name="x" size={12} color={activeColors.primary} />
                </TouchableOpacity>
              </View>
            ) : null}
            <TouchableOpacity onPress={clearFilters} style={styles.clearFiltersBtn}>
              <Text style={styles.clearFiltersBtnText}>Clear All</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      )}

      {/* Main 2-Column Grid */}
      {loading ? (
        <View style={styles.skeletonGrid}>
          <View style={styles.skeletonRow}>
            <SkeletonShimmer height={190} style={{ width: CARD_WIDTH, borderRadius: radii.md }} />
            <SkeletonShimmer height={190} style={{ width: CARD_WIDTH, borderRadius: radii.md }} />
          </View>
          <View style={styles.skeletonRow}>
            <SkeletonShimmer height={190} style={{ width: CARD_WIDTH, borderRadius: radii.md }} />
            <SkeletonShimmer height={190} style={{ width: CARD_WIDTH, borderRadius: radii.md }} />
          </View>
        </View>
      ) : techItems.length === 0 ? (
        <View style={styles.emptyContainer}>
          <View style={[styles.emptyIconCircle, { backgroundColor: activeColors.surfaceAlt }]}>
            <Feather name={hasActiveFilters ? "filter" : "cpu"} size={36} color={activeColors.textTertiary} />
          </View>
          <Text style={[styles.emptyTitle, { color: activeColors.text }]}>
            {hasActiveFilters ? 'No tech items match your filters' : 'No tech items listed yet'}
          </Text>
          <Text style={[styles.emptyText, { color: activeColors.textSecondary }]}>
            {hasActiveFilters 
              ? 'Try widening your price range, RAM filter, or condition requirements.' 
              : 'Be the first student to resell your laptop, calculator, or accessories!'}
          </Text>
          {hasActiveFilters ? (
            <AnimatedButton 
              title="Reset Filters" 
              variant="outline" 
              onPress={clearFilters}
              style={{ marginTop: spacing.lg, minWidth: 160 }}
            />
          ) : (
            <AnimatedButton 
              title="List Tech Item" 
              onPress={() => navigation.navigate('ListTechItem')}
              style={{ marginTop: spacing.lg, minWidth: 180 }}
            />
          )}
        </View>
      ) : (
        <FlatList
          data={techItems}
          keyExtractor={(item) => item._id}
          numColumns={2}
          contentContainerStyle={styles.listContent}
          columnWrapperStyle={styles.gridRow}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={activeColors.primary} />}
          renderItem={({ item, index }) => {
            const condColor = getConditionColor(item.condition);
            const isSaved = savedItemIds.has(item._id);

            return (
              <Animated.View entering={FadeInDown.delay(index * 40).springify()}>
                <TouchableOpacity 
                  activeOpacity={0.88} 
                  style={[styles.gridCard, { backgroundColor: activeColors.card, borderColor: activeColors.border }]}
                  onPress={() => navigation.navigate('TechItemDetail', { id: item._id })}
                >
                  {/* Photo or Icon Box */}
                  <View style={[styles.imagePlaceholder, { backgroundColor: activeColors.surfaceAlt }]}>
                    {item.photos && item.photos.length > 0 ? (
                      <Image source={{ uri: item.photos[0] }} style={styles.cardImage} resizeMode="cover" />
                    ) : (
                      <Feather name="cpu" size={32} color={activeColors.textTertiary} />
                    )}

                    {/* Condition Chip overlay */}
                    <View style={[styles.conditionChipOverlay, { backgroundColor: condColor.bg }]}>
                      <Text style={[styles.conditionChipText, { color: condColor.text }]}>{item.condition}</Text>
                    </View>

                    {/* Save / Wishlist Button */}
                    <TouchableOpacity 
                      style={styles.cardWishlistBtn}
                      onPress={(e) => handleToggleSave(item._id, e)}
                      hitSlop={6}
                    >
                      <Feather 
                        name="heart" 
                        size={15} 
                        color={isSaved ? colors.danger : '#FFFFFF'} 
                        style={isSaved && { transform: [{ scale: 1.1 }] }}
                      />
                    </TouchableOpacity>
                  </View>

                  {/* Card Content */}
                  <View style={styles.infoCol}>
                    <Text style={[styles.categoryLabel, { color: activeColors.textSecondary }]}>{item.category}</Text>
                    <Text style={[styles.itemName, { color: activeColors.text }]} numberOfLines={2}>{item.name}</Text>
                    
                    {/* Spec or Bundle Tag */}
                    {renderCardSpecBadge(item)}

                    <Text style={styles.priceText}>PKR {item.price?.toLocaleString()}</Text>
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
        onPress={() => navigation.navigate('ListTechItem')}
        activeOpacity={0.85}
      >
        <Feather name="plus" size={26} color="#FFFFFF" />
      </TouchableOpacity>

      {/* Comprehensive Filter Bottom Sheet */}
      <BottomSheet ref={filterSheetRef} title="Filter Tech Marketplace">
        <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 420 }}>
          {/* Price Range */}
          <Text style={[styles.sheetSectionTitle, { color: activeColors.textSecondary }]}>Price Range (PKR)</Text>
          <View style={styles.priceInputRow}>
            <TextInput
              style={[styles.priceBox, { backgroundColor: activeColors.inputBg, borderColor: activeColors.border, color: activeColors.text }]}
              placeholder="Min"
              placeholderTextColor={activeColors.textTertiary}
              keyboardType="numeric"
              value={minPrice}
              onChangeText={setMinPrice}
            />
            <Text style={[styles.priceDash, { color: activeColors.textSecondary }]}>—</Text>
            <TextInput
              style={[styles.priceBox, { backgroundColor: activeColors.inputBg, borderColor: activeColors.border, color: activeColors.text }]}
              placeholder="Max"
              placeholderTextColor={activeColors.textTertiary}
              keyboardType="numeric"
              value={maxPrice}
              onChangeText={setMaxPrice}
            />
          </View>

          {/* Condition Filter */}
          <Text style={[styles.sheetSectionTitle, { color: activeColors.textSecondary }]}>Condition</Text>
          <View style={styles.chipRow}>
            {conditions.map(cond => (
              <TouchableOpacity 
                key={cond} 
                style={[styles.sheetChip, { backgroundColor: activeColors.surfaceAlt, borderColor: activeColors.border }, selectedCondition === cond && styles.sheetChipActive]}
                onPress={() => setSelectedCondition(selectedCondition === cond ? '' : cond)}
              >
                <Text style={[styles.sheetChipText, { color: activeColors.textSecondary }, selectedCondition === cond && styles.sheetChipTextActive]}>{cond}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Brand Filter */}
          <Text style={styles.sheetSectionTitle}>Brand</Text>
          <View style={styles.chipRow}>
            {laptopBrands.map(b => (
              <TouchableOpacity 
                key={b} 
                style={[styles.sheetChip, selectedBrand === b && styles.sheetChipActive]}
                onPress={() => setSelectedBrand(selectedBrand === b ? '' : b)}
              >
                <Text style={[styles.sheetChipText, selectedBrand === b && styles.sheetChipTextActive]}>{b}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* RAM Filter */}
          <Text style={styles.sheetSectionTitle}>Minimum RAM</Text>
          <View style={styles.chipRow}>
            {ramOptions.map(ram => (
              <TouchableOpacity 
                key={ram} 
                style={[styles.sheetChip, selectedMinRam === ram.toString() && styles.sheetChipActive]}
                onPress={() => setSelectedMinRam(selectedMinRam === ram.toString() ? '' : ram.toString())}
              >
                <Text style={[styles.sheetChipText, selectedMinRam === ram.toString() && styles.sheetChipTextActive]}>{ram} GB</Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Accessory Types */}
          <Text style={styles.sheetSectionTitle}>Accessory Type</Text>
          <View style={styles.chipRow}>
            {accessoryTypes.map(type => (
              <TouchableOpacity 
                key={type} 
                style={[styles.sheetChip, selectedAccessoryType === type && styles.sheetChipActive]}
                onPress={() => setSelectedAccessoryType(selectedAccessoryType === type ? '' : type)}
              >
                <Text style={[styles.sheetChipText, selectedAccessoryType === type && styles.sheetChipTextActive]}>{type}</Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Feature Toggles */}
          <Text style={styles.sheetSectionTitle}>Special Attributes</Text>
          <View style={styles.toggleRow}>
            <TouchableOpacity 
              style={[styles.featureToggle, warrantyOnly && styles.featureToggleActive]}
              onPress={() => setWarrantyOnly(!warrantyOnly)}
            >
              <Feather name="shield" size={14} color={warrantyOnly ? colors.primary : colors.textSecondary} />
              <Text style={[styles.featureToggleText, warrantyOnly && styles.featureToggleTextActive]}>Under Warranty</Text>
            </TouchableOpacity>

            <TouchableOpacity 
              style={[styles.featureToggle, bundleOnly && styles.featureToggleActive]}
              onPress={() => setBundleOnly(!bundleOnly)}
            >
              <Feather name="package" size={14} color={bundleOnly ? '#8B5CF6' : colors.textSecondary} />
              <Text style={[styles.featureToggleText, bundleOnly && { color: '#8B5CF6', fontWeight: '700' }]}>Bundles Only</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.sheetButtonsRow}>
            <AnimatedButton 
              title="Reset" 
              variant="outline"
              onPress={clearFilters}
              style={{ flex: 1 }}
            />
            <AnimatedButton 
              title="Apply Filters" 
              onPress={() => {
                filterSheetRef.current?.hide();
                fetchTechItems();
              }}
              style={{ flex: 2 }}
            />
          </View>
        </ScrollView>
      </BottomSheet>

      <Toast ref={toastRef} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    paddingHorizontal: spacing.xl, 
    paddingVertical: spacing.md, 
    borderBottomWidth: 1, 
    borderBottomColor: colors.border, 
    backgroundColor: colors.surface 
  },
  headerTitle: { flex: 1, ...typography.h3, color: colors.text, fontWeight: '700', marginLeft: spacing.sm },
  iconBtn: { padding: spacing.xs },
  myListingsBtn: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: 6, 
    paddingVertical: 6, 
    paddingHorizontal: spacing.md, 
    borderRadius: radii.full, 
    borderWidth: 1, 
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft 
  },
  myListingsBtnText: { ...typography.bodySmall, color: colors.primary, fontWeight: '700' },
  searchBarContainer: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    backgroundColor: colors.surface, 
    paddingHorizontal: spacing.md, 
    marginHorizontal: spacing.xl,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
    borderRadius: radii.md, 
    borderWidth: 1, 
    borderColor: colors.border, 
    height: 48 
  },
  searchInput: { flex: 1, ...typography.body, color: colors.text },
  filterActionBtn: {
    width: 36,
    height: 36,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.backgroundAlt
  },
  filterActionBtnActive: {
    backgroundColor: colors.primary
  },
  categoryRow: { 
    borderBottomWidth: 1, 
    borderBottomColor: colors.border, 
    backgroundColor: colors.surface 
  },
  categoryScroll: { 
    paddingHorizontal: spacing.xl, 
    gap: spacing.lg, 
    height: 46, 
    alignItems: 'center' 
  },
  categoryTab: { 
    paddingVertical: spacing.sm, 
    position: 'relative'
  },
  categoryTabActive: {},
  categoryTabText: { ...typography.body, color: colors.textSecondary, fontWeight: '600' },
  categoryTabTextActive: { color: colors.primary, fontWeight: '700' },
  activeUnderline: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 2.5,
    backgroundColor: colors.primary,
    borderRadius: radii.full
  },
  filtersRow: { 
    paddingVertical: spacing.xs, 
    backgroundColor: colors.surface, 
    borderBottomWidth: 1, 
    borderBottomColor: colors.border 
  },
  filtersScroll: { paddingHorizontal: spacing.xl, gap: spacing.xs, alignItems: 'center' },
  activeFilterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.primarySoft,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.primary
  },
  activeFilterPillText: { ...typography.caption, color: colors.primary, fontWeight: '700' },
  clearFiltersBtn: { paddingVertical: spacing.xs, paddingHorizontal: spacing.sm },
  clearFiltersBtnText: { ...typography.caption, color: colors.danger, fontWeight: '700' },
  listContent: { padding: spacing.xl, paddingBottom: 100 },
  gridRow: { justifyContent: 'space-between', marginBottom: spacing.md },
  skeletonGrid: { padding: spacing.xl, gap: spacing.md },
  skeletonRow: { flexDirection: 'row', justifyContent: 'space-between' },
  gridCard: { 
    width: CARD_WIDTH, 
    backgroundColor: colors.surface, 
    borderRadius: radii.md, 
    borderWidth: 1, 
    borderColor: colors.border, 
    overflow: 'hidden', 
    ...shadows.card 
  },
  imagePlaceholder: { 
    width: '100%', 
    height: 110, 
    backgroundColor: colors.backgroundAlt, 
    justifyContent: 'center', 
    alignItems: 'center',
    position: 'relative'
  },
  cardImage: { width: '100%', height: '100%' },
  conditionChipOverlay: {
    position: 'absolute',
    top: 8,
    left: 8,
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: radii.sm
  },
  conditionChipText: { fontSize: 10, fontWeight: '700' },
  cardWishlistBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 26,
    height: 26,
    borderRadius: radii.full,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  infoCol: { padding: spacing.md, gap: 3 },
  categoryLabel: { fontSize: 10, color: colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: '600' },
  itemName: { ...typography.body, fontWeight: '700', color: colors.text, height: 38 },
  specTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primarySoft,
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: radii.sm,
    alignSelf: 'flex-start',
    marginVertical: 2
  },
  specTagText: { fontSize: 10, color: colors.primary, fontWeight: '600' },
  priceText: { ...typography.bodyLarge, fontWeight: '800', color: colors.accent, marginTop: 4 },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xxxl, marginTop: 30 },
  emptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: radii.full,
    backgroundColor: colors.backgroundAlt,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md
  },
  emptyTitle: { ...typography.h3, color: colors.text, textAlign: 'center', fontWeight: '700' },
  emptyText: { ...typography.body, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.xs, maxWidth: 280 },
  fab: { 
    position: 'absolute', 
    bottom: spacing.xxl, 
    right: spacing.xl, 
    width: 54, 
    height: 54, 
    borderRadius: radii.full, 
    backgroundColor: colors.primary, 
    alignItems: 'center', 
    justifyContent: 'center', 
    ...shadows.elevated, 
    zIndex: 99 
  },
  sheetSectionTitle: { ...typography.label, color: colors.textSecondary, marginTop: spacing.md, marginBottom: spacing.xs },
  priceInputRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.xs },
  priceBox: {
    flex: 1,
    height: 42,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.sm,
    paddingHorizontal: spacing.md,
    ...typography.body,
    color: colors.text
  },
  priceDash: { ...typography.body, color: colors.textSecondary },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.xs },
  sheetChip: { 
    paddingVertical: 6, 
    paddingHorizontal: spacing.md, 
    borderRadius: radii.full, 
    borderWidth: 1, 
    borderColor: colors.border, 
    backgroundColor: colors.surface 
  },
  sheetChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  sheetChipText: { ...typography.bodySmall, color: colors.textSecondary, fontWeight: '600' },
  sheetChipTextActive: { color: '#FFFFFF', fontWeight: '700' },
  toggleRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs, marginBottom: spacing.lg },
  featureToggle: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface
  },
  featureToggleActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft
  },
  featureToggleText: { ...typography.bodySmall, color: colors.textSecondary, fontWeight: '600' },
  featureToggleTextActive: { color: colors.primary, fontWeight: '700' },
  sheetButtonsRow: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.base, marginBottom: spacing.xl }
});
