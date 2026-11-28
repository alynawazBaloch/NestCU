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
import Animated, { FadeInRight } from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import { colors, typography, spacing, radii, shadows } from '../../theme';
import api from '../../utils/api';
import { useAuthStore } from '../../store/authStore';
import GlassCard from '../../components/glass/GlassCard';
import SkeletonShimmer from '../../components/animated/SkeletonShimmer';
import Toast from '../../components/animated/Toast';

export default function MyTechListingsScreen({ navigation }) {
  const { user: currentUser } = useAuthStore();
  const toastRef = useRef(null);
  const [activeTab, setActiveTab] = useState('available');
  const [techItems, setTechItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchMyTech = async () => {
    setLoading(true);
    try {
      const userId = currentUser?._id || currentUser?.id;
      const response = await api.get('/tech', {
        params: {
          seller: userId,
          status: activeTab
        }
      });
      setTechItems(response.data.techItems || []);
    } catch (e) {
      console.error(e);
      toastRef.current?.show('Failed to fetch items', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMyTech();
  }, [activeTab]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchMyTech();
    setRefreshing(false);
  };

  const handleToggleStatus = async (id, currentStatus) => {
    const nextStatus = currentStatus === 'available' ? 'sold' : 'available';
    try {
      await api.put(`/tech/${id}/status`, { status: nextStatus });
      toastRef.current?.show(`Marked listing as ${nextStatus}!`, 'success');
      fetchMyTech();
    } catch (err) {
      toastRef.current?.show('Failed to update status', 'error');
    }
  };

  const handleDelete = (id) => {
    Alert.alert('Delete Tech Listing', 'Are you sure you want to remove this listing from campus marketplace?', [
      { text: 'Cancel', style: 'cancel' },
      { 
        text: 'Delete', 
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/tech/${id}`);
            toastRef.current?.show('Listing removed', 'success');
            fetchMyTech();
          } catch (e) {
            toastRef.current?.show('Failed to delete item', 'error');
          }
        }
      }
    ]);
  };

  const filteredItems = techItems.filter(t => t.status === activeTab);

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.iconBtn}>
          <Feather name="arrow-left" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>My Tech Listings</Text>
        <TouchableOpacity 
          onPress={() => navigation.navigate('ListTechItem')}
          style={styles.headerAddBtn}
        >
          <Feather name="plus" size={16} color={colors.primary} />
          <Text style={styles.headerAddText}>New</Text>
        </TouchableOpacity>
      </View>

      {/* Tabs */}
      <View style={styles.tabContainer}>
        <TouchableOpacity 
          style={[styles.tab, activeTab === 'available' && styles.tabActive]}
          onPress={() => setActiveTab('available')}
        >
          <Text style={[styles.tabText, activeTab === 'available' && styles.tabTextActive]}>
            Active / Available
          </Text>
          {activeTab === 'available' && <View style={styles.tabUnderline} />}
        </TouchableOpacity>
        <TouchableOpacity 
          style={[styles.tab, activeTab === 'sold' && styles.tabActive]}
          onPress={() => setActiveTab('sold')}
        >
          <Text style={[styles.tabText, activeTab === 'sold' && styles.tabTextActive]}>
            Sold / Archived
          </Text>
          {activeTab === 'sold' && <View style={styles.tabUnderline} />}
        </TouchableOpacity>
      </View>

      {/* Stale Listing Seller Nudge Banner for Active Listings */}
      {activeTab === 'available' && filteredItems.length > 0 && (
        <View style={styles.nudgeBanner}>
          <Feather name="info" size={16} color={colors.primary} />
          <Text style={styles.nudgeText}>
            Sold your device on campus? Remember to mark it as sold so buyers know it's no longer available.
          </Text>
        </View>
      )}

      {loading ? (
        <View style={styles.skeletonList}>
          <SkeletonShimmer height={110} style={{ borderRadius: radii.md, marginBottom: spacing.md }} />
          <SkeletonShimmer height={110} style={{ borderRadius: radii.md, marginBottom: spacing.md }} />
        </View>
      ) : filteredItems.length === 0 ? (
        <View style={styles.empty}>
          <Feather name="cpu" size={54} color={colors.textTertiary} />
          <Text style={styles.emptyTitle}>
            {activeTab === 'available' ? 'No active listings' : 'No sold items yet'}
          </Text>
          <Text style={styles.emptyText}>
            {activeTab === 'available' 
              ? 'List your laptops, calculators, or accessories to reach thousands of campus buyers.' 
              : 'Items marked as sold will appear here.'}
          </Text>
        </View>
      ) : (
        <FlatList
          data={filteredItems}
          keyExtractor={(item) => item._id}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.primary} />}
          renderItem={({ item, index }) => (
            <Animated.View entering={FadeInRight.delay(index * 50)}>
              <GlassCard style={styles.listingCard}>
                <TouchableOpacity 
                  style={{ flex: 1 }}
                  onPress={() => navigation.navigate('TechItemDetail', { id: item._id })}
                >
                  <View style={styles.topBadgeRow}>
                    <Text style={styles.categoryBadge}>{item.category}</Text>
                    {item.isBundle && (
                      <View style={styles.bundleBadge}>
                        <Text style={styles.bundleBadgeText}>Bundle</Text>
                      </View>
                    )}
                    {item.pendingOffersCount > 0 && (
                      <View style={styles.offerBadge}>
                        <Text style={styles.offerBadgeText}>
                          💰 {item.pendingOffersCount} {item.pendingOffersCount === 1 ? 'Offer' : 'Offers'}
                        </Text>
                      </View>
                    )}
                  </View>

                  <Text style={styles.nameText} numberOfLines={1}>{item.name}</Text>
                  
                  {item.specs?.brand || item.specs?.processor || item.specs?.ram ? (
                    <Text style={styles.specsSubText} numberOfLines={1}>
                      {[item.specs.brand, item.specs.processor, item.specs.ram ? `${item.specs.ram}GB RAM` : null].filter(Boolean).join(' · ')}
                    </Text>
                  ) : null}

                  <Text style={styles.priceText}>PKR {item.price?.toLocaleString()}</Text>
                </TouchableOpacity>

                <View style={styles.actionCol}>
                  <TouchableOpacity 
                    style={[
                      styles.toggleBtn, 
                      item.status === 'sold' ? styles.toggleBtnSold : styles.toggleBtnAvail
                    ]}
                    onPress={() => handleToggleStatus(item._id, item.status)}
                  >
                    <Feather 
                      name={item.status === 'available' ? "check-circle" : "rotate-ccw"} 
                      size={14} 
                      color={item.status === 'available' ? '#10B981' : colors.textSecondary} 
                    />
                    <Text style={[
                      styles.toggleBtnText, 
                      item.status === 'available' && { color: '#10B981' }
                    ]}>
                      {item.status === 'available' ? 'Mark Sold' : 'Relist'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity onPress={() => handleDelete(item._id)} style={styles.deleteBtn}>
                    <Feather name="trash-2" size={16} color={colors.danger} />
                  </TouchableOpacity>
                </View>
              </GlassCard>
            </Animated.View>
          )}
        />
      )}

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
  headerAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: spacing.md,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft
  },
  headerAddText: { ...typography.bodySmall, color: colors.primary, fontWeight: '700' },
  tabContainer: { 
    flexDirection: 'row', 
    backgroundColor: colors.surface, 
    borderBottomWidth: 1, 
    borderBottomColor: colors.border 
  },
  tab: { 
    flex: 1, 
    alignItems: 'center', 
    paddingVertical: spacing.md, 
    position: 'relative'
  },
  tabActive: {},
  tabText: { ...typography.body, color: colors.textSecondary, fontWeight: '600' },
  tabTextActive: { color: colors.primary, fontWeight: '700' },
  tabUnderline: {
    position: 'absolute',
    bottom: 0,
    left: 20,
    right: 20,
    height: 2.5,
    backgroundColor: colors.primary,
    borderRadius: radii.full
  },
  nudgeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.primarySoft,
    marginHorizontal: spacing.xl,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.primaryLight
  },
  nudgeText: { ...typography.caption, color: colors.primaryDark, flex: 1, lineHeight: 16 },
  skeletonList: { padding: spacing.xl },
  listContent: { padding: spacing.xl, gap: spacing.md, paddingBottom: 60 },
  listingCard: { 
    flexDirection: 'row', 
    borderRadius: radii.lg, 
    padding: spacing.lg, 
    justifyContent: 'space-between', 
    alignItems: 'center',
    marginBottom: spacing.md
  },
  topBadgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  categoryBadge: { fontSize: 10, fontWeight: '700', color: colors.primary, textTransform: 'uppercase' },
  bundleBadge: { backgroundColor: 'rgba(139, 92, 246, 0.15)', paddingHorizontal: 6, borderRadius: radii.sm },
  bundleBadgeText: { fontSize: 10, fontWeight: '700', color: '#8B5CF6' },
  offerBadge: { backgroundColor: 'rgba(245, 158, 11, 0.15)', paddingHorizontal: 6, paddingVertical: 1, borderRadius: radii.sm },
  offerBadgeText: { fontSize: 10, fontWeight: '800', color: '#D97706' },
  nameText: { ...typography.bodyLarge, fontWeight: '700', color: colors.text },
  specsSubText: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  priceText: { ...typography.bodyLarge, fontWeight: '800', color: colors.accent, marginTop: 4 },
  actionCol: { alignItems: 'flex-end', gap: spacing.md },
  toggleBtn: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: 4, 
    paddingVertical: 6, 
    paddingHorizontal: spacing.md, 
    borderRadius: radii.md,
    borderWidth: 1 
  },
  toggleBtnAvail: { backgroundColor: 'rgba(16, 185, 129, 0.12)', borderColor: 'rgba(16, 185, 129, 0.3)' },
  toggleBtnSold: { backgroundColor: colors.backgroundAlt, borderColor: colors.border },
  toggleBtnText: { ...typography.bodySmall, fontWeight: '700', color: colors.textSecondary },
  deleteBtn: { padding: 6 },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xxxl, marginTop: 40 },
  emptyTitle: { ...typography.h3, color: colors.text, fontWeight: '700', marginTop: spacing.md },
  emptyText: { ...typography.body, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.xs, maxWidth: 280 }
});
