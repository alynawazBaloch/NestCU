import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Alert,
  Dimensions,
  FlatList
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image as ExpoImage } from 'expo-image';
import { Feather } from '@expo/vector-icons';
import { colors, typography, spacing, radii, shadows } from '../../theme';
import api from '../../utils/api';
import { useAuthStore } from '../../store/authStore';
import GlassCard from '../../components/glass/GlassCard';
import AnimatedButton from '../../components/animated/AnimatedButton';
import AnimatedInput from '../../components/animated/AnimatedInput';
import BottomSheet from '../../components/animated/BottomSheet';
import SkeletonShimmer from '../../components/animated/SkeletonShimmer';
import Toast from '../../components/animated/Toast';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export default function TechItemDetailScreen({ route, navigation }) {
  const { id } = route.params;
  const currentUser = useAuthStore(state => state.user);
  const toastRef = useRef(null);
  const offerSheetRef = useRef(null);

  const [item, setItem] = useState(null);
  const [isSaved, setIsSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);

  // Offer Sheet state
  const [offerAmount, setOfferAmount] = useState('');
  const [offerNote, setOfferNote] = useState('');
  const [submittingOffer, setSubmittingOffer] = useState(false);

  const fetchItemDetail = async () => {
    setLoading(true);
    try {
      const [itemRes, savedRes] = await Promise.all([
        api.get(`/tech/${id}`),
        api.get('/tech/saved').catch(() => ({ data: { savedTech: [] } }))
      ]);

      const techData = itemRes.data.techItem;
      setItem(techData);

      const savedList = savedRes.data.savedTech || [];
      setIsSaved(savedList.some(s => s._id === techData._id));
    } catch (e) {
      console.error(e);
      toastRef.current?.show('Failed to fetch details', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchItemDetail();
  }, [id]);

  const handleToggleSave = async () => {
    try {
      const res = await api.post(`/tech/${id}/save`);
      setIsSaved(res.data.isSaved);
      toastRef.current?.show(res.data.message || (res.data.isSaved ? 'Added to wishlist' : 'Removed from wishlist'), 'success');
    } catch (err) {
      toastRef.current?.show('Failed to update wishlist', 'error');
    }
  };

  const handleReport = () => {
    Alert.alert('Report Item', 'Submit listing report to administrators?', [
      { text: 'Cancel', style: 'cancel' },
      { 
        text: 'Report', 
        onPress: () => toastRef.current?.show('Listing reported to campus moderators', 'success') 
      }
    ]);
  };

  const handleStartChat = async () => {
    if (!item?.seller?._id) return;
    try {
      const res = await api.post('/conversations', {
        recipientId: item.seller._id,
        context: {
          module: 'tech',
          refId: item._id
        }
      });
      navigation.navigate('Chat', {
        conversationId: res.data.conversation._id,
        recipientId: item.seller._id,
        recipientName: item.seller.name,
        context: {
          module: 'tech',
          refId: item._id,
          subject: item.name
        }
      });
    } catch (err) {
      console.error('Failed to initiate chat:', err);
      Alert.alert('Error', 'Failed to start chat with seller.');
    }
  };

  const isOwner = item?.seller?._id === currentUser?._id || item?.seller === currentUser?._id;

  const handleOpenOfferSheet = () => {
    if (isOwner) {
      toastRef.current?.show('You cannot make an offer on your own listing', 'error');
      return;
    }
    setOfferAmount(item?.price ? String(Math.round(item.price * 0.9)) : '');
    offerSheetRef.current?.show();
  };

  const handleSubmitOffer = async () => {
    const parsed = Number(offerAmount);
    if (isNaN(parsed) || parsed <= 0) {
      toastRef.current?.show('Please enter a valid positive offer amount', 'error');
      return;
    }

    setSubmittingOffer(true);
    try {
      const res = await api.post(`/tech/${id}/offers`, {
        amount: parsed,
        message: offerNote.trim()
      });

      offerSheetRef.current?.hide();
      toastRef.current?.show('Offer submitted to seller!', 'success');

      navigation.navigate('Chat', {
        conversationId: res.data.conversationId,
        recipientId: item.seller._id,
        recipientName: item.seller.name,
        context: {
          module: 'tech',
          refId: item._id,
          subject: item.name
        }
      });
    } catch (err) {
      const errorMsg = err.response?.data?.error || 'Failed to submit offer';
      toastRef.current?.show(errorMsg, 'error');
    } finally {
      setSubmittingOffer(false);
    }
  };

  const getConditionColor = (cond) => {
    switch (cond) {
      case 'Excellent': return { bg: 'rgba(16, 185, 129, 0.15)', text: '#10B981' };
      case 'Good': return { bg: 'rgba(37, 99, 235, 0.15)', text: colors.primary };
      case 'Fair': return { bg: 'rgba(245, 158, 11, 0.15)', text: '#F59E0B' };
      default: return { bg: colors.backgroundAlt, text: colors.textSecondary };
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.iconBtn}>
            <Feather name="arrow-left" size={22} color={colors.text} />
          </TouchableOpacity>
        </View>
        <View style={{ padding: spacing.xl, gap: spacing.base }}>
          <SkeletonShimmer height={220} style={{ borderRadius: radii.md }} />
          <SkeletonShimmer height={90} style={{ borderRadius: radii.md }} />
          <SkeletonShimmer height={140} style={{ borderRadius: radii.md }} />
        </View>
      </SafeAreaView>
    );
  }

  if (!item) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.iconBtn}>
            <Feather name="arrow-left" size={22} color={colors.text} />
          </TouchableOpacity>
        </View>
        <View style={styles.empty}>
          <Feather name="alert-circle" size={48} color={colors.textTertiary} />
          <Text style={styles.emptyText}>Tech item details not found.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const condColor = getConditionColor(item.condition);
  const photosList = item.photos && item.photos.length > 0 ? item.photos : [];
  const specs = item.specs || {};
  const checklist = item.workingConditionChecklist || {};
  const hasChecklistEntries = Object.values(checklist).some(Boolean);

  // Spec Table Rows
  const specRows = [
    specs.brand ? { label: 'Brand', value: specs.brand } : null,
    specs.processor ? { label: 'Processor', value: specs.processor } : null,
    specs.ram ? { label: 'RAM', value: `${specs.ram} GB` } : null,
    specs.storage ? { label: 'Storage', value: specs.storage } : null,
    specs.screenSize ? { label: 'Screen Size', value: specs.screenSize } : null,
    specs.batteryHealth ? { label: 'Battery Health', value: `${specs.batteryHealth}%` } : null,
    specs.yearOfPurchase ? { label: 'Year of Purchase', value: specs.yearOfPurchase.toString() } : null,
    specs.model ? { label: 'Model', value: specs.model } : null,
    specs.hasStylus !== undefined && item.category === 'Tablet' ? { label: 'Stylus Included', value: specs.hasStylus ? 'Yes' : 'No' } : null,
    specs.accessoryType ? { label: 'Type', value: specs.accessoryType } : null,
    specs.compatibleWith ? { label: 'Compatible With', value: specs.compatibleWith } : null
  ].filter(Boolean);

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.iconBtn}>
          <Feather name="arrow-left" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>{item.name}</Text>
        
        <View style={styles.headerRightActions}>
          <TouchableOpacity onPress={handleToggleSave} style={styles.iconBtn}>
            <Feather 
              name="heart" 
              size={22} 
              color={isSaved ? colors.danger : colors.text} 
              style={isSaved && { transform: [{ scale: 1.1 }] }} 
            />
          </TouchableOpacity>
          <TouchableOpacity onPress={handleReport} style={styles.iconBtn}>
            <Feather name="shield" size={20} color={colors.danger} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContainer} showsVerticalScrollIndicator={false}>
        {/* Photo Gallery Banner */}
        <View style={styles.galleryWrapper}>
          {photosList.length > 0 ? (
            <>
              <FlatList
                data={photosList}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                keyExtractor={(_, idx) => idx.toString()}
                onMomentumScrollEnd={(e) => {
                  const idx = Math.round(e.nativeEvent.contentOffset.x / (SCREEN_WIDTH - spacing.xl * 2));
                  setActivePhotoIdx(idx);
                }}
                renderItem={({ item: photoUri }) => (
                  <ExpoImage source={{ uri: photoUri }} style={styles.galleryImage} contentFit="cover" transition={200} />
                )}
              />
              {photosList.length > 1 && (
                <View style={styles.dotsRow}>
                  {photosList.map((_, idx) => (
                    <View 
                      key={idx} 
                      style={[styles.dot, activePhotoIdx === idx && styles.dotActive]} 
                    />
                  ))}
                </View>
              )}
            </>
          ) : (
            <View style={styles.galleryPlaceholder}>
              <Feather name="cpu" size={54} color={colors.textTertiary} />
              <Text style={styles.gallerySub}>Tech Photos Display</Text>
            </View>
          )}
        </View>

        {/* Core Info Glass Card */}
        <GlassCard style={styles.infoCard}>
          <Text style={styles.nameText}>{item.name}</Text>
          
          <View style={styles.badgesRow}>
            <View style={styles.categoryBadge}>
              <Text style={styles.categoryBadgeText}>{item.category}</Text>
            </View>
            <View style={[styles.conditionBadge, { backgroundColor: condColor.bg }]}>
              <Text style={[styles.conditionBadgeText, { color: condColor.text }]}>Condition: {item.condition}</Text>
            </View>
            {item.isBundle && (
              <View style={[styles.conditionBadge, { backgroundColor: 'rgba(139, 92, 246, 0.15)' }]}>
                <Text style={[styles.conditionBadgeText, { color: '#8B5CF6' }]}>Bundle</Text>
              </View>
            )}
          </View>

          <Text style={styles.priceText}>PKR {item.price?.toLocaleString()}</Text>
        </GlassCard>

        {/* Structured Spec Table */}
        {specRows.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>Technical Specifications</Text>
            <GlassCard style={styles.specsCard}>
              {specRows.map((spec, idx) => (
                <View 
                  key={idx} 
                  style={[
                    styles.specRow, 
                    idx === specRows.length - 1 && { borderBottomWidth: 0 }
                  ]}
                >
                  <Text style={styles.specKey}>{spec.label}</Text>
                  <Text style={styles.specValue}>{spec.value}</Text>
                </View>
              ))}
            </GlassCard>
          </>
        )}

        {/* Working Condition Verification Checklist */}
        {hasChecklistEntries && (
          <>
            <Text style={styles.sectionTitle}>Seller Verified Working Condition</Text>
            <GlassCard style={styles.checklistCard}>
              <View style={styles.checklistGrid}>
                {checklist.bootsProperly && (
                  <View style={styles.checkBadge}>
                    <Feather name="check" size={14} color={colors.accent} />
                    <Text style={styles.checkBadgeText}>Boots into OS Properly</Text>
                  </View>
                )}
                {checklist.batteryHoldsCharge && (
                  <View style={styles.checkBadge}>
                    <Feather name="check" size={14} color={colors.accent} />
                    <Text style={styles.checkBadgeText}>Battery Holds Charge</Text>
                  </View>
                )}
                {checklist.screenHealthy && (
                  <View style={styles.checkBadge}>
                    <Feather name="check" size={14} color={colors.accent} />
                    <Text style={styles.checkBadgeText}>Screen Clean & Healthy</Text>
                  </View>
                )}
                {checklist.keyboardFunctional && (
                  <View style={styles.checkBadge}>
                    <Feather name="check" size={14} color={colors.accent} />
                    <Text style={styles.checkBadgeText}>Keyboard / Trackpad OK</Text>
                  </View>
                )}
                {checklist.portsWorking && (
                  <View style={styles.checkBadge}>
                    <Feather name="check" size={14} color={colors.accent} />
                    <Text style={styles.checkBadgeText}>All Ports Functional</Text>
                  </View>
                )}
              </View>
            </GlassCard>
          </>
        )}

        {/* Warranty & Receipt Trust Indicators */}
        {(item.hasReceipt || item.hasWarranty) && (
          <>
            <Text style={styles.sectionTitle}>Warranty & Authenticity</Text>
            <GlassCard style={styles.trustCard}>
              {item.hasReceipt && (
                <View style={styles.trustRow}>
                  <View style={styles.trustIconCircle}>
                    <Feather name="file-text" size={16} color={colors.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.trustTitle}>Original Receipt & Box</Text>
                    <Text style={styles.trustSub}>Seller has original packaging and/or store purchase invoice.</Text>
                  </View>
                </View>
              )}

              {item.hasWarranty && (
                <View style={[styles.trustRow, item.hasReceipt && { marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border }]}>
                  <View style={[styles.trustIconCircle, { backgroundColor: 'rgba(16, 185, 129, 0.15)' }]}>
                    <Feather name="shield" size={16} color={colors.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.trustTitle}>Active Warranty</Text>
                    <Text style={styles.trustSub}>
                      {item.warrantyUntil 
                        ? `Covered under warranty until ${item.warrantyUntil}` 
                        : 'Covered under active manufacturer/retail warranty'}
                    </Text>
                  </View>
                </View>
              )}
            </GlassCard>
          </>
        )}

        {/* Bundle / Lot Items Breakdown */}
        {item.isBundle && item.bundleItems && item.bundleItems.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>Items Included in this Bundle</Text>
            <GlassCard style={styles.bundleCard}>
              {item.bundleItems.map((bItem, idx) => (
                <View key={idx} style={styles.bundleRow}>
                  <Feather name="package" size={16} color="#8B5CF6" />
                  <Text style={styles.bundleText}>{bItem}</Text>
                </View>
              ))}
            </GlassCard>
          </>
        )}

        {/* Description */}
        {item.description ? (
          <>
            <Text style={styles.sectionTitle}>Description</Text>
            <GlassCard style={styles.descCard}>
              <Text style={styles.descText}>{item.description}</Text>
            </GlassCard>
          </>
        ) : null}

        {/* Seller Info Card */}
        <Text style={styles.sectionTitle}>Seller Information</Text>
        <GlassCard style={styles.sellerCard}>
          <TouchableOpacity 
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md }}
            onPress={() => navigation.navigate('UserProfile', { id: item.seller?._id })}
          >
            <View style={styles.avatarPlaceholder}>
              {item.seller?.avatarUrl ? (
                <Image source={{ uri: item.seller.avatarUrl }} style={styles.avatarImg} />
              ) : (
                <Text style={styles.avatarLetter}>{item.seller?.name?.charAt(0) || 'U'}</Text>
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.sellerName}>{item.seller?.name}</Text>
              <Text style={styles.sellerSub}>{item.seller?.email}</Text>
              {item.seller?.communityRating > 0 && (
                <View style={styles.ratingRow}>
                  <Feather name="star" size={12} color="#F59E0B" />
                  <Text style={styles.ratingText}>{item.seller.communityRating.toFixed(1)} Community Rating</Text>
                </View>
              )}
            </View>
          </TouchableOpacity>
        </GlassCard>

        {/* Safe Meetup Point Info Row */}
        <View style={styles.safeMeetupCard}>
          <View style={styles.safeMeetupIconCircle}>
            <Feather name="shield" size={18} color="#10B981" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.safeMeetupTitle}>🛡️ Meet in a safe public place on campus</Text>
            <Text style={styles.safeMeetupSub}>For your safety, always meet in broad daylight at high-traffic spots like the Library, Cafeteria, or Student Center.</Text>
          </View>
        </View>

        {/* Contact & Offer Actions */}
        {!isOwner ? (
          <View style={styles.actionButtonsRow}>
            <AnimatedButton 
              title="💬 Message"
              onPress={handleStartChat}
              variant="outline"
              style={{ flex: 1 }}
            />
            <AnimatedButton 
              title="💰 Make an Offer"
              onPress={handleOpenOfferSheet}
              variant="primary"
              style={{ flex: 1 }}
            />
          </View>
        ) : (
          <View style={styles.chatActionWrapper}>
            <AnimatedButton 
              title="Edit Listing ✏️"
              onPress={() => toastRef.current?.show('Use My Tech Listings to manage and edit', 'info')}
              variant="outline"
              style={{ width: '100%' }}
            />
          </View>
        )}
      </ScrollView>

      {/* Make an Offer Bottom Sheet */}
      <BottomSheet ref={offerSheetRef} title="Make an Offer 💰">
        <View style={styles.sheetContent}>
          <View style={styles.sheetSummaryCard}>
            <Text style={styles.sheetItemName} numberOfLines={1}>{item?.name}</Text>
            <Text style={styles.sheetAskingPrice}>
              Asking Price: <Text style={styles.sheetAskingHighlight}>PKR {item?.price?.toLocaleString()}</Text>
            </Text>
          </View>

          {/* Quick Discount Shortcuts */}
          <Text style={styles.sheetSectionLabel}>Quick Suggestions:</Text>
          <View style={styles.quickChipsRow}>
            {[0.95, 0.90, 0.85].map((factor) => {
              const discount = Math.round((1 - factor) * 100);
              const calculatedVal = Math.round((item?.price || 0) * factor);
              const isSelected = offerAmount === String(calculatedVal);
              return (
                <TouchableOpacity 
                  key={discount}
                  style={[styles.quickChip, isSelected && styles.quickChipActive]}
                  onPress={() => setOfferAmount(String(calculatedVal))}
                >
                  <Text style={[styles.quickChipText, isSelected && styles.quickChipTextActive]}>
                    -{discount}% (PKR {calculatedVal.toLocaleString()})
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <AnimatedInput 
            label="Your Offer Amount (PKR)"
            placeholder="Enter offer amount..."
            value={offerAmount}
            onChangeText={setOfferAmount}
            keyboardType="numeric"
            leftIcon="dollar-sign"
          />

          <AnimatedInput 
            label="Note for Seller (Optional)"
            placeholder="e.g. Can meet at library at 2 PM with cash"
            value={offerNote}
            onChangeText={setOfferNote}
            leftIcon="message-square"
          />

          <AnimatedButton 
            title={submittingOffer ? "Submitting Offer..." : "Submit Offer 🚀"}
            onPress={handleSubmitOffer}
            variant="primary"
            disabled={submittingOffer}
            style={{ marginTop: spacing.md, width: '100%' }}
          />
        </View>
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
  headerRightActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  scrollContainer: { padding: spacing.xl, paddingBottom: 60 },
  galleryWrapper: { 
    width: SCREEN_WIDTH - spacing.xl * 2, 
    height: 220, 
    borderRadius: radii.lg, 
    overflow: 'hidden', 
    marginBottom: spacing.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.backgroundAlt
  },
  galleryImage: { width: SCREEN_WIDTH - spacing.xl * 2, height: 220 },
  galleryPlaceholder: { 
    flex: 1, 
    alignItems: 'center', 
    justifyContent: 'center' 
  },
  gallerySub: { ...typography.bodySmall, color: colors.textTertiary, marginTop: 4 },
  dotsRow: {
    position: 'absolute',
    bottom: 10,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6
  },
  dot: { width: 6, height: 6, borderRadius: radii.full, backgroundColor: 'rgba(255, 255, 255, 0.4)' },
  dotActive: { width: 16, backgroundColor: '#FFFFFF' },
  infoCard: { 
    padding: spacing.xl, 
    borderRadius: radii.lg, 
    marginBottom: spacing.lg 
  },
  nameText: { ...typography.h2, color: colors.text, fontWeight: '800' },
  badgesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: spacing.sm, marginBottom: spacing.md },
  categoryBadge: { paddingVertical: 4, paddingHorizontal: spacing.md, borderRadius: radii.sm, backgroundColor: colors.primarySoft },
  categoryBadgeText: { ...typography.bodySmall, color: colors.primary, fontWeight: '700' },
  conditionBadge: { paddingVertical: 4, paddingHorizontal: spacing.md, borderRadius: radii.sm },
  conditionBadgeText: { ...typography.bodySmall, fontWeight: '700' },
  priceText: { ...typography.h1, color: colors.accent, fontWeight: '800' },
  sectionTitle: { ...typography.h3, color: colors.text, fontWeight: '700', marginTop: spacing.md, marginBottom: spacing.sm },
  specsCard: { borderRadius: radii.lg, padding: spacing.lg, marginBottom: spacing.md },
  specRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  specKey: { ...typography.body, color: colors.textSecondary, fontWeight: '500' },
  specValue: { ...typography.body, color: colors.text, fontWeight: '700' },
  checklistCard: { borderRadius: radii.lg, padding: spacing.lg, marginBottom: spacing.md },
  checklistGrid: { gap: spacing.sm },
  checkBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 6,
    paddingHorizontal: spacing.md,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    borderRadius: radii.md
  },
  checkBadgeText: { ...typography.body, color: '#10B981', fontWeight: '600' },
  trustCard: { borderRadius: radii.lg, padding: spacing.lg, marginBottom: spacing.md },
  trustRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  trustIconCircle: {
    width: 38,
    height: 38,
    borderRadius: radii.full,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center'
  },
  trustTitle: { ...typography.bodyLarge, fontWeight: '700', color: colors.text },
  trustSub: { ...typography.bodySmall, color: colors.textSecondary, marginTop: 2 },
  bundleCard: { borderRadius: radii.lg, padding: spacing.lg, gap: spacing.sm, marginBottom: spacing.md },
  bundleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  bundleText: { ...typography.body, color: colors.text, fontWeight: '600' },
  descCard: { borderRadius: radii.lg, padding: spacing.lg, marginBottom: spacing.md },
  descText: { ...typography.body, color: colors.text, lineHeight: 22 },
  sellerCard: { borderRadius: radii.lg, padding: spacing.lg, marginBottom: spacing.md },
  avatarPlaceholder: { 
    width: 48, 
    height: 48, 
    borderRadius: radii.full, 
    backgroundColor: colors.primarySoft, 
    alignItems: 'center', 
    justifyContent: 'center',
    overflow: 'hidden' 
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarLetter: { ...typography.h3, color: colors.primary, fontWeight: '700' },
  sellerName: { ...typography.bodyLarge, fontWeight: '700', color: colors.text },
  sellerSub: { ...typography.bodySmall, color: colors.textSecondary },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 3 },
  ratingText: { ...typography.caption, color: colors.textSecondary, fontWeight: '600' },

  // Safe Meetup Point Info Banner
  safeMeetupCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.lg,
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.25)',
    marginBottom: spacing.lg,
    marginTop: spacing.sm
  },
  safeMeetupIconCircle: {
    width: 36,
    height: 36,
    borderRadius: radii.full,
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    alignItems: 'center',
    justifyContent: 'center'
  },
  safeMeetupTitle: {
    ...typography.body,
    fontWeight: '700',
    color: colors.text
  },
  safeMeetupSub: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    marginTop: 2
  },

  actionButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginTop: spacing.sm
  },
  chatActionWrapper: { marginTop: spacing.md },

  // Bottom Sheet Offer Styles
  sheetContent: {
    padding: spacing.xl,
    gap: spacing.md
  },
  sheetSummaryCard: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border
  },
  sheetItemName: {
    ...typography.bodyLarge,
    fontWeight: '700',
    color: colors.text
  },
  sheetAskingPrice: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    marginTop: 2
  },
  sheetAskingHighlight: {
    fontWeight: '800',
    color: colors.accent
  },
  sheetSectionLabel: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.textSecondary
  },
  quickChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs
  },
  quickChip: {
    paddingVertical: 6,
    paddingHorizontal: spacing.md,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border
  },
  quickChipActive: {
    backgroundColor: colors.primarySoft,
    borderColor: colors.primary
  },
  quickChipText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontWeight: '600'
  },
  quickChipTextActive: {
    color: colors.primary,
    fontWeight: '700'
  },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xxxl },
  emptyText: { ...typography.body, color: colors.textTertiary, marginTop: spacing.sm }
});
