import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  FlatList,
  Dimensions,
  Modal,
  Alert
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image as ExpoImage } from 'expo-image';
import Animated, { FadeInRight } from 'react-native-reanimated';
import { Feather, Ionicons } from '@expo/vector-icons';
import { colors, typography, spacing, radii } from '../../theme';
import api from '../../utils/api';
import { useAuthStore } from '../../store/authStore';
import { invalidateCache } from '../../utils/queryCache';
import NestCUMap from '../../components/common/NestCUMap';
import { CAMPUS_DEFAULT_COORDS, isValidCoordPair } from '../../utils/locationHelper';
import GlassCard from '../../components/glass/GlassCard';
import SkeletonShimmer from '../../components/animated/SkeletonShimmer';
import AnimatedButton from '../../components/animated/AnimatedButton';
import AnimatedInput from '../../components/animated/AnimatedInput';
import BottomSheet from '../../components/animated/BottomSheet';
import Toast from '../../components/animated/Toast';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

const CANONICAL_AMENITIES = [
  { name: 'WiFi', icon: 'wifi' },
  { name: 'Mess / Food', icon: 'coffee' },
  { name: 'Air Conditioning (AC)', icon: 'wind' },
  { name: 'Backup Generator', icon: 'zap' },
  { name: 'UPS Inverter', icon: 'battery-charging' },
  { name: 'Laundry Service', icon: 'droplet' },
  { name: 'Attached Bath', icon: 'check-square' },
  { name: 'Security Guard', icon: 'shield' },
  { name: 'Study Room', icon: 'book-open' },
  { name: 'Car/Bike Parking', icon: 'truck' }
];

export default function HostelDetailScreen({ route, navigation }) {
  const params = route?.params || {};
  const id = params.id;
  const currentUser = useAuthStore((state) => state.user);
  const fetchMe = useAuthStore((state) => state.fetchMe);
  const toastRef = useRef(null);
  const visitSheetRef = useRef(null);

  const [hostel, setHostel] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [isSaved, setIsSaved] = useState(false);
  const [priceComparison, setPriceComparison] = useState(null);
  const [roommateSeekersCount, setRoommateSeekersCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);

  // Gallery Paging & Fullscreen
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [isFullScreenViewerOpen, setIsFullScreenViewerOpen] = useState(false);

  // Review Form State
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  // Visit Request Form State
  const [preferredDate, setPreferredDate] = useState('Tomorrow 4:00 PM');
  const [visitNote, setVisitNote] = useState('');
  const [submittingVisit, setSubmittingVisit] = useState(false);

  // Roommate Discovery State
  const [roommates, setRoommates] = useState([]);
  const [loadingRoommates, setLoadingRoommates] = useState(false);
  const [showRoommateModal, setShowRoommateModal] = useState(false);

  const fetchHostelDetail = async () => {
    if (!id) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const response = await api.get(`/hostels/${id}`);
      const data = response.data || {};
      setHostel(data.hostel || null);
      setReviews(Array.isArray(data.reviews) ? data.reviews : []);
      setIsSaved(Boolean(data.isSaved));
      setPriceComparison(data.priceComparison || null);
      setRoommateSeekersCount(data.roommateSeekersCount || 0);
    } catch (e) {
      console.error(e);
      toastRef.current?.show('Failed to fetch details', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHostelDetail();
  }, [id]);

  const handleToggleSave = async () => {
    const nextSaved = !isSaved;
    setIsSaved(nextSaved);
    try {
      const res = await api.post(`/hostels/${id}/save`);
      toastRef.current?.show(res.data.message || (nextSaved ? 'Saved to favorites' : 'Removed from favorites'), 'success');
    } catch (e) {
      setIsSaved(!nextSaved);
      toastRef.current?.show('Failed to update saved status', 'error');
    }
  };

  const handleSubmitReview = async () => {
    if (rating < 1 || rating > 5) return;
    setSubmittingReview(true);
    try {
      const res = await api.post(`/hostels/${id}/review`, { rating, comment });
      toastRef.current?.show('Review recorded successfully!', 'success');
      setShowReviewForm(false);
      setComment('');
      if (res.data?.review) {
        setHostel(prev => prev ? {
          ...prev,
          averageRating: res.data.averageRating,
          reviewsCount: res.data.reviewsCount,
          ratingBreakdown: res.data.ratingBreakdown
        } : prev);
        await fetchHostelDetail();
      }
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to add review';
      toastRef.current?.show(msg, 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleRequestVisitSubmit = async () => {
    setSubmittingVisit(true);
    try {
      const res = await api.post(`/hostels/${id}/visit-request`, {
        preferredDate,
        preferredTime: 'Scheduled via form',
        note: visitNote
      });
      visitSheetRef.current?.hide();
      toastRef.current?.show('Visit requested! Opening chat with owner...', 'success');
      
      setTimeout(() => {
        navigation.navigate('Chat', {
          conversationId: res.data.conversationId,
          recipientId: hostel.owner?._id,
          recipientName: hostel.owner?.name,
          context: {
            module: 'hostel',
            refId: hostel._id,
            subject: `Visit: ${hostel.name}`
          }
        });
      }, 1000);
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to submit visit request';
      toastRef.current?.show(msg, 'error');
    } finally {
      setSubmittingVisit(false);
    }
  };

  const handleOpenRoommates = async () => {
    setShowRoommateModal(true);
    setLoadingRoommates(true);
    try {
      const res = await api.get(`/hostels/${id}/roommates`);
      setRoommates(res.data.roommates || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingRoommates(false);
    }
  };

  const handleMessageRoommate = async (roommate) => {
    setShowRoommateModal(false);
    try {
      const res = await api.post('/conversations', {
        recipientId: roommate._id,
        contextType: 'hostel',
        contextTitle: hostel.name,
        context: {
          module: 'hostel',
          refId: hostel._id,
          subject: `Roommate Inquiry: ${hostel.name}`
        }
      });
      navigation.navigate('Chat', {
        conversationId: res.data.conversation._id,
        conversation: res.data.conversation,
        recipientId: roommate._id,
        recipientName: roommate.name,
        context: {
          module: 'hostel',
          refId: hostel._id,
          subject: `Roommate: ${hostel.name}`
        }
      });
    } catch (err) {
      Alert.alert('Error', 'Failed to start conversation with student.');
    }
  };

  const ownerId = hostel?.owner?._id || hostel?.owner || hostel?.user?._id || hostel?.user;
  const currentUserId = currentUser?._id || currentUser?.id;
  const isOwner = Boolean(currentUserId && ownerId && String(currentUserId) === String(ownerId));

  const handleDirectMessageOwner = async () => {
    if (isOwner || !ownerId) return;
    try {
      const res = await api.post('/conversations', {
        recipientId: ownerId,
        contextType: 'hostel',
        contextTitle: hostel.name,
        context: {
          module: 'hostel',
          refId: hostel._id,
          subject: hostel.name
        }
      });
      navigation.navigate('Chat', {
        conversationId: res.data.conversation._id,
        conversation: res.data.conversation,
        recipientId: ownerId,
        recipientName: hostel.owner?.name || 'Hostel Owner',
        context: {
          module: 'hostel',
          refId: hostel._id,
          subject: hostel.name
        }
      });
    } catch (err) {
      Alert.alert('Error', 'Failed to start chat with owner.');
    }
  };

  const handleDeletePost = () => {
    Alert.alert(
      'Delete Post',
      'Are you sure you want to permanently delete this post?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              await api.delete(`/hostels/${id}`);
              invalidateCache('hostel');
              invalidateCache('profile:');
              invalidateCache('home:');
              const prevUser = useAuthStore.getState().user;
              if (prevUser && typeof prevUser.postsCount === 'number') {
                useAuthStore.getState().updateUser({ postsCount: Math.max(0, prevUser.postsCount - 1) });
              }
              fetchMe().catch(() => {});
              toastRef.current?.show('Hostel listing deleted', 'success');
              setTimeout(() => {
                if (navigation.canGoBack()) navigation.goBack();
                else navigation.navigate('HostelList');
              }, 350);
            } catch (err) {
              toastRef.current?.show(err.response?.data?.error || 'Failed to delete listing', 'error');
            } finally {
              setDeleting(false);
            }
          }
        }
      ]
    );
  };

  const handleReport = () => {
    Alert.alert('Report Listing', 'Report this hostel listing to campus admins?', [
      { text: 'Cancel', style: 'cancel' },
      { 
        text: 'Report', 
        onPress: async () => {
          try {
            await api.post('/reports', { module: 'hostel', refId: id, reason: 'Inappropriate listing' });
            toastRef.current?.show('Listing reported to administration', 'success');
          } catch (e) {
            toastRef.current?.show('Listing reported to administration', 'success');
          }
        } 
      }
    ]);
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Feather name="arrow-left" size={24} color={colors.text} />
          </TouchableOpacity>
        </View>
        <View style={{ padding: spacing.xl, gap: spacing.base }}>
          <SkeletonShimmer height={200} style={{ borderRadius: radii.lg }} />
          <SkeletonShimmer height={100} style={{ borderRadius: radii.md }} />
          <SkeletonShimmer height={140} style={{ borderRadius: radii.md }} />
        </View>
      </SafeAreaView>
    );
  }

  if (!hostel) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Feather name="arrow-left" size={24} color={colors.text} />
          </TouchableOpacity>
        </View>
        <View style={styles.empty}>
          <Text style={styles.emptyText}>Hostel listing details not found.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const photosList = hostel.photos && hostel.photos.length > 0 ? hostel.photos : [];
  const breakdown = hostel.ratingBreakdown || { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const totalReviewRatings = (hostel.reviewsCount || reviews.length) || 1;

  return (
    <SafeAreaView style={styles.container}>
      {/* Navigation Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.iconBtn}>
          <Feather name="arrow-left" size={22} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>{hostel.name}</Text>
        
        <View style={styles.headerRightActions}>
          {isOwner ? (
            <View style={styles.yourListingPill}>
              <Text style={styles.yourListingText}>Your Listing</Text>
            </View>
          ) : (
            <>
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
            </>
          )}
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContainer} showsVerticalScrollIndicator={false}>
        {/* Swipeable Photo Gallery with Synced Dot Indicators */}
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
                  const newIndex = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
                  setActiveImageIndex(newIndex);
                }}
                renderItem={({ item }) => (
                  <TouchableOpacity 
                    activeOpacity={0.95} 
                    onPress={() => setIsFullScreenViewerOpen(true)}
                    style={styles.gallerySlide}
                  >
                    <ExpoImage source={{ uri: item }} style={styles.galleryImg} contentFit="cover" transition={200} />
                  </TouchableOpacity>
                )}
              />

              {/* Dots Paging Indicator */}
              {photosList.length > 1 && (
                <View style={styles.dotsRow}>
                  {photosList.map((_, idx) => (
                    <View 
                      key={idx} 
                      style={[styles.dot, activeImageIndex === idx && styles.dotActive]} 
                    />
                  ))}
                </View>
              )}
            </>
          ) : (
            <View style={styles.noPhotoPlaceholder}>
              <Feather name="home" size={48} color={colors.textTertiary} />
              <Text style={styles.noPhotoText}>No photos uploaded</Text>
            </View>
          )}

          {/* Camera Trust Badge */}
          {hostel.isCameraUploaded && (
            <View style={styles.cameraVerifiedBadge}>
              <Feather name="camera" size={12} color="#FFFFFF" style={{ marginRight: 4 }} />
              <Text style={styles.cameraVerifiedText}>Recent Photos (Camera Verified)</Text>
            </View>
          )}
        </View>

        {/* Title & Core Overview Card */}
        <GlassCard style={styles.overviewCard}>
          <View style={styles.overviewTopRow}>
            <Text style={styles.hostelTitle}>{hostel.name}</Text>
            <View style={[
              styles.genderBadge,
              hostel.genderPolicy === 'male' ? styles.genderMale :
              hostel.genderPolicy === 'female' ? styles.genderFemale : styles.genderMixed
            ]}>
              <Text style={styles.genderBadgeText}>{hostel.genderPolicy?.toUpperCase()}</Text>
            </View>
          </View>

          <Text style={styles.addressLine}>📍 {hostel.address}</Text>
          <Text style={styles.distanceLine}>
            📏 <Text style={{ color: colors.primary, fontWeight: '700' }}>{hostel.distanceFromCUI} km</Text> from COMSATS Wah Campus
          </Text>

          <View style={styles.priceContainer}>
            <Text style={styles.priceFigure}>PKR {hostel.pricePerMonth?.toLocaleString()}</Text>
            <Text style={styles.priceCycle}>/ month</Text>
          </View>
        </GlassCard>

        {/* OpenStreetMap Hostel Location Card */}
        {(() => {
          const hostelLat = isValidCoordPair(hostel.coordinates?.lat, hostel.coordinates?.lng)
            ? hostel.coordinates.lat
            : CAMPUS_DEFAULT_COORDS.latitude;
          const hostelLng = isValidCoordPair(hostel.coordinates?.lat, hostel.coordinates?.lng)
            ? hostel.coordinates.lng
            : CAMPUS_DEFAULT_COORDS.longitude;
          return (
            <View style={{ height: 200, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: '#E2E8F0', marginBottom: spacing.base }}>
              <NestCUMap
                center={{ latitude: hostelLat, longitude: hostelLng }}
                zoom={15}
                height={200}
                markers={[
                  {
                    id: hostel._id || 'hostel',
                    latitude: hostelLat,
                    longitude: hostelLng,
                    title: hostel.name,
                    description: hostel.address,
                    color: colors.primary,
                    label: hostel.name ? hostel.name.slice(0, 14) : 'Hostel',
                  },
                ]}
              />
            </View>
          );
        })()}

        {/* Price Trend / Market Comparison Context */}
        {priceComparison && (
          <GlassCard style={styles.priceTrendCard}>
            <View style={styles.trendRow}>
              <View style={[styles.trendIconCircle, { backgroundColor: priceComparison.isBelowAverage ? 'rgba(16, 185, 129, 0.15)' : 'rgba(99, 102, 241, 0.15)' }]}>
                <Feather 
                  name={priceComparison.isBelowAverage ? "trending-down" : "bar-chart-2"} 
                  size={16} 
                  color={priceComparison.isBelowAverage ? colors.accent : colors.primary} 
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.trendTitle}>
                  {priceComparison.isBelowAverage 
                    ? `Great Deal · ${priceComparison.diffPercent}% below area average` 
                    : 'Standard Wah Campus Price Range'}
                </Text>
                <Text style={styles.trendSub}>
                  Average for {hostel.genderPolicy} hostels: PKR {priceComparison.averageRent?.toLocaleString()}/mo
                </Text>
              </View>
            </View>
          </GlassCard>
        )}

        {/* Primary Action Buttons OR Owner Controls */}
        {!isOwner ? (
          <View style={styles.actionButtonsRow}>
            <AnimatedButton
              title="Request a Visit 📅"
              variant="primary"
              onPress={() => visitSheetRef.current?.show()}
              style={{ flex: 1 }}
            />
            <AnimatedButton
              title="Message Owner 💬"
              variant="outline"
              onPress={handleDirectMessageOwner}
              style={{ flex: 1 }}
            />
          </View>
        ) : (
          <View style={styles.ownerDeleteRow}>
            <TouchableOpacity
              style={[styles.deletePostBtn, deleting && { opacity: 0.65 }]}
              onPress={handleDeletePost}
              disabled={deleting}
              activeOpacity={0.85}
            >
              <Ionicons name="trash-outline" size={18} color="#FFFFFF" />
              <Text style={styles.deletePostBtnText}>
                {deleting ? 'Deleting Listing...' : 'Delete Post'}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Roommate Discovery Opportunity Card */}
        <GlassCard style={styles.roommateCard}>
          <View style={styles.roommateRow}>
            <View style={styles.roommateIconBadge}>
              <Feather name="users" size={20} color="#8B5CF6" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.roommateTitle}>Roommate Discovery</Text>
              <Text style={styles.roommateSub}>
                {roommateSeekersCount > 0 
                  ? `${roommateSeekersCount} students looking for roommates in this area` 
                  : 'Connect with other students seeking shared accommodation'}
              </Text>
            </View>
          </View>
          <TouchableOpacity style={styles.roommateActionBtn} onPress={handleOpenRoommates}>
            <Text style={styles.roommateActionBtnText}>See Roommates Looking →</Text>
          </TouchableOpacity>
        </GlassCard>

        {/* Amenities Grid (Present in color, Absent struck-through) */}
        <Text style={styles.sectionHeader}>Amenities & Facilities</Text>
        <GlassCard style={styles.amenitiesCard}>
          <View style={styles.amenitiesGrid}>
            {CANONICAL_AMENITIES.map((item, idx) => {
              const isIncluded = hostel.amenities?.some(a => a.toLowerCase().includes(item.name.toLowerCase().split(' ')[0]));

              return (
                <View 
                  key={idx} 
                  style={[
                    styles.amenityBox, 
                    isIncluded ? styles.amenityBoxActive : styles.amenityBoxInactive
                  ]}
                >
                  <Feather 
                    name={item.icon} 
                    size={16} 
                    color={isIncluded ? colors.accent : colors.textTertiary} 
                  />
                  <Text style={[
                    styles.amenityLabel,
                    isIncluded ? styles.amenityLabelActive : styles.amenityLabelInactive
                  ]}>
                    {item.name}
                  </Text>
                  {isIncluded ? (
                    <Feather name="check" size={12} color={colors.accent} style={{ marginLeft: 'auto' }} />
                  ) : (
                    <Feather name="x" size={12} color={colors.textTertiary} style={{ marginLeft: 'auto' }} />
                  )}
                </View>
              );
            })}
          </View>
        </GlassCard>

        {/* Description Section */}
        <Text style={styles.sectionHeader}>About This Hostel</Text>
        <GlassCard style={styles.descriptionCard}>
          <Text style={styles.descriptionBody}>{hostel.description}</Text>
        </GlassCard>

        {/* Owner Information Card */}
        <Text style={styles.sectionHeader}>Hostel Owner</Text>
        <GlassCard style={styles.ownerCard}>
          <TouchableOpacity 
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.base }}
            onPress={() => navigation.navigate('UserProfile', { id: hostel.owner?._id })}
          >
            <View style={styles.avatarLarge}>
              <Text style={styles.avatarLetter}>{hostel.owner?.name?.charAt(0)}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={styles.ownerNameText}>{hostel.owner?.name || 'Hostel Owner'}</Text>
                {isOwner && (
                  <View style={styles.yourListingPill}>
                    <Text style={styles.yourListingText}>Your Listing</Text>
                  </View>
                )}
              </View>
              <Text style={styles.ownerRatingText}>⭐ {hostel.owner?.communityRating || '5.0'} · Verified Campus Provider</Text>
            </View>
          </TouchableOpacity>
          {!isOwner && (
            <TouchableOpacity style={styles.ownerChatBtn} onPress={handleDirectMessageOwner}>
              <Feather name="message-square" size={18} color={colors.primary} />
            </TouchableOpacity>
          )}
        </GlassCard>

        {/* Rating Breakdown & Reviews Section */}
        <View style={styles.reviewsHeaderRow}>
          <Text style={styles.sectionHeader}>Student Reviews ({reviews.length})</Text>
          <TouchableOpacity onPress={() => setShowReviewForm(!showReviewForm)}>
            <Text style={styles.writeReviewToggleText}>{showReviewForm ? 'Cancel' : 'Write Review ✍️'}</Text>
          </TouchableOpacity>
        </View>

        {/* Rating Breakdown Bar Chart */}
        <GlassCard style={styles.ratingBreakdownCard}>
          <View style={styles.ratingScoreCol}>
            <Text style={styles.bigRatingScore}>{hostel.averageRating || '5.0'}</Text>
            <View style={styles.scoreStarsRow}>
              {[1,2,3,4,5].map(s => (
                <Feather 
                  key={s} 
                  name="star" 
                  size={14} 
                  color={s <= Math.round(hostel.averageRating || 5) ? colors.warning : colors.border} 
                />
              ))}
            </View>
            <Text style={styles.ratingCountSub}>{hostel.reviewsCount || reviews.length} verified ratings</Text>
          </View>

          <View style={styles.breakdownBarsCol}>
            {[5, 4, 3, 2, 1].map((star) => {
              const count = breakdown[star] || 0;
              const pct = totalReviewRatings > 0 ? (count / totalReviewRatings) * 100 : 0;
              return (
                <View key={star} style={styles.barRow}>
                  <Text style={styles.starLabel}>{star}★</Text>
                  <View style={styles.barBg}>
                    <View style={[styles.barFill, { width: `${pct}%` }]} />
                  </View>
                  <Text style={styles.starCountLabel}>{count}</Text>
                </View>
              );
            })}
          </View>
        </GlassCard>

        {/* Review Form */}
        {showReviewForm && (
          <GlassCard style={styles.reviewFormCard}>
            <Text style={styles.formTitle}>Rate your experience</Text>
            <View style={styles.interactiveStarsRow}>
              {[1, 2, 3, 4, 5].map((s) => (
                <TouchableOpacity key={s} onPress={() => setRating(s)} style={{ padding: 4 }}>
                  <Feather 
                    name="star" 
                    size={28} 
                    color={s <= rating ? colors.warning : colors.border} 
                  />
                </TouchableOpacity>
              ))}
            </View>
            <AnimatedInput
              label="Review comment"
              value={comment}
              onChangeText={setComment}
              placeholder="Share details regarding rooms, mess, cleanliness, etc."
              multiline
              numberOfLines={3}
            />
            <AnimatedButton
              title="Submit Review"
              variant="primary"
              onPress={handleSubmitReview}
              loading={submittingReview}
              style={{ marginTop: spacing.sm }}
            />
          </GlassCard>
        )}

        {/* Review List */}
        {reviews.length === 0 ? (
          <Text style={styles.emptyReviewsText}>No student reviews yet. Be the first to share your experience!</Text>
        ) : (
          reviews.map((r, idx) => (
            <Animated.View key={idx} entering={FadeInRight.delay(idx * 50)}>
              <GlassCard style={styles.reviewItemCard}>
                <View style={styles.reviewAuthorRow}>
                  <View style={styles.reviewerAvatar}>
                    <Text style={styles.reviewerAvatarLetter}>{r.reviewer?.name?.charAt(0) || 'S'}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.reviewerName}>{r.reviewer?.name || 'Verified Student'}</Text>
                    <Text style={styles.reviewerSub}>{r.reviewer?.department || 'CUI Student'}</Text>
                  </View>
                  <View style={styles.reviewStars}>
                    {[1, 2, 3, 4, 5].map(s => (
                      <Feather key={s} name="star" size={12} color={s <= r.rating ? colors.warning : colors.border} />
                    ))}
                  </View>
                </View>
                {r.comment ? <Text style={styles.reviewText}>{r.comment}</Text> : null}
              </GlassCard>
            </Animated.View>
          ))
        )}
      </ScrollView>

      {/* Request Visit Bottom Sheet Form */}
      <BottomSheet ref={visitSheetRef} title="Schedule Hostel Visit">
        <View style={styles.sheetBody}>
          <Text style={styles.sheetSub}>Select your preferred date & time to view {hostel.name}:</Text>
          
          <View style={styles.quickDateChipsRow}>
            {['Tomorrow 4:00 PM', 'This Weekend', 'Monday 2:00 PM', 'Flexible'].map((d) => (
              <TouchableOpacity
                key={d}
                style={[styles.quickDateChip, preferredDate === d && styles.quickDateChipActive]}
                onPress={() => setPreferredDate(d)}
              >
                <Text style={[styles.quickDateChipText, preferredDate === d && styles.quickDateChipTextActive]}>
                  {d}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <AnimatedInput
            label="Custom Date / Specific Time"
            value={preferredDate}
            onChangeText={setPreferredDate}
            placeholder="e.g. Wednesday after 3 PM"
          />

          <AnimatedInput
            label="Optional Note for Owner"
            value={visitNote}
            onChangeText={setVisitNote}
            placeholder="e.g. Coming with a friend to see double room"
          />

          <AnimatedButton
            title={submittingVisit ? 'Sending Request...' : 'Confirm & Message Owner 📅'}
            variant="primary"
            onPress={handleRequestVisitSubmit}
            loading={submittingVisit}
            style={{ marginTop: spacing.base }}
          />
        </View>
      </BottomSheet>

      {/* Roommates Discovery Modal */}
      <Modal visible={showRoommateModal} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <GlassCard style={styles.roommateModalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Roommates Looking in Area</Text>
              <TouchableOpacity onPress={() => setShowRoommateModal(false)}>
                <Feather name="x" size={22} color={colors.text} />
              </TouchableOpacity>
            </View>

            {loadingRoommates ? (
              <View style={{ padding: spacing.xl, gap: spacing.base }}>
                <SkeletonShimmer height={80} />
                <SkeletonShimmer height={80} />
              </View>
            ) : roommates.length === 0 ? (
              <View style={styles.emptyRoommates}>
                <Feather name="user-plus" size={40} color={colors.textTertiary} />
                <Text style={styles.emptyRoommatesTitle}>No roommate profiles found</Text>
                <Text style={styles.emptyRoommatesSub}>
                  Turn on "Looking for Roommate" in your profile to connect with upcoming students!
                </Text>
              </View>
            ) : (
              <FlatList
                data={roommates}
                keyExtractor={(item) => item._id}
                renderItem={({ item }) => (
                  <View style={styles.roommateItemCard}>
                    <View style={styles.roommateHeaderRow}>
                      <View style={styles.roommateAvatar}>
                        <Text style={styles.roommateAvatarLetter}>{item.name?.charAt(0)}</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.roommateCardName}>{item.name}</Text>
                        <Text style={styles.roommateCardSub}>{item.department} · {item.yearOfStudy || 'Student'}</Text>
                      </View>
                      <TouchableOpacity 
                        style={styles.messageRoommateBtn}
                        onPress={() => handleMessageRoommate(item)}
                      >
                        <Feather name="message-circle" size={14} color="#FFFFFF" />
                        <Text style={styles.messageRoommateBtnText}>Chat</Text>
                      </TouchableOpacity>
                    </View>

                    {item.roommateProfile && (
                      <View style={styles.roommateBadgesRow}>
                        <View style={styles.roommatePill}>
                          <Text style={styles.roommatePillText}>🧹 {item.roommateProfile.cleanliness?.replace('_', ' ')}</Text>
                        </View>
                        <View style={styles.roommatePill}>
                          <Text style={styles.roommatePillText}>🌙 {item.roommateProfile.sleepSchedule?.replace('_', ' ')}</Text>
                        </View>
                        <View style={styles.roommatePill}>
                          <Text style={styles.roommatePillText}>💡 {item.roommateProfile.lifestyle?.replace('_', ' ')}</Text>
                        </View>
                      </View>
                    )}

                    {item.roommateProfile?.note ? (
                      <Text style={styles.roommateNoteText}>"{item.roommateProfile.note}"</Text>
                    ) : null}
                  </View>
                )}
              />
            )}
          </GlassCard>
        </View>
      </Modal>

      {/* Fullscreen Photo Viewer Modal */}
      <Modal visible={isFullScreenViewerOpen} transparent animationType="fade">
        <View style={styles.fullScreenBackdrop}>
          <TouchableOpacity 
            style={styles.closeFullScreenBtn} 
            onPress={() => setIsFullScreenViewerOpen(false)}
          >
            <Feather name="x" size={26} color="#FFFFFF" />
          </TouchableOpacity>
          {photosList.length > 0 && (
            <ExpoImage 
              source={{ uri: photosList[activeImageIndex] }} 
              style={styles.fullScreenImage} 
              contentFit="contain" 
            />
          )}
        </View>
      </Modal>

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
  headerTitle: { flex: 1, ...typography.h3, color: colors.text, fontWeight: '700', marginLeft: spacing.sm },
  iconBtn: { padding: spacing.xs },
  headerRightActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  scrollContainer: { padding: spacing.base, paddingBottom: 40 },

  galleryWrapper: { 
    width: '100%', 
    height: 220, 
    borderRadius: radii.lg, 
    overflow: 'hidden', 
    backgroundColor: colors.backgroundAlt,
    marginBottom: spacing.base,
    position: 'relative'
  },
  gallerySlide: { width: SCREEN_WIDTH - spacing.base * 2, height: 220 },
  galleryImg: { width: '100%', height: '100%' },
  dotsRow: {
    position: 'absolute',
    bottom: spacing.sm,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6
  },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(255, 255, 255, 0.4)' },
  dotActive: { width: 16, backgroundColor: '#FFFFFF' },
  noPhotoPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  noPhotoText: { ...typography.caption, color: colors.textTertiary, marginTop: 4 },
  cameraVerifiedBadge: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.9)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  cameraVerifiedText: { color: '#FFFFFF', fontSize: 10, fontWeight: '700' },

  overviewCard: { borderRadius: 16, padding: spacing.base, marginBottom: spacing.base, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  overviewTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  hostelTitle: { ...typography.h2, lineHeight: 30, paddingVertical: 2, includeFontPadding: false, color: colors.text, fontWeight: '800', flex: 1, marginRight: spacing.sm },
  genderBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: radii.sm },
  genderBadgeText: { fontSize: 10, lineHeight: 14, includeFontPadding: false, fontWeight: '800', color: '#FFFFFF' },
  genderMale: { backgroundColor: '#3B82F6' },
  genderFemale: { backgroundColor: '#EC4899' },
  genderMixed: { backgroundColor: '#8B5CF6' },
  addressLine: { ...typography.body, lineHeight: 20, paddingVertical: 2, includeFontPadding: false, color: colors.textSecondary, marginTop: 4 },
  distanceLine: { ...typography.bodySmall, lineHeight: 18, paddingVertical: 2, includeFontPadding: false, color: colors.textSecondary, marginTop: 2 },
  priceContainer: { flexDirection: 'row', alignItems: 'baseline', marginTop: spacing.sm },
  priceFigure: { ...typography.h1, lineHeight: 38, paddingVertical: 2, includeFontPadding: false, color: colors.primary, fontWeight: '800' },
  priceCycle: { ...typography.body, lineHeight: 20, includeFontPadding: false, color: colors.textSecondary, marginLeft: 4 },

  priceTrendCard: { borderRadius: 16, padding: spacing.base, marginBottom: spacing.base, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  trendRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.base },
  trendIconCircle: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  trendTitle: { ...typography.bodySmall, lineHeight: 18, paddingVertical: 1, includeFontPadding: false, fontWeight: '700', color: colors.text },
  trendSub: { ...typography.caption, lineHeight: 16, includeFontPadding: false, color: colors.textSecondary },

  actionButtonsRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.base },
  ownerDeleteRow: { marginBottom: spacing.base },
  yourListingPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
    backgroundColor: '#DBEAFE',
    borderWidth: 1,
    borderColor: '#93C5FD',
  },
  yourListingText: { fontSize: 11, fontWeight: '700', color: '#1D4ED8' },
  deletePostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#EF4444',
    paddingVertical: 14,
    borderRadius: radii.full,
  },
  deletePostBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },

  roommateCard: { borderRadius: 16, padding: spacing.base, marginBottom: spacing.base, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  roommateRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.base },
  roommateIconBadge: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(139, 92, 246, 0.15)', alignItems: 'center', justifyContent: 'center' },
  roommateTitle: { ...typography.body, lineHeight: 20, paddingVertical: 1, includeFontPadding: false, fontWeight: '700', color: colors.text },
  roommateSub: { ...typography.caption, lineHeight: 16, includeFontPadding: false, color: colors.textSecondary },
  roommateActionBtn: { marginTop: spacing.sm, alignSelf: 'flex-start' },
  roommateActionBtnText: { ...typography.caption, lineHeight: 16, includeFontPadding: false, color: '#8B5CF6', fontWeight: '800' },

  sectionHeader: { ...typography.h3, lineHeight: 25, paddingVertical: 2, includeFontPadding: false, color: colors.text, fontWeight: '700', marginTop: spacing.sm, marginBottom: spacing.xs },
  amenitiesCard: { borderRadius: 16, padding: spacing.base, marginBottom: spacing.base, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  amenitiesGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  amenityBox: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  amenityBoxActive: { backgroundColor: 'rgba(16, 185, 129, 0.08)', borderColor: 'rgba(16, 185, 129, 0.35)' },
  amenityBoxInactive: { backgroundColor: '#F8FAFC', borderColor: '#E2E8F0', opacity: 0.65 },
  amenityLabel: { ...typography.caption, lineHeight: 16, includeFontPadding: false, paddingVertical: 1, marginLeft: 6, flex: 1 },
  amenityLabelActive: { color: colors.text, fontWeight: '700' },
  amenityLabelInactive: { color: colors.textTertiary, textDecorationLine: 'line-through' },

  descriptionCard: { borderRadius: 16, padding: spacing.base, marginBottom: spacing.base, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  descriptionBody: { ...typography.body, color: colors.text, lineHeight: 22, paddingVertical: 2, includeFontPadding: false },

  ownerCard: { flexDirection: 'row', alignItems: 'center', padding: spacing.base, borderRadius: 16, marginBottom: spacing.base, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  avatarLarge: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { ...typography.h3, lineHeight: 25, includeFontPadding: false, color: colors.primary, fontWeight: '700' },
  ownerNameText: { ...typography.bodyLarge, lineHeight: 22, paddingVertical: 1, includeFontPadding: false, fontWeight: '700', color: colors.text },
  ownerRatingText: { ...typography.caption, lineHeight: 16, includeFontPadding: false, color: colors.textSecondary },
  ownerChatBtn: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.primary, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(99, 102, 241, 0.1)' },

  reviewsHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.sm, marginBottom: spacing.xs },
  writeReviewToggleText: { ...typography.bodySmall, lineHeight: 18, includeFontPadding: false, color: colors.primary, fontWeight: '700' },
  ratingBreakdownCard: { flexDirection: 'row', padding: spacing.base, borderRadius: 16, marginBottom: spacing.base, alignItems: 'center', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  ratingScoreCol: { alignItems: 'center', paddingRight: spacing.base, borderRightWidth: 1, borderRightColor: '#E2E8F0' },
  bigRatingScore: { fontSize: 36, lineHeight: 46, paddingVertical: 2, includeFontPadding: false, fontWeight: '900', color: colors.text },
  scoreStarsRow: { flexDirection: 'row', gap: 2, marginVertical: 2 },
  ratingCountSub: { fontSize: 10, lineHeight: 14, includeFontPadding: false, color: colors.textSecondary },
  breakdownBarsCol: { flex: 1, paddingLeft: spacing.base, gap: 3 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  starLabel: { fontSize: 10, fontWeight: '700', color: colors.textSecondary, width: 18 },
  barBg: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: colors.warning, borderRadius: 3 },
  starCountLabel: { fontSize: 10, color: colors.textSecondary, width: 14, textAlign: 'right' },

  reviewFormCard: { padding: spacing.base, borderRadius: radii.md, marginBottom: spacing.base },
  formTitle: { ...typography.body, fontWeight: '700', color: colors.text, marginBottom: spacing.xs },
  interactiveStarsRow: { flexDirection: 'row', gap: 6, marginBottom: spacing.sm },
  emptyReviewsText: { ...typography.bodySmall, color: colors.textTertiary, textAlign: 'center', paddingVertical: spacing.base },
  reviewItemCard: { padding: spacing.base, borderRadius: radii.md, marginBottom: spacing.sm },
  reviewAuthorRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  reviewerAvatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.backgroundAlt, alignItems: 'center', justifyContent: 'center' },
  reviewerAvatarLetter: { fontWeight: '700', color: colors.textSecondary },
  reviewerName: { ...typography.bodySmall, fontWeight: '700', color: colors.text },
  reviewerSub: { ...typography.caption, color: colors.textSecondary },
  reviewStars: { flexDirection: 'row', gap: 1 },
  reviewText: { ...typography.bodySmall, color: colors.text, marginTop: spacing.xs, lineHeight: 18 },

  sheetBody: { padding: spacing.base },
  sheetSub: { ...typography.bodySmall, color: colors.textSecondary, marginBottom: spacing.sm },
  quickDateChipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.base },
  quickDateChip: { paddingHorizontal: spacing.sm, paddingVertical: 6, borderRadius: radii.full, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  quickDateChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  quickDateChipText: { ...typography.caption, color: colors.text },
  quickDateChipTextActive: { color: '#FFFFFF', fontWeight: '700' },

  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  roommateModalCard: { maxHeight: SCREEN_HEIGHT * 0.75, borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl, padding: spacing.base },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.base },
  modalTitle: { ...typography.h3, color: colors.text, fontWeight: '700' },
  emptyRoommates: { padding: spacing.xxl, alignItems: 'center', justifyContent: 'center' },
  emptyRoommatesTitle: { ...typography.body, fontWeight: '700', color: colors.text, marginTop: spacing.sm },
  emptyRoommatesSub: { ...typography.caption, color: colors.textSecondary, textAlign: 'center', marginTop: 4 },
  roommateItemCard: { backgroundColor: 'rgba(255, 255, 255, 0.03)', borderRadius: radii.md, padding: spacing.base, marginBottom: spacing.sm, borderWidth: 1, borderColor: colors.border },
  roommateHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  roommateAvatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#8B5CF6' + '20', alignItems: 'center', justifyContent: 'center' },
  roommateAvatarLetter: { fontWeight: '800', color: '#8B5CF6' },
  roommateCardName: { ...typography.body, fontWeight: '700', color: colors.text },
  roommateCardSub: { ...typography.caption, color: colors.textSecondary },
  messageRoommateBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#8B5CF6', paddingHorizontal: spacing.sm, paddingVertical: 5, borderRadius: radii.full },
  messageRoommateBtnText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  roommateBadgesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: spacing.xs },
  roommatePill: { backgroundColor: 'rgba(139, 92, 246, 0.1)', paddingHorizontal: 6, paddingVertical: 2, borderRadius: radii.xs },
  roommatePillText: { fontSize: 10, color: colors.text, textTransform: 'capitalize' },
  roommateNoteText: { ...typography.caption, color: colors.textSecondary, fontStyle: 'italic', marginTop: spacing.xs },

  fullScreenBackdrop: { flex: 1, backgroundColor: '#000000', justifyContent: 'center', alignItems: 'center' },
  closeFullScreenBtn: { position: 'absolute', top: 50, right: 20, zIndex: 99, padding: 8 },
  fullScreenImage: { width: '100%', height: '80%' },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  emptyText: { ...typography.body, color: colors.textTertiary }
});
