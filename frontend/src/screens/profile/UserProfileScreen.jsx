import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
  RefreshControl,
  Platform
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import { Feather, Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, typography, radii } from '../../theme';
import { useTheme } from '../../context/ThemeContext';
import FilterChip from '../../components/animated/FilterChip';
import AnimatedButton from '../../components/animated/AnimatedButton';
import api, { resolveMediaUrl } from '../../utils/api';
import { invalidateCache } from '../../utils/queryCache';
import { useAuthStore } from '../../store/authStore';
import { useSocket } from '../../context/SocketContext';
import { triggerHaptic } from '../../utils/haptics';

const USER_PROFILE_TABS = [
  { key: 'listings', label: 'Listings' },
  { key: 'reviews', label: 'Reviews' },
];

export default function UserProfileScreen({ route, navigation }) {
  const { id, initialUser, user: paramUser } = route.params || {};
  const seededUser = initialUser || paramUser || null;
  const isFocused = useIsFocused();
  const authUser = useAuthStore((s) => s.user);
  const { isDark, colors: activeColors } = useTheme();
  const { on, off } = useSocket();

  const [loading, setLoading] = useState(!seededUser);
  const [refreshing, setRefreshing] = useState(false);
  const [isUnavailable, setIsUnavailable] = useState(false);
  const [avatarError, setAvatarError] = useState(false);

  const [profile, setProfile] = useState(seededUser);
  const [stats, setStats] = useState(null);
  const [listings, setListings] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [hasMoreReviews, setHasMoreReviews] = useState(false);
  const [loadingMoreReviews, setLoadingMoreReviews] = useState(false);
  const [reviewCount, setReviewCount] = useState(0);
  const [friendBusy, setFriendBusy] = useState(false);

  const [activeTab, setActiveTab] = useState('listings');

  // Report Modal State
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reporting, setReporting] = useState(false);

  // Block State
  const [blocking, setBlocking] = useState(false);

  const showNotice = (title, message) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.alert(`${title}: ${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  useEffect(() => {
    setAvatarError(false);
  }, [profile?.avatarUrl]);

  const fetchPublicProfile = async () => {
    if (!id) return;
    try {
      setIsUnavailable(false);
      const res = await api.get(`/profile/${id}?limit=10`);
      const fetchedUser = res.data?.user || null;
      if (fetchedUser) {
        setProfile({
          ...fetchedUser,
          friendshipStatus: res.data?.friendshipStatus ?? fetchedUser.friendshipStatus,
          friendRequestId: res.data?.friendRequestId ?? fetchedUser.friendRequestId,
          mutualFriendsCount: res.data?.mutualFriendsCount ?? fetchedUser.mutualFriendsCount,
          friendsCount: res.data?.friendsCount ?? fetchedUser.friendsCount,
        });
      }
      setStats(res.data.stats);
      setListings(res.data.listings || []);
      setReviews(res.data.reviews || []);
      setHasMoreReviews(res.data.hasMoreReviews || false);
      setReviewCount(res.data.reviewCount || 0);
    } catch (err) {
      console.warn('Error fetching public profile:', err.response?.data?.error || err.message);
      if (!profile) {
        setIsUnavailable(true);
      } else if (err?.response?.status === 404) {
        setIsUnavailable(true);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (isFocused) {
      fetchPublicProfile();
    }
  }, [id, isFocused]);

  useEffect(() => {
    const syncFriends = () => fetchPublicProfile();
    on('friend:request', syncFriends);
    on('friend:accepted', syncFriends);
    on('friend:removed', syncFriends);
    return () => {
      off('friend:request', syncFriends);
      off('friend:accepted', syncFriends);
      off('friend:removed', syncFriends);
    };
  }, [id, on, off]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchPublicProfile();
  };

  const loadMoreReviews = async () => {
    if (loadingMoreReviews || !hasMoreReviews || reviews.length === 0) return;
    try {
      setLoadingMoreReviews(true);
      const lastReviewId = reviews[reviews.length - 1]._id;
      const res = await api.get(`/profile/${id}?before=${lastReviewId}&limit=10`);
      const newReviews = res.data.reviews || [];
      setReviews(prev => [...prev, ...newReviews]);
      setHasMoreReviews(res.data.hasMoreReviews || false);
    } catch (e) {
      console.error('Error loading more reviews:', e);
    } finally {
      setLoadingMoreReviews(false);
    }
  };

  const invalidateSocialCaches = () => {
    invalidateCache('friends:overview');
    invalidateCache('people:directory');
    invalidateCache('conversations:list');
  };

  const handleSendFriendRequest = async () => {
    if (friendBusy || !id) return;
    triggerHaptic('selection');
    const prevStatus = profile?.friendshipStatus || 'none';
    const prevReqId = profile?.friendRequestId || profile?.requestId || null;
    setProfile((prev) => (prev ? { ...prev, friendshipStatus: 'outgoing_pending' } : prev));
    setFriendBusy(true);
    try {
      const res = await api.post(`/friends/request/${id}`);
      const nextStatus = res.data?.status || 'outgoing_pending';
      const nextReqId = res.data?.requestId || null;
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              friendshipStatus: nextStatus,
              friendRequestId: nextReqId,
              friendsCount: nextStatus === 'friends' ? (prev.friendsCount || 0) + 1 : prev.friendsCount,
            }
          : prev
      );
      invalidateSocialCaches();
    } catch (err) {
      setProfile((prev) =>
        prev ? { ...prev, friendshipStatus: prevStatus, friendRequestId: prevReqId } : prev
      );
      showNotice('Error', err.response?.data?.error || 'Could not send friend request.');
    } finally {
      setFriendBusy(false);
    }
  };

  const handleCancelFriendRequest = () => {
    const reqId = profile?.friendRequestId || profile?.requestId;
    if (!reqId || friendBusy) return;
    Alert.alert(
      'Cancel Friend Request',
      `Cancel your friend request to ${profile?.name || 'this student'}?`,
      [
        { text: 'Keep', style: 'cancel' },
        {
          text: 'Cancel Request',
          style: 'destructive',
          onPress: async () => {
            setFriendBusy(true);
            try {
              await api.delete(`/friends/request/${reqId}`);
              setProfile((prev) =>
                prev ? { ...prev, friendshipStatus: 'none', friendRequestId: null, requestId: null } : prev
              );
              invalidateSocialCaches();
            } catch (err) {
              showNotice('Error', err.response?.data?.error || 'Could not cancel request.');
            } finally {
              setFriendBusy(false);
            }
          },
        },
      ]
    );
  };

  const handleAcceptFriendRequest = async () => {
    const reqId = profile?.friendRequestId || profile?.requestId;
    if (!reqId || friendBusy) return;
    setFriendBusy(true);
    try {
      await api.post(`/friends/accept/${reqId}`);
      triggerHaptic('notification');
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              friendshipStatus: 'friends',
              friendRequestId: null,
              requestId: null,
              friendsCount: (prev.friendsCount || 0) + 1,
            }
          : prev
      );
      invalidateSocialCaches();
    } catch (err) {
      showNotice('Error', err.response?.data?.error || 'Could not accept friend request.');
    } finally {
      setFriendBusy(false);
    }
  };

  const handleDeclineFriendRequest = async () => {
    const reqId = profile?.friendRequestId || profile?.requestId;
    if (!reqId || friendBusy) return;
    setFriendBusy(true);
    try {
      await api.post(`/friends/decline/${reqId}`);
      setProfile((prev) =>
        prev ? { ...prev, friendshipStatus: 'none', friendRequestId: null, requestId: null } : prev
      );
      invalidateSocialCaches();
    } catch (err) {
      showNotice('Error', err.response?.data?.error || 'Could not decline friend request.');
    } finally {
      setFriendBusy(false);
    }
  };

  const handleUnfriend = () => {
    if (friendBusy || !id) return;
    Alert.alert(
      'Friends',
      `Remove ${profile?.name || 'this student'} from your friends list?`,
      [
        { text: 'Keep', style: 'cancel' },
        {
          text: 'Unfriend',
          style: 'destructive',
          onPress: async () => {
            setFriendBusy(true);
            try {
              await api.delete(`/friends/${id}`);
              setProfile((prev) =>
                prev
                  ? {
                      ...prev,
                      friendshipStatus: 'none',
                      friendRequestId: null,
                      requestId: null,
                      friendsCount: Math.max(0, (prev.friendsCount || 1) - 1),
                    }
                  : prev
              );
              invalidateSocialCaches();
            } catch (err) {
              showNotice('Error', err.response?.data?.error || 'Could not remove friend.');
            } finally {
              setFriendBusy(false);
            }
          },
        },
      ]
    );
  };

  const handleStartChat = async () => {
    const currentUserId = (authUser?._id || authUser?.id)?.toString();
    if (id?.toString() === currentUserId) {
      showNotice('Inquiry', 'You cannot message yourself!');
      return;
    }

    try {
      const res = await api.post('/conversations', { recipientId: id, contextType: 'general' });
      const conv = res.data.conversation;
      navigation.navigate('Chat', {
        conversationId: conv._id,
        conversation: conv,
        recipientId: id,
        recipientName: profile?.name || 'Student',
        recipientAvatar: profile?.avatarUrl || '',
      });
    } catch (err) {
      console.error('Error creating conversation:', err);
      showNotice('Error', err.response?.data?.error || 'Failed to start chat.');
    }
  };

  const handleReportUser = async () => {
    if (!reportReason.trim()) {
      showNotice('Validation Error', 'Report reason is required.');
      return;
    }

    setReporting(true);
    try {
      await api.post('/reports', {
        type: 'user',
        module: 'messaging',
        refId: id,
        reason: reportReason.trim()
      });
      showNotice('Report Submitted', 'Thank you. The campus safety team will review this user.');
      setShowReportModal(false);
      setReportReason('');
    } catch (err) {
      console.error('Error submitting report:', err);
      showNotice('Error', 'Failed to submit report.');
    } finally {
      setReporting(false);
    }
  };

  const performBlockUser = async () => {
    setBlocking(true);
    try {
      await api.post(`/profile/${id}/block`);
      triggerHaptic('notification');
      showNotice('User Blocked', `${profile?.name || 'User'} has been blocked.`);
      navigation.goBack();
    } catch (err) {
      console.error('Error blocking user:', err);
      showNotice('Error', 'Could not block user.');
    } finally {
      setBlocking(false);
    }
  };

  const handleBlockUser = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm(`Block ${profile?.name || 'this student'}? They will no longer be able to message you or see your listings.`)) {
        performBlockUser();
      }
      return;
    }
    Alert.alert(
      'Block Student',
      `Are you sure you want to block ${profile?.name || 'this student'}? They will no longer be able to message you or see your listings.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Block', style: 'destructive', onPress: performBlockUser }
      ]
    );
  };

  const pageBg = isDark ? activeColors.background : '#FFFFFF';
  const cardBg = isDark ? activeColors.surface : '#FFFFFF';
  const cardBorder = isDark ? activeColors.border : '#E2E8F0';
  const subtleSurface = isDark ? 'rgba(30, 41, 59, 0.7)' : '#F8FAFC';

  if (isUnavailable) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: pageBg }]}>
        <View style={[styles.header, { borderBottomColor: cardBorder }]}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={[styles.iconCircleBtn, { backgroundColor: subtleSurface, borderColor: cardBorder }]}
          >
            <Feather name="arrow-left" size={20} color={activeColors.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: activeColors.text }]}>Profile</Text>
          <View style={{ width: 40 }} />
        </View>

        <View style={styles.unavailableContainer}>
          <View style={[styles.unavailableAvatarCircle, { backgroundColor: subtleSurface, borderColor: cardBorder, borderWidth: 1.5 }]}>
            <Feather name="user-x" size={44} color={activeColors.textSecondary} />
          </View>
          <Text style={[styles.unavailableTitle, { color: activeColors.text }]}>Account Unavailable</Text>
          <Text style={[styles.unavailableSubtitle, { color: activeColors.textSecondary }]}>
            This user account is inactive, suspended, or no longer available on NestCU.
          </Text>
          <AnimatedButton
            title="Return to Previous Screen"
            variant={isDark ? 'primary' : 'dark'}
            onPress={() => navigation.goBack()}
          />
        </View>
      </SafeAreaView>
    );
  }

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: pageBg }]}>
        <ActivityIndicator size="large" color={activeColors.primary} />
      </View>
    );
  }

  const communityRating = profile?.communityRating || 0;
  const resolvedAvatarUrl = resolveMediaUrl(profile?.avatarUrl);
  const hasValidAvatar = Boolean(resolvedAvatarUrl && !avatarError);
  const firstLetter = (profile?.name || 'S').trim().charAt(0).toUpperCase();
  const currentUserId = (authUser?._id || authUser?.id)?.toString();
  const isSelfProfile =
    profile?.friendshipStatus === 'self' || (id && currentUserId && id.toString() === currentUserId);
  const friendshipStatus = profile?.friendshipStatus || 'none';
  const mutualCount = Number(profile?.mutualFriendsCount || 0);
  const friendsCount = Number(profile?.friendsCount || 0);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: pageBg }]} edges={['top']}>
      {/* Top Header matching NestCU screens */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={[styles.iconCircleBtn, { backgroundColor: subtleSurface, borderColor: cardBorder }]}
        >
          <Feather name="arrow-left" size={20} color={activeColors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: activeColors.text }]} numberOfLines={1}>
          {profile?.name || 'Student'}
        </Text>
        <View style={styles.headerRightActions}>
          <TouchableOpacity
            onPress={handleBlockUser}
            disabled={blocking}
            style={[styles.iconCircleBtn, { backgroundColor: subtleSurface, borderColor: cardBorder }]}
          >
            <Feather name="slash" size={18} color={activeColors.textSecondary} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => { setReportReason(''); setShowReportModal(true); }}
            style={[styles.iconCircleBtn, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}
          >
            <Feather name="flag" size={18} color="#EF4444" />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={activeColors.primary} />}
      >
        {/* Hero Identity Card */}
        <View style={[styles.heroCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
          <LinearGradient
            colors={isDark ? ['#1E3A8A', '#1E293B'] : ['#2563EB', '#1D4ED8']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.heroAccentStrip}
          />

          <View style={styles.heroBody}>
            <View style={[styles.avatarWrapper, { backgroundColor: subtleSurface, borderColor: isDark ? '#0F172A' : '#FFFFFF' }]}>
              {hasValidAvatar ? (
                <ExpoImage
                  source={{ uri: resolvedAvatarUrl }}
                  style={styles.avatar}
                  contentFit="cover"
                  transition={200}
                  onError={() => setAvatarError(true)}
                />
              ) : (
                <View style={[styles.avatarFallback, { backgroundColor: isDark ? '#1E293B' : '#DBEAFE' }]}>
                  <Text style={[styles.avatarFallbackLetter, { color: isDark ? '#93C5FD' : '#1D4ED8' }]}>
                    {firstLetter}
                  </Text>
                </View>
              )}
            </View>

            <Text style={[styles.userName, { color: activeColors.text }]}>{profile?.name || 'Student'}</Text>
            <Text style={[styles.userSub, { color: activeColors.textSecondary }]}>
              {profile?.department || 'Student'} · {profile?.yearOfStudy || profile?.year || 'COMSATS Attock'}
            </Text>

            {/* Roll Number & Verified Student Badges */}
            {(profile?.rollNumber || profile?.isVerifiedStudent) && (
              <View style={styles.identityBadgesRow}>
                {profile?.rollNumber ? (
                  <View style={styles.rollPill}>
                    <Text style={styles.rollPillText}>{profile.rollNumber}</Text>
                  </View>
                ) : null}
                {profile?.isVerifiedStudent ? (
                  <View style={styles.verifiedPill}>
                    <Ionicons name="checkmark-circle" size={13} color="#059669" />
                    <Text style={styles.verifiedPillText}>CUI Verified</Text>
                  </View>
                ) : null}
              </View>
            )}

            {/* Mutual Friends & Total Connections Summary */}
            {!isSelfProfile && (
              <View style={styles.mutualRow}>
                <Ionicons name="people-outline" size={14} color={activeColors.textSecondary} />
                <Text style={[styles.mutualText, { color: activeColors.textSecondary }]}>
                  {mutualCount} mutual friend{mutualCount === 1 ? '' : 's'} · {friendsCount} friend{friendsCount === 1 ? '' : 's'}
                </Text>
              </View>
            )}

            {/* Rating Pill */}
            <TouchableOpacity
              onPress={() => setActiveTab('reviews')}
              style={[styles.ratingPill, { backgroundColor: subtleSurface, borderColor: cardBorder }]}
              activeOpacity={0.8}
            >
              <Text style={[styles.ratingValue, { color: activeColors.text }]}>{communityRating.toFixed(1)}</Text>
              <View style={styles.starsWrapper}>
                {[1, 2, 3, 4, 5].map((s) => (
                  <Feather
                    key={s}
                    name="star"
                    size={13}
                    color={s <= Math.round(communityRating) ? colors.warning : activeColors.textTertiary || '#CBD5E1'}
                    style={{ marginRight: 2 }}
                  />
                ))}
              </View>
              <Text style={[styles.reviewsCount, { color: activeColors.textSecondary }]}>
                ({reviewCount} {reviewCount === 1 ? 'review' : 'reviews'})
              </Text>
            </TouchableOpacity>

            {/* Primary Social Action Row: Friend Controls + Message */}
            {!isSelfProfile && (
              <View style={styles.primaryActionsRow}>
                {friendshipStatus === 'friends' ? (
                  <TouchableOpacity
                    style={[styles.friendActionBtn, styles.friendsPillBtn, friendBusy && { opacity: 0.65 }]}
                    onPress={handleUnfriend}
                    disabled={friendBusy}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="checkmark-circle" size={16} color="#059669" />
                    <Text style={styles.friendsPillBtnText}>Friends ✓</Text>
                  </TouchableOpacity>
                ) : friendshipStatus === 'outgoing_pending' ? (
                  <TouchableOpacity
                    style={[styles.friendActionBtn, styles.requestedPillBtn, friendBusy && { opacity: 0.65 }]}
                    onPress={handleCancelFriendRequest}
                    disabled={friendBusy}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="time-outline" size={16} color="#1D4ED8" />
                    <Text style={styles.requestedPillBtnText}>Requested</Text>
                  </TouchableOpacity>
                ) : friendshipStatus === 'incoming_pending' ? (
                  <View style={styles.incomingActionGroup}>
                    <TouchableOpacity
                      style={[styles.friendActionBtn, styles.acceptReqBtn, friendBusy && { opacity: 0.65 }]}
                      onPress={handleAcceptFriendRequest}
                      disabled={friendBusy}
                      activeOpacity={0.85}
                    >
                      <Ionicons name="checkmark-circle-outline" size={16} color="#FFFFFF" />
                      <Text style={styles.addFriendBtnText}>Accept Request</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.declineIconBtn, friendBusy && { opacity: 0.65 }]}
                      onPress={handleDeclineFriendRequest}
                      disabled={friendBusy}
                      activeOpacity={0.85}
                    >
                      <Ionicons name="close-outline" size={20} color="#DC2626" />
                    </TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={[styles.friendActionBtn, styles.addFriendBtn, friendBusy && { opacity: 0.65 }]}
                    onPress={handleSendFriendRequest}
                    disabled={friendBusy}
                    activeOpacity={0.85}
                  >
                    <Ionicons name="person-add-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.addFriendBtnText}>Add Friend</Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  style={[
                    styles.chatActionBtn,
                    {
                      backgroundColor: isDark ? activeColors.surfaceAlt : '#181A1F',
                      borderColor: isDark ? activeColors.border : '#181A1F',
                    },
                  ]}
                  onPress={handleStartChat}
                  activeOpacity={0.85}
                >
                  <Ionicons name="chatbubble-outline" size={16} color="#FFFFFF" />
                  <Text style={styles.chatActionBtnText}>Message</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Phone (Shown only if showPhone privacy setting is enabled by that user) */}
            {profile?.phone ? (
              <View style={[styles.phoneContainer, { backgroundColor: subtleSurface, borderColor: cardBorder }]}>
                <Feather name="phone" size={14} color={activeColors.textSecondary} />
                <Text style={[styles.phoneText, { color: activeColors.textSecondary }]}>{profile.phone}</Text>
              </View>
            ) : null}
          </View>
        </View>

        {/* Stats Row */}
        {stats && (
          <View style={[styles.statsCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
            <View style={styles.statBox}>
              <View style={[styles.statIconCircle, { backgroundColor: '#DBEAFE' }]}>
                <Feather name="navigation" size={16} color={colors.primary} />
              </View>
              <Text style={[styles.statNumber, { color: activeColors.text }]}>{stats.ridesCompleted || stats.rides || 0}</Text>
              <Text style={[styles.statLabel, { color: activeColors.textSecondary }]}>Rides Done</Text>
            </View>
            <View style={[styles.statDivider, { backgroundColor: cardBorder }]} />
            <View style={styles.statBox}>
              <View style={[styles.statIconCircle, { backgroundColor: '#D1FAE5' }]}>
                <Feather name="shopping-bag" size={16} color="#059669" />
              </View>
              <Text style={[styles.statNumber, { color: activeColors.text }]}>{stats.itemsSold || 0}</Text>
              <Text style={[styles.statLabel, { color: activeColors.textSecondary }]}>Items Sold</Text>
            </View>
            <View style={[styles.statDivider, { backgroundColor: cardBorder }]} />
            <View style={styles.statBox}>
              <View style={[styles.statIconCircle, { backgroundColor: '#F3E8FF' }]}>
                <Feather name="layers" size={16} color="#7C3AED" />
              </View>
              <Text style={[styles.statNumber, { color: activeColors.text }]}>{stats.posts || 0}</Text>
              <Text style={[styles.statLabel, { color: activeColors.textSecondary }]}>Posts</Text>
            </View>
          </View>
        )}

        {/* FilterChip Tabs */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsScroll}
        >
          {USER_PROFILE_TABS.map((tab) => (
            <FilterChip
              key={tab.key}
              label={tab.label}
              selected={activeTab === tab.key}
              onPress={() => setActiveTab(tab.key)}
            />
          ))}
        </ScrollView>

        {/* Tab Content */}
        <View style={styles.tabContentContainer}>
          {activeTab === 'listings' && (
            listings.length === 0 ? (
              <View style={[styles.emptyCard, { backgroundColor: subtleSurface, borderColor: cardBorder }]}>
                <Feather name="package" size={32} color={activeColors.textTertiary || '#94A3B8'} />
                <Text style={[styles.emptyTitle, { color: activeColors.text }]}>No public listings found</Text>
              </View>
            ) : (
              <View style={styles.cardList}>
                {listings.map((item) => (
                  <TouchableOpacity
                    key={item._id}
                    style={[styles.listingCard, { backgroundColor: cardBg, borderColor: cardBorder }]}
                    activeOpacity={0.85}
                    onPress={() => {
                      if (item.itemType === 'book') navigation.navigate('BookDetail', { id: item._id });
                      else if (item.itemType === 'tech') navigation.navigate('TechItemDetail', { id: item._id });
                    }}
                  >
                    <View style={styles.cardHeaderRow}>
                      <Text style={[styles.cardTitle, { color: activeColors.text }]} numberOfLines={1}>{item.title || item.name}</Text>
                      <View style={[styles.badge, { backgroundColor: '#EFF6FF' }]}>
                        <Text style={styles.badgeText}>{item.itemType?.toUpperCase()}</Text>
                      </View>
                    </View>
                    <View style={styles.priceBadge}>
                      <Text style={styles.cardPrice}>
                        {item.price ? `PKR ${item.price}` : 'Available'}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            )
          )}

          {activeTab === 'reviews' && (
            reviews.length === 0 ? (
              <View style={[styles.emptyCard, { backgroundColor: subtleSurface, borderColor: cardBorder }]}>
                <Feather name="message-square" size={32} color={activeColors.textTertiary || '#94A3B8'} />
                <Text style={[styles.emptyTitle, { color: activeColors.text }]}>No reviews received yet</Text>
              </View>
            ) : (
              <View style={styles.cardList}>
                {reviews.map((item) => (
                  <View key={item._id} style={[styles.reviewCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                    <View style={styles.reviewHeader}>
                      {resolveMediaUrl(item.author?.avatarUrl) ? (
                        <ExpoImage
                          source={{ uri: resolveMediaUrl(item.author?.avatarUrl) }}
                          style={styles.reviewAvatar}
                          contentFit="cover"
                        />
                      ) : (
                        <View style={[styles.reviewAvatarFallback, { backgroundColor: '#EFF6FF' }]}>
                          <Text style={styles.reviewAvatarLetter}>
                            {(item.author?.name || 'S').charAt(0).toUpperCase()}
                          </Text>
                        </View>
                      )}
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.reviewAuthor, { color: activeColors.text }]}>{item.author?.name || 'Student'}</Text>
                        <View style={styles.starsRow}>
                          {[1, 2, 3, 4, 5].map((s) => (
                            <Feather
                              key={s}
                              name="star"
                              size={12}
                              color={s <= item.rating ? colors.warning : activeColors.textTertiary || '#CBD5E1'}
                              style={{ marginRight: 2 }}
                            />
                          ))}
                        </View>
                      </View>
                      <Text style={[styles.reviewDate, { color: activeColors.textSecondary }]}>
                        {new Date(item.createdAt).toLocaleDateString()}
                      </Text>
                    </View>
                    {item.comment && <Text style={[styles.reviewComment, { color: activeColors.textSecondary }]}>{item.comment}</Text>}
                  </View>
                ))}

                {hasMoreReviews && (
                  <TouchableOpacity
                    style={styles.loadMoreBtn}
                    onPress={loadMoreReviews}
                    disabled={loadingMoreReviews}
                  >
                    {loadingMoreReviews ? (
                      <ActivityIndicator size="small" color={activeColors.primary} />
                    ) : (
                      <Text style={[styles.loadMoreText, { color: activeColors.primary }]}>Load More Reviews</Text>
                    )}
                  </TouchableOpacity>
                )}
              </View>
            )
          )}
        </View>
      </ScrollView>

      {/* Report Modal */}
      <Modal visible={showReportModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: isDark ? activeColors.card : '#FFFFFF' }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: activeColors.text }]}>Report User</Text>
              <TouchableOpacity onPress={() => setShowReportModal(false)}>
                <Feather name="x" size={24} color={activeColors.text} />
              </TouchableOpacity>
            </View>

            <Text style={[styles.label, { color: activeColors.text }]}>Reason for Report (Required)</Text>
            <TextInput
              placeholder="Describe why this user violates safety rules..."
              value={reportReason}
              onChangeText={setReportReason}
              style={[styles.modalInput, { backgroundColor: isDark ? '#1E293B' : '#F8FAFC', color: activeColors.text, borderColor: activeColors.border }]}
              placeholderTextColor={activeColors.textTertiary || '#94A3B8'}
              multiline
              numberOfLines={4}
            />

            <TouchableOpacity
              onPress={handleReportUser}
              disabled={reporting}
              style={[styles.submitReportBtn, (!reportReason.trim() || reporting) && { opacity: 0.5 }]}
            >
              {reporting ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.submitReportBtnText}>Submit Safety Report</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  iconCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
    flex: 1,
    textAlign: 'center',
    marginHorizontal: 8,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 40,
  },
  heroCard: {
    borderRadius: 24,
    borderWidth: 1.5,
    overflow: 'hidden',
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  heroAccentStrip: {
    height: 76,
    width: '100%',
  },
  heroBody: {
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingBottom: 20,
  },
  avatarWrapper: {
    width: 92,
    height: 92,
    borderRadius: 46,
    borderWidth: 4,
    overflow: 'hidden',
    marginTop: -46,
    marginBottom: 10,
  },
  avatar: { width: '100%', height: '100%' },
  avatarFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFallbackLetter: {
    fontSize: 32,
    fontWeight: '800',
  },
  userName: { fontSize: 21, fontWeight: '800', letterSpacing: -0.3 },
  userSub: { fontSize: 13, fontWeight: '500', marginTop: 4 },
  identityBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 9,
  },
  rollPill: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  rollPillText: { fontSize: 11, fontWeight: '800', color: '#1D4ED8', letterSpacing: 0.3 },
  verifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  verifiedPillText: { fontSize: 11, fontWeight: '700', color: '#059669' },
  mutualRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 8,
  },
  mutualText: { fontSize: 12.5, fontWeight: '600' },
  primaryActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    width: '100%',
    marginTop: 16,
  },
  incomingActionGroup: {
    flex: 1.25,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  friendActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: radii.full,
  },
  addFriendBtn: { backgroundColor: '#2563EB' },
  acceptReqBtn: { backgroundColor: '#059669' },
  addFriendBtnText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },
  requestedPillBtn: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
  },
  requestedPillBtnText: { color: '#1D4ED8', fontSize: 13.5, fontWeight: '800' },
  friendsPillBtn: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1.5,
    borderColor: '#A7F3D0',
  },
  friendsPillBtnText: { color: '#059669', fontSize: 13.5, fontWeight: '800' },
  declineIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FEF2F2',
    borderWidth: 1.5,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chatActionBtn: {
    flex: 0.9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: radii.full,
    borderWidth: 1.5,
  },
  chatActionBtnText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },
  ratingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  ratingValue: { fontSize: 13, fontWeight: '800', marginRight: 6 },
  starsWrapper: { flexDirection: 'row', marginRight: 6 },
  reviewsCount: { fontSize: 12, fontWeight: '500' },
  messageBtn: {
    width: '100%',
    marginTop: 16,
    minHeight: 46,
    paddingVertical: 10,
  },
  phoneContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  phoneText: { fontSize: 13, marginLeft: 6, fontWeight: '600' },
  statsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 12,
    borderRadius: 22,
    borderWidth: 1.5,
    marginBottom: 18,
  },
  statBox: { flex: 1, alignItems: 'center' },
  statIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  statDivider: { width: 1, height: 44 },
  statNumber: { fontSize: 19, fontWeight: '800' },
  statLabel: { fontSize: 12, fontWeight: '500', marginTop: 2 },
  tabsScroll: { paddingBottom: 14 },
  tabContentContainer: { paddingTop: 2 },
  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    borderRadius: 20,
    borderWidth: 1.5,
  },
  emptyTitle: { fontSize: 15, fontWeight: '700', marginTop: 10 },
  cardList: { gap: 12 },
  listingCard: {
    padding: 16,
    borderRadius: 20,
    borderWidth: 1.5,
  },
  cardHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cardTitle: { fontSize: 15, fontWeight: '700', flex: 1, marginRight: 8 },
  badge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: radii.full },
  badgeText: { fontSize: 10, fontWeight: '800', color: '#2563EB' },
  priceBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
    marginTop: 8,
  },
  cardPrice: { fontSize: 12, fontWeight: '700', color: '#0F172A' },
  reviewCard: {
    padding: 16,
    borderRadius: 20,
    borderWidth: 1.5,
  },
  reviewHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  reviewAvatar: { width: 36, height: 36, borderRadius: 18, marginRight: 10 },
  reviewAvatarFallback: {
    width: 36,
    height: 36,
    borderRadius: 18,
    marginRight: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewAvatarLetter: { fontSize: 14, fontWeight: '800', color: '#2563EB' },
  reviewAuthor: { fontSize: 14, fontWeight: '700' },
  starsRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  reviewDate: { fontSize: 11, fontWeight: '500' },
  reviewComment: { fontSize: 13, lineHeight: 18, marginTop: 6 },
  loadMoreBtn: { paddingVertical: 12, alignItems: 'center' },
  loadMoreText: { fontSize: 13, fontWeight: '600' },
  unavailableContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32
  },
  unavailableAvatarCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20
  },
  unavailableTitle: {
    ...typography.h3,
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 8,
    textAlign: 'center'
  },
  unavailableSubtitle: {
    ...typography.caption,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 24
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end'
  },
  modalContent: {
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    padding: 24
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16
  },
  modalTitle: { ...typography.h3, fontSize: 18, fontWeight: '700' },
  label: { fontSize: 13, fontWeight: '700', marginBottom: 6 },
  modalInput: {
    borderWidth: 1,
    borderRadius: radii.md,
    padding: 12,
    fontSize: 14,
    height: 100,
    textAlignVertical: 'top',
    marginBottom: 16
  },
  submitReportBtn: {
    backgroundColor: '#EF4444',
    paddingVertical: 14,
    borderRadius: radii.full,
    alignItems: 'center'
  },
  submitReportBtnText: { color: '#fff', fontWeight: '700', fontSize: 15 }
});
