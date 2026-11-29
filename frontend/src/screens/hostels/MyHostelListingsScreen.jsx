import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  Alert,
  Image
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, { FadeInRight } from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import { colors, typography, spacing, radii } from '../../theme';
import api from '../../utils/api';
import GlassCard from '../../components/glass/GlassCard';
import SkeletonShimmer from '../../components/animated/SkeletonShimmer';
import Toast from '../../components/animated/Toast';

export default function MyHostelListingsScreen({ navigation }) {
  const toastRef = useRef(null);

  const [activeTab, setActiveTab] = useState('listings'); // 'listings' | 'saved'
  const [listings, setListings] = useState([]);
  const [savedHostels, setSavedHostels] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      if (activeTab === 'listings') {
        const response = await api.get('/hostels/my/listings');
        const data = response.data;
        setListings(Array.isArray(data) ? data : (Array.isArray(data?.hostels) ? data.hostels : []));
      } else {
        const response = await api.get('/hostels/saved');
        const data = response.data;
        setSavedHostels(Array.isArray(data) ? data : (Array.isArray(data?.savedHostels) ? data.savedHostels : []));
      }
    } catch (e) {
      console.error(e);
      toastRef.current?.show('Failed to fetch data', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [activeTab]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchData();
    setRefreshing(false);
  };

  const handleDeleteListing = (id) => {
    Alert.alert('Delete Listing', 'Are you sure you want to permanently delete this listing?', [
      { text: 'Cancel', style: 'cancel' },
      { 
        text: 'Delete', 
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/hostels/${id}`);
            toastRef.current?.show('Listing removed successfully', 'success');
            fetchData();
          } catch (e) {
            toastRef.current?.show('Failed to delete listing', 'error');
          }
        }
      }
    ]);
  };

  const handleUnsave = async (id) => {
    try {
      await api.post(`/hostels/${id}/save`);
      toastRef.current?.show('Removed from saved', 'success');
      setSavedHostels(prev => prev.filter(h => (h._id || h) !== id));
    } catch (e) {
      toastRef.current?.show('Failed to remove from saved', 'error');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Feather name="arrow-left" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Hostels Manager</Text>
        <TouchableOpacity 
          onPress={() => navigation.navigate('AddHostel')} 
          style={styles.addBtn}
        >
          <Feather name="plus" size={16} color="#FFFFFF" />
          <Text style={styles.addBtnText}>Offer</Text>
        </TouchableOpacity>
      </View>

      {/* Segmented Tab Bar */}
      <View style={styles.tabBar}>
        <TouchableOpacity 
          style={[styles.tabItem, activeTab === 'listings' && styles.tabItemActive]}
          onPress={() => setActiveTab('listings')}
        >
          <Feather 
            name="list" 
            size={15} 
            color={activeTab === 'listings' ? colors.primary : colors.textSecondary} 
          />
          <Text style={[styles.tabText, activeTab === 'listings' && styles.tabTextActive]}>
            My Listings ({listings.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={[styles.tabItem, activeTab === 'saved' && styles.tabItemActive]}
          onPress={() => setActiveTab('saved')}
        >
          <Feather 
            name="heart" 
            size={15} 
            color={activeTab === 'saved' ? colors.danger : colors.textSecondary} 
          />
          <Text style={[styles.tabText, activeTab === 'saved' && styles.tabTextActive]}>
            Saved Hostels ({savedHostels.length})
          </Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.skeletonList}>
          <SkeletonShimmer height={130} style={styles.skeletonCard} />
          <SkeletonShimmer height={130} style={styles.skeletonCard} />
        </View>
      ) : activeTab === 'listings' ? (
        /* MY OFFERED LISTINGS */
        listings.length === 0 ? (
          <View style={styles.empty}>
            <Feather name="file-text" size={48} color={colors.textTertiary} />
            <Text style={styles.emptyTitle}>No hostel listings yet</Text>
            <Text style={styles.emptyText}>Offer a verified student hostel for students around CUI campus.</Text>
            <TouchableOpacity 
              style={styles.emptyActionBtn}
              onPress={() => navigation.navigate('AddHostel')}
            >
              <Text style={styles.emptyActionBtnText}>+ Add Listing</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={listings}
            keyExtractor={(item) => item._id}
            contentContainerStyle={styles.listContent}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
            renderItem={({ item, index }) => (
              <Animated.View entering={FadeInRight.delay(index * 60)}>
                <GlassCard style={styles.listingCard}>
                  <View style={styles.infoRow}>
                    <View style={{ flex: 1 }}>
                      <View style={styles.titleRow}>
                        <Text style={styles.nameText} numberOfLines={1}>{item.name}</Text>
                        <Text style={[
                          styles.statusBadge,
                          item.status === 'approved' ? styles.statusApproved :
                          item.status === 'pending' ? styles.statusPending : styles.statusRejected
                        ]}>
                          {item.status.toUpperCase()}
                        </Text>
                      </View>
                      <Text style={styles.addressText} numberOfLines={1}>📍 {item.address}</Text>
                      <Text style={styles.priceText}>PKR {item.pricePerMonth?.toLocaleString()} <Text style={styles.priceSub}>/ month</Text></Text>
                    </View>
                  </View>

                  {/* Rejected Reason Banner & Edit Button */}
                  {item.status === 'rejected' && (
                    <View style={styles.rejectionCard}>
                      <View style={styles.reasonHeader}>
                        <Feather name="alert-circle" size={14} color={colors.danger} />
                        <Text style={styles.reasonTitle}>Changes Requested by Admin</Text>
                      </View>
                      <Text style={styles.reasonBody}>{item.rejectionReason || 'Please review campus policy guidelines.'}</Text>
                      
                      <TouchableOpacity 
                        style={styles.resubmitBtn}
                        onPress={() => navigation.navigate('AddHostel', { editHostel: item })}
                      >
                        <Feather name="edit-3" size={14} color="#FFFFFF" />
                        <Text style={styles.resubmitBtnText}>Edit & Resubmit Listing</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {/* Actions Row */}
                  <View style={styles.listingActionsRow}>
                    <TouchableOpacity 
                      style={styles.viewDetailBtn}
                      onPress={() => navigation.navigate('HostelDetail', { id: item._id })}
                    >
                      <Text style={styles.viewDetailBtnText}>Preview Listing →</Text>
                    </TouchableOpacity>

                    <View style={styles.actionBtnsGroup}>
                      <TouchableOpacity 
                        style={styles.actionIconBtn}
                        onPress={() => navigation.navigate('AddHostel', { editHostel: item })}
                      >
                        <Feather name="edit-2" size={16} color={colors.primary} />
                      </TouchableOpacity>
                      <TouchableOpacity 
                        style={styles.actionIconBtn}
                        onPress={() => handleDeleteListing(item._id)}
                      >
                        <Feather name="trash-2" size={16} color={colors.danger} />
                      </TouchableOpacity>
                    </View>
                  </View>
                </GlassCard>
              </Animated.View>
            )}
          />
        )
      ) : (
        /* SAVED HOSTELS */
        savedHostels.length === 0 ? (
          <View style={styles.empty}>
            <Feather name="heart" size={48} color={colors.textTertiary} />
            <Text style={styles.emptyTitle}>No saved hostels</Text>
            <Text style={styles.emptyText}>Tap the heart icon on any hostel listing to save it here for quick access.</Text>
          </View>
        ) : (
          <FlatList
            data={savedHostels}
            keyExtractor={(item) => item._id}
            contentContainerStyle={styles.listContent}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
            renderItem={({ item, index }) => {
              if (item.isUnavailable || item.isActive === false) {
                return (
                  <Animated.View entering={FadeInRight.delay(index * 60)}>
                    <GlassCard style={[styles.listingCard, { opacity: 0.6 }]}>
                      <View style={styles.infoRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.nameText, { textDecorationLine: 'line-through' }]}>{item.name || 'Hostel'}</Text>
                          <Text style={styles.unavailableText}>⚠️ No longer available on campus platform</Text>
                        </View>
                        <TouchableOpacity onPress={() => handleUnsave(item._id)} style={styles.actionIconBtn}>
                          <Feather name="trash-2" size={16} color={colors.danger} />
                        </TouchableOpacity>
                      </View>
                    </GlassCard>
                  </Animated.View>
                );
              }

              return (
                <Animated.View entering={FadeInRight.delay(index * 60)}>
                  <TouchableOpacity 
                    activeOpacity={0.9}
                    onPress={() => navigation.navigate('HostelDetail', { id: item._id })}
                  >
                    <GlassCard style={styles.savedCard}>
                      <View style={styles.savedThumbContainer}>
                        {item.photos && item.photos.length > 0 ? (
                          <Image source={{ uri: item.photos[0] }} style={styles.savedThumbImg} />
                        ) : (
                          <Feather name="home" size={28} color={colors.textTertiary} />
                        )}
                      </View>
                      <View style={{ flex: 1, marginLeft: spacing.base }}>
                        <View style={styles.titleRow}>
                          <Text style={styles.nameText} numberOfLines={1}>{item.name}</Text>
                          <TouchableOpacity onPress={() => handleUnsave(item._id)}>
                            <Feather name="heart" size={18} color={colors.danger} />
                          </TouchableOpacity>
                        </View>
                        <Text style={styles.addressText} numberOfLines={1}>📍 {item.address}</Text>
                        <Text style={styles.priceText}>
                          PKR {item.pricePerMonth?.toLocaleString()}
                          <Text style={styles.priceSub}>/mo</Text>
                        </Text>
                      </View>
                    </GlassCard>
                  </TouchableOpacity>
                </Animated.View>
              );
            }}
          />
        )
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
    justifyContent: 'space-between', 
    paddingHorizontal: spacing.base, 
    paddingVertical: spacing.sm, 
    borderBottomWidth: 1, 
    borderBottomColor: colors.border, 
    backgroundColor: colors.surface 
  },
  backBtn: { padding: spacing.xs },
  headerTitle: { ...typography.h3, color: colors.text, fontWeight: '700', flex: 1, marginLeft: spacing.sm },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.full,
  },
  addBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 12 },

  tabBar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: spacing.md,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabItemActive: {
    borderBottomColor: colors.primary,
  },
  tabText: { ...typography.bodySmall, color: colors.textSecondary, fontWeight: '600' },
  tabTextActive: { color: colors.primary, fontWeight: '700' },

  skeletonList: { padding: spacing.base, gap: spacing.base },
  skeletonCard: { borderRadius: radii.lg },
  listContent: { padding: spacing.base, gap: spacing.base },

  listingCard: {
    borderRadius: radii.lg,
    padding: spacing.base,
    marginBottom: spacing.xs,
  },
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  titleRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 },
  nameText: { ...typography.bodyLarge, fontWeight: '700', color: colors.text, flex: 1, marginRight: spacing.sm },
  addressText: { ...typography.bodySmall, color: colors.textSecondary, marginVertical: 2 },
  priceText: { ...typography.bodyLarge, fontWeight: '800', color: colors.primary, marginTop: 4 },
  priceSub: { fontSize: 11, fontWeight: '400', color: colors.textSecondary },

  statusBadge: { ...typography.label, fontSize: 9, paddingVertical: 3, paddingHorizontal: 7, borderRadius: radii.full, overflow: 'hidden' },
  statusApproved: { backgroundColor: 'rgba(16, 185, 129, 0.15)', color: colors.accent },
  statusPending: { backgroundColor: 'rgba(245, 158, 11, 0.15)', color: colors.warning },
  statusRejected: { backgroundColor: 'rgba(239, 68, 68, 0.15)', color: colors.danger },

  rejectionCard: {
    marginTop: spacing.sm,
    padding: spacing.base,
    backgroundColor: 'rgba(239, 68, 68, 0.08)',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.2)',
  },
  reasonHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  reasonTitle: { ...typography.bodySmall, color: colors.danger, fontWeight: '700' },
  reasonBody: { ...typography.caption, color: colors.text, marginBottom: spacing.sm },
  resubmitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.danger,
    paddingVertical: 7,
    borderRadius: radii.md,
  },
  resubmitBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },

  listingActionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.md,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  viewDetailBtn: { paddingVertical: 4 },
  viewDetailBtnText: { ...typography.caption, color: colors.primary, fontWeight: '700' },
  actionBtnsGroup: { flexDirection: 'row', gap: spacing.sm },
  actionIconBtn: { padding: 6, borderRadius: radii.sm, backgroundColor: colors.background },

  savedCard: {
    flexDirection: 'row',
    borderRadius: radii.lg,
    padding: spacing.base,
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  savedThumbContainer: {
    width: 75,
    height: 75,
    borderRadius: radii.md,
    backgroundColor: colors.backgroundAlt,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  savedThumbImg: { width: '100%', height: '100%' },
  unavailableText: { ...typography.caption, color: colors.danger, marginTop: 4 },

  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xxxl, marginTop: 40 },
  emptyTitle: { ...typography.h3, color: colors.text, fontWeight: '700', marginTop: spacing.base },
  emptyText: { ...typography.bodySmall, color: colors.textSecondary, textAlign: 'center', marginTop: 4 },
  emptyActionBtn: {
    marginTop: spacing.base,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
    borderRadius: radii.full,
  },
  emptyActionBtnText: { color: '#FFFFFF', fontWeight: '700' }
});
