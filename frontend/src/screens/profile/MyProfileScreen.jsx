import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  Alert,
  Platform,
  ActivityIndicator
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { Feather, Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, radii } from '../../theme';
import { CountUpNumber, SkeletonShimmer } from '../../components/animated';
import FilterChip from '../../components/animated/FilterChip';
import AnimatedButton from '../../components/animated/AnimatedButton';
import api, { resolveMediaUrl } from '../../utils/api';
import { uploadAvatarAsset } from '../../utils/avatarUpload';
import { pickImagesFromLibrarySafely, takePhotoWithCameraSafely } from '../../utils/mediaPickerHelper';
import { useAuthStore } from '../../store/authStore';
import { useTheme } from '../../context/ThemeContext';
import { useSocket } from '../../context/SocketContext';
import { useTabBarScroll } from '../../context/TabBarScrollContext';
import { getCached, setCached, invalidateCache } from '../../utils/queryCache';

const MODULE_BADGE_THEMES = {
  ride: { badgeBg: '#EFF6FF', badgeText: '#2563EB', icon: 'navigation' },
  rides: { badgeBg: '#EFF6FF', badgeText: '#2563EB', icon: 'navigation' },
  hostel: { badgeBg: '#ECFDF5', badgeText: '#059669', icon: 'home' },
  hostels: { badgeBg: '#ECFDF5', badgeText: '#059669', icon: 'home' },
  book: { badgeBg: '#F5F3FF', badgeText: '#7C3AED', icon: 'book-open' },
  books: { badgeBg: '#F5F3FF', badgeText: '#7C3AED', icon: 'book-open' },
  tech: { badgeBg: '#FFFBEB', badgeText: '#D97706', icon: 'cpu' },
  fyp: { badgeBg: '#EFF6FF', badgeText: '#2563EB', icon: 'award' },
  coding: { badgeBg: '#F5F3FF', badgeText: '#7C3AED', icon: 'code' },
  resource: { badgeBg: '#ECFDF5', badgeText: '#059669', icon: 'file-text' },
};

const PROFILE_TABS = [
  { key: 'activity', label: 'Activity' },
  { key: 'listings', label: 'Listings' },
  { key: 'reviews', label: 'Reviews' },
  { key: 'saved', label: 'Saved' },
];

export default function MyProfileScreen({ navigation }) {
  const isFocused = useIsFocused();
  const { user: authUser, syncUserSnapshot, fetchMe } = useAuthStore();
  const { isDark, colors: activeColors } = useTheme();
  const { on, off } = useSocket();
  const { handleTabBarScroll } = useTabBarScroll();

  const cachedMe = getCached('profile:me');
  const cachedFriendsOverview = getCached('friends:overview');
  const initialProfile = cachedMe?.user || authUser || null;

  const [loading, setLoading] = useState(!initialProfile);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [avatarError, setAvatarError] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const [profile, setProfile] = useState(initialProfile);
  const [stats, setStats] = useState(cachedMe?.stats || null);
  const [postsCount, setPostsCount] = useState(cachedMe?.postsCount || 0);
  const [friendsList, setFriendsList] = useState(
    () => cachedFriendsOverview?.friends || []
  );
  const [pendingFriendReqCount, setPendingFriendReqCount] = useState(
    () => cachedFriendsOverview?.incomingRequests?.length || 0
  );
  const [activity, setActivity] = useState(() => getCached('profile:activity') || []);
  const [listings, setListings] = useState(() => getCached('profile:listings') || []);
  const [reviews, setReviews] = useState(() => getCached('profile:reviews') || []);
  const [savedItems, setSavedItems] = useState(() => getCached('profile:saved') || []);
  const [reviewCount, setReviewCount] = useState(cachedMe?.reviewCount || 0);

  const [dismissCompleteness, setDismissCompleteness] = useState(false);
  const [activeTab, setActiveTab] = useState('activity');

  const isFetchingRef = React.useRef(false);

  useEffect(() => {
    if (authUser) {
      setProfile((prev) => ({ ...(prev || {}), ...authUser }));
      setLoading(false);
    }
  }, [authUser]);

  useEffect(() => {
    setAvatarError(false);
  }, [profile?.avatarUrl, authUser?.avatarUrl]);

  const fetchProfileData = useCallback(async () => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    const currentAuthUser = useAuthStore.getState().user;
    if (currentAuthUser) {
      setProfile((prev) => prev || currentAuthUser);
      setLoading(false);
    }
    setLoadingDetails(true);
    try {
      const targetId = currentAuthUser?._id || currentAuthUser?.id;

      // Fire all profile endpoints in parallel (no waterfall delays)
      const [meRes, activityRes, listingsRes, savedRes, reviewsRes, friendsRes] = await Promise.allSettled([
        fetchMe().then((me) => (me?.user ? { data: me } : api.get('/users/me'))),
        api.get('/profile/activity?limit=20'),
        api.get('/profile/listings'),
        api.get('/profile/saved'),
        targetId ? api.get(`/profile/${targetId}`) : Promise.resolve({ data: { reviews: [] } }),
        api.get('/friends'),
      ]);

      let nextStats = null;
      let userData = null;

      if (meRes.status === 'fulfilled' && meRes.value?.data) {
        const profilePayload = meRes.value.data;
        userData = profilePayload.user;
        nextStats = profilePayload.stats || null;
        if (userData) {
          setProfile((prev) => {
            const incomingAvatar =
              typeof userData.avatarUrl === 'string' ? userData.avatarUrl.trim() : '';
            return {
              ...(prev || {}),
              ...userData,
              avatarUrl:
                incomingAvatar || prev?.avatarUrl || currentAuthUser?.avatarUrl || '',
            };
          });
          syncUserSnapshot(userData);
        }
        setStats(nextStats);
        setReviewCount(profilePayload.reviewCount || 0);
        setCached('profile:me', profilePayload);
      }

      const activityList =
        activityRes.status === 'fulfilled' ? activityRes.value?.data?.activity || [] : null;
      if (activityList !== null) {
        setActivity(activityList);
        setCached('profile:activity', activityList);
      }

      const listingsList =
        listingsRes.status === 'fulfilled' ? listingsRes.value?.data?.listings || [] : null;
      if (listingsList !== null) {
        setListings(listingsList);
        setCached('profile:listings', listingsList);
      }

      if (savedRes.status === 'fulfilled' && savedRes.value?.data) {
        const s = savedRes.value.data;
        const allSaved = [
          ...(s.resources || []),
          ...(s.questions || []),
          ...(s.fyp || []),
          ...(s.books || []),
          ...(s.tech || []),
          ...(s.hostels || []),
        ];
        setSavedItems(allSaved);
        setCached('profile:saved', allSaved);
      }

      if (reviewsRes.status === 'fulfilled' && reviewsRes.value?.data) {
        const revList = reviewsRes.value.data.reviews || [];
        setReviews(revList);
        setCached('profile:reviews', revList);
      }

      if (friendsRes.status === 'fulfilled' && friendsRes.value?.data) {
        const fData = friendsRes.value.data;
        const fList = Array.isArray(fData.friends) ? fData.friends : [];
        const inList = Array.isArray(fData.incomingRequests) ? fData.incomingRequests : [];
        setFriendsList(fList);
        setPendingFriendReqCount(inList.length);
        setCached('friends:overview', {
          friends: fList,
          incomingRequests: inList,
          outgoingRequests: Array.isArray(fData.outgoingRequests) ? fData.outgoingRequests : [],
        });
      }

      const rawApiPosts =
        nextStats?.posts ??
        nextStats?.postsCount ??
        nextStats?.totalPosts ??
        userData?.postsCount ??
        ((nextStats?.books || 0) +
          (nextStats?.tech || 0) +
          (nextStats?.hostels || 0) +
          (nextStats?.ridesCreated || nextStats?.rides || 0) +
          (nextStats?.academic || 0));
      const apiPostsNum = Number(rawApiPosts) || 0;
      if (apiPostsNum > 0 || listingsList || activityList) {
        setPostsCount(
          apiPostsNum > 0
            ? apiPostsNum
            : Math.max((listingsList || []).length, (activityList || []).length)
        );
      }
    } catch (err) {
      if (err?.response?.status !== 401) {
        console.warn('Error fetching profile data:', err?.message || err);
      }
      if (currentAuthUser) {
        setProfile((prev) => prev || currentAuthUser);
      }
    } finally {
      isFetchingRef.current = false;
      setLoading(false);
      setLoadingDetails(false);
      setRefreshing(false);
    }
  }, [fetchMe, syncUserSnapshot]);

  useFocusEffect(
    useCallback(() => {
      setAvatarError(false);
      fetchProfileData();
    }, [fetchProfileData])
  );

  useEffect(() => {
    const syncFriends = () => fetchProfileData();
    on('friend:request', syncFriends);
    on('friend:accepted', syncFriends);
    on('friend:removed', syncFriends);
    return () => {
      off('friend:request', syncFriends);
      off('friend:accepted', syncFriends);
      off('friend:removed', syncFriends);
    };
  }, [on, off, fetchProfileData]);

  const onRefresh = () => {
    setAvatarError(false);
    setRefreshing(true);
    fetchProfileData();
  };

  const showNotice = (title, message) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.alert(`${title}: ${message}`);
    } else {
      Alert.alert(title, message);
    }
  };

  const handleDirectAvatarUpload = async (asset) => {
    if (!asset?.uri) return;
    setUploadingAvatar(true);
    try {
      const permanentUrl = await uploadAvatarAsset(asset);
      setProfile((prev) => ({ ...(prev || {}), avatarUrl: permanentUrl }));
      setAvatarError(false);
    } catch (err) {
      const errMsg =
        err?.response?.data?.error ||
        err?.response?.data?.message ||
        err?.message ||
        'Photo upload failed, please try again.';
      showNotice('Upload Failed', errMsg);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handlePickAvatarFromLibrary = async () => {
    const res = await pickImagesFromLibrarySafely({
      allowsEditing: true,
      aspect: [1, 1],
    });
    if (!res.granted && res.error) {
      showNotice('Permission Denied', res.error);
      return;
    }
    if (!res.canceled && res.assets.length > 0 && res.assets[0]?.uri) {
      await handleDirectAvatarUpload(res.assets[0]);
    }
  };

  const handleTakeAvatarPhoto = async () => {
    const res = await takePhotoWithCameraSafely({
      allowsEditing: true,
      aspect: [1, 1],
    });
    if (!res.granted && res.error) {
      showNotice('Permission Denied', res.error);
      return;
    }
    if (!res.canceled && res.assets.length > 0 && res.assets[0]?.uri) {
      await handleDirectAvatarUpload(res.assets[0]);
    }
  };

  const handleAvatarPress = () => {
    if (uploadingAvatar) return;
    if (Platform.OS === 'web') {
      handlePickAvatarFromLibrary();
      return;
    }
    Alert.alert('Profile Photo', 'Update your profile picture:', [
      { text: 'Take Photo', onPress: handleTakeAvatarPhoto },
      { text: 'Choose from Library', onPress: handlePickAvatarFromLibrary },
      { text: 'Edit Profile', onPress: () => navigation.navigate('EditProfile') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const resolvedAvatarUrl = resolveMediaUrl(profile?.avatarUrl || authUser?.avatarUrl);
  const hasValidAvatar = Boolean(
    resolvedAvatarUrl && /^https?:\/\//i.test(resolvedAvatarUrl) && !avatarError
  );

  // Profile Completeness Checklist
  const hasPhoto = hasValidAvatar;
  const hasGender = Boolean(profile?.gender && profile.gender !== 'unspecified');
  const hasEmergency = Boolean(profile?.emergencyContactPhone);
  const completedCount = (hasPhoto ? 1 : 0) + (hasGender ? 1 : 0) + (hasEmergency ? 1 : 0);
  const isFullyComplete = completedCount === 3;

  const pageBg = isDark ? activeColors.background : '#FFFFFF';
  const cardBg = isDark ? activeColors.surface : '#FFFFFF';
  const cardBorder = isDark ? activeColors.border : '#E2E8F0';
  const subtleSurface = isDark ? 'rgba(30, 41, 59, 0.7)' : '#F8FAFC';

  const renderCompletenessCard = () => {
    if (dismissCompleteness || isFullyComplete || !profile) return null;

    return (
      <View
        style={[
          styles.completenessCard,
          {
            backgroundColor: isDark ? activeColors.surface : '#F8FAFF',
            borderColor: isDark ? activeColors.border : '#DBEAFE',
          },
        ]}
      >
        <View style={styles.completenessHeader}>
          <View style={styles.completenessTitleRow}>
            <View style={[styles.smallIconBadge, { backgroundColor: '#DBEAFE' }]}>
              <Feather name="shield" size={14} color={colors.primary} />
            </View>
            <Text style={[styles.completenessTitle, { color: activeColors.text }]}>
              Profile Completeness ({completedCount}/3)
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => setDismissCompleteness(true)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Feather name="x" size={16} color={activeColors.textSecondary} />
          </TouchableOpacity>
        </View>

        <View style={styles.checklistRow}>
          <View style={styles.checkItem}>
            <Feather name={hasPhoto ? 'check-circle' : 'circle'} size={14} color={hasPhoto ? '#059669' : '#94A3B8'} />
            <Text style={[styles.checkText, hasPhoto && styles.checkTextDone]}>Photo</Text>
          </View>
          <View style={styles.checkItem}>
            <Feather name={hasGender ? 'check-circle' : 'circle'} size={14} color={hasGender ? '#059669' : '#94A3B8'} />
            <Text style={[styles.checkText, hasGender && styles.checkTextDone]}>Gender</Text>
          </View>
          <View style={styles.checkItem}>
            <Feather name={hasEmergency ? 'check-circle' : 'circle'} size={14} color={hasEmergency ? '#059669' : '#94A3B8'} />
            <Text style={[styles.checkText, hasEmergency && styles.checkTextDone]}>Emergency SOS</Text>
          </View>
        </View>

        <AnimatedButton
          title="Complete Profile"
          icon="arrow-right"
          variant={isDark ? 'primary' : 'dark'}
          onPress={() => navigation.navigate('EditProfile')}
          style={styles.completeActionBtn}
          textStyle={styles.completeActionText}
        />
      </View>
    );
  };

  const handleActivityPress = (item) => {
    const entityId = item?.entityId || item?.itemId || item?._id;
    if (!entityId) return;
    const type = (item?.entityType || item?.module || '').toLowerCase();
    if (type === 'hostel' || type === 'hostels') {
      navigation.navigate('HostelDetail', { id: entityId });
    } else if (type === 'tech') {
      navigation.navigate('TechItemDetail', { id: entityId });
    } else if (type === 'book' || type === 'books') {
      navigation.navigate('BookDetail', { id: entityId });
    } else if (type === 'ride' || type === 'rides') {
      navigation.navigate('RideDetail', { id: entityId });
    } else if (type === 'fyp') {
      navigation.navigate('FYPPostDetail', { id: entityId });
    } else if (type === 'coding' || type === 'question') {
      navigation.navigate('QuestionDetail', { id: entityId });
    } else if (type === 'resource') {
      navigation.navigate('ResourceDetail', { id: entityId });
    }
  };

  const formatListingPrice = (item) => {
    if (!item) return 'Free';
    if (item.itemType === 'hostel') {
      const monthly = Number(item.pricePerMonth || item.rent || item.price || 0);
      return monthly > 0 ? `PKR ${monthly.toLocaleString()}/mo` : 'Contact for Rent';
    }
    if (item.itemType === 'book' && item.exchangeOnly && !(Number(item.price) > 0)) {
      return 'Exchange';
    }
    const amount = Number(item.fare ?? item.price ?? 0);
    return amount > 0 ? `PKR ${amount.toLocaleString()}` : 'Free';
  };

  const handleDeleteListing = (item) => {
    if (!item?._id) return;
    const type = (item.itemType || '').toLowerCase();
    const endpointMap = {
      hostel: `/hostels/${item._id}`,
      tech: `/tech/${item._id}`,
      book: `/books/${item._id}`,
      ride: `/rides/${item._id}`,
    };
    const endpoint = endpointMap[type];
    if (!endpoint) return;

    const doDelete = async () => {
      const prevListings = listings;
      const prevActivity = activity;
      const nextListings = listings.filter((l) => String(l._id) !== String(item._id));
      const nextActivity = activity.filter((a) => String(a.entityId || a.itemId || a._id) !== String(item._id));
      setListings(nextListings);
      setActivity(nextActivity);
      setCached('profile:listings', nextListings);
      setCached('profile:activity', nextActivity);
      setPostsCount((c) => Math.max(0, (c || 1) - 1));

      try {
        await api.delete(endpoint);
        invalidateCache(type);
        invalidateCache('home:');
        invalidateCache('profile:me');
        fetchMe().catch(() => {});
      } catch (err) {
        setListings(prevListings);
        setActivity(prevActivity);
        setCached('profile:listings', prevListings);
        setCached('profile:activity', prevActivity);
        fetchProfileData();
        showNotice('Delete Failed', err.response?.data?.error || 'Could not delete this listing.');
      }
    };

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (window.confirm('Are you sure you want to permanently delete this post?')) {
        doDelete();
      }
      return;
    }

    Alert.alert(
      'Delete Post',
      'Are you sure you want to permanently delete this post?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: doDelete },
      ]
    );
  };

  const renderActivityTimeline = () => {
    if (activity.length === 0) {
      return (
        <View style={[styles.emptyCard, { backgroundColor: subtleSurface, borderColor: cardBorder }]}>
          <Feather name="activity" size={32} color={activeColors.textTertiary || '#94A3B8'} />
          <Text style={[styles.emptyTitle, { color: activeColors.text }]}>No recent activity</Text>
          <Text style={[styles.emptyText, { color: activeColors.textSecondary }]}>
            Rides, listings, and campus posts will appear here.
          </Text>
        </View>
      );
    }

    return (
      <View style={styles.cardList}>
        {activity.map((item, idx) => {
          const modTheme = MODULE_BADGE_THEMES[item.module] || { badgeBg: '#EFF6FF', badgeText: colors.primary, icon: 'bell' };
          const isNavigable = Boolean(item?.entityId || item?.itemId || item?._id);
          return (
            <TouchableOpacity
              key={`${item.entityId || idx}-${idx}`}
              style={[styles.activityCard, { backgroundColor: cardBg, borderColor: cardBorder }]}
              onPress={() => handleActivityPress(item)}
              disabled={!isNavigable}
              activeOpacity={0.8}
            >
              <View style={[styles.timelineIconWrapper, { backgroundColor: modTheme.badgeBg }]}>
                <Feather name={modTheme.icon} size={17} color={modTheme.badgeText} />
              </View>
              <View style={styles.timelineContent}>
                <Text style={[styles.timelineText, { color: activeColors.text }]}>{item.text}</Text>
                <Text style={[styles.timelineDate, { color: activeColors.textSecondary }]}>
                  {new Date(item.date).toLocaleDateString()} · {new Date(item.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </Text>
              </View>
              {isNavigable && (
                <Feather name="chevron-right" size={16} color={activeColors.textTertiary || '#94A3B8'} />
              )}
            </TouchableOpacity>
          );
        })}
      </View>
    );
  };

  const renderListingsGrid = () => {
    if (listings.length === 0) {
      return (
        <View style={[styles.emptyCard, { backgroundColor: subtleSurface, borderColor: cardBorder }]}>
          <Feather name="package" size={32} color={activeColors.textTertiary || '#94A3B8'} />
          <Text style={[styles.emptyTitle, { color: activeColors.text }]}>No active listings</Text>
          <Text style={[styles.emptyText, { color: activeColors.textSecondary }]}>
            Post a ride, book, hostel, or tech item using the + button.
          </Text>
        </View>
      );
    }

    return (
      <View style={styles.cardList}>
        {listings.map((item) => {
          const modTheme = MODULE_BADGE_THEMES[item.itemType] || { badgeBg: '#EFF6FF', badgeText: '#2563EB', icon: 'package' };
          return (
            <TouchableOpacity
              key={item._id}
              style={[styles.listingCard, { backgroundColor: cardBg, borderColor: cardBorder }]}
              activeOpacity={0.85}
              onPress={() => {
                if (item.itemType === 'ride') navigation.navigate('RideDetail', { id: item._id });
                else if (item.itemType === 'hostel') navigation.navigate('HostelDetail', { id: item._id });
                else if (item.itemType === 'book') navigation.navigate('BookDetail', { id: item._id });
                else if (item.itemType === 'tech') navigation.navigate('TechItemDetail', { id: item._id });
              }}
            >
              <View style={styles.cardHeaderRow}>
                <Text style={[styles.cardTitle, { color: activeColors.text }]} numberOfLines={1}>
                  {item.title || item.name || (item.to ? `Ride to ${item.to?.address || item.to}` : 'Listing')}
                </Text>
                <View style={[styles.moduleBadge, { backgroundColor: modTheme.badgeBg }]}>
                  <Feather name={modTheme.icon} size={11} color={modTheme.badgeText} style={{ marginRight: 4 }} />
                  <Text style={[styles.moduleBadgeText, { color: modTheme.badgeText }]}>
                    {item.itemType?.toUpperCase()}
                  </Text>
                </View>
              </View>
              <View style={styles.cardBottomRow}>
                <View style={[styles.priceBadge, { backgroundColor: subtleSurface }]}>
                  <Text style={[styles.priceText, { color: activeColors.text }]}>{formatListingPrice(item)}</Text>
                </View>
                <View style={styles.cardBottomRight}>
                  <Text style={[styles.cardDate, { color: activeColors.textSecondary }]}>
                    {new Date(item.createdAt).toLocaleDateString()}
                  </Text>
                  <TouchableOpacity
                    style={[
                      styles.listingDeleteBtn,
                      isDark && { backgroundColor: 'rgba(239, 68, 68, 0.16)', borderColor: 'rgba(239, 68, 68, 0.4)' },
                    ]}
                    onPress={(e) => {
                      e?.stopPropagation?.();
                      handleDeleteListing(item);
                    }}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    activeOpacity={0.75}
                  >
                    <Ionicons name="trash-outline" size={16} color="#EF4444" />
                  </TouchableOpacity>
                </View>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
    );
  };

  const renderReviewsTab = () => {
    if (reviews.length === 0) {
      return (
        <View style={[styles.emptyCard, { backgroundColor: subtleSurface, borderColor: cardBorder }]}>
          <Feather name="message-square" size={32} color={activeColors.textTertiary || '#94A3B8'} />
          <Text style={[styles.emptyTitle, { color: activeColors.text }]}>No reviews received yet</Text>
          <Text style={[styles.emptyText, { color: activeColors.textSecondary }]}>
            Peer ratings from completed rides and trades will show here.
          </Text>
        </View>
      );
    }

    return (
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
                  {item.module ? (
                    <View style={styles.moduleTag}>
                      <Text style={styles.moduleTagText}>{item.module}</Text>
                    </View>
                  ) : null}
                </View>
              </View>
              <Text style={[styles.reviewDate, { color: activeColors.textSecondary }]}>
                {new Date(item.createdAt).toLocaleDateString()}
              </Text>
            </View>
            {item.comment ? (
              <Text style={[styles.reviewComment, { color: activeColors.textSecondary }]}>{item.comment}</Text>
            ) : null}
          </View>
        ))}
      </View>
    );
  };

  const renderSavedBookmarks = () => {
    if (savedItems.length === 0) {
      return (
        <View style={[styles.emptyCard, { backgroundColor: subtleSurface, borderColor: cardBorder }]}>
          <Feather name="bookmark" size={32} color={activeColors.textTertiary || '#94A3B8'} />
          <Text style={[styles.emptyTitle, { color: activeColors.text }]}>No saved items yet</Text>
          <Text style={[styles.emptyText, { color: activeColors.textSecondary }]}>
            Bookmark resources, books, hostels, or tech listings to access them quickly.
          </Text>
        </View>
      );
    }

    const handleNavigateSaved = (item) => {
      if (!item.isAvailable) {
        showNotice('Unavailable', 'This item is no longer available.');
        return;
      }
      if (item.module === 'resource') navigation.navigate('ResourceDetail', { id: item._id });
      else if (item.module === 'question') navigation.navigate('QuestionDetail', { id: item._id });
      else if (item.module === 'fyp') navigation.navigate('FYPPostDetail', { id: item._id });
      else if (item.module === 'books') navigation.navigate('BookDetail', { id: item._id });
      else if (item.module === 'tech') navigation.navigate('TechItemDetail', { id: item._id });
      else if (item.module === 'hostels') navigation.navigate('HostelDetail', { id: item._id });
    };

    return (
      <View style={styles.cardList}>
        {savedItems.map((item, index) => {
          const modTheme = MODULE_BADGE_THEMES[item.module] || { badgeBg: '#EFF6FF', badgeText: '#2563EB', icon: 'bookmark' };
          return (
            <TouchableOpacity
              key={item._id || index}
              style={[
                styles.listingCard,
                { backgroundColor: cardBg, borderColor: cardBorder },
                !item.isAvailable && { opacity: 0.6 }
              ]}
              onPress={() => handleNavigateSaved(item)}
              activeOpacity={0.85}
            >
              <View style={styles.cardHeaderRow}>
                <View style={[styles.moduleBadge, { backgroundColor: modTheme.badgeBg }]}>
                  <Feather name={modTheme.icon} size={11} color={modTheme.badgeText} style={{ marginRight: 4 }} />
                  <Text style={[styles.moduleBadgeText, { color: modTheme.badgeText }]}>
                    {item.module?.toUpperCase()}
                  </Text>
                </View>
                <Text style={[styles.cardDate, { color: activeColors.textSecondary }]}>
                  {new Date(item.createdAt).toLocaleDateString()}
                </Text>
              </View>
              <Text style={[styles.cardTitle, { color: activeColors.text, marginTop: 8 }]} numberOfLines={1}>
                {item.title || item.name || 'Saved Item'}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    );
  };

  if (loading && !profile && !authUser) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: pageBg }]} edges={['top']}>
        <View style={{ padding: 20 }}>
          <SkeletonShimmer width={140} height={30} style={{ borderRadius: radii.sm, marginBottom: 16 }} />
          <SkeletonShimmer width="100%" height={240} style={{ borderRadius: 24, marginBottom: 16 }} />
          <SkeletonShimmer width="100%" height={90} style={{ borderRadius: 22, marginBottom: 16 }} />
          <SkeletonShimmer width="100%" height={120} style={{ borderRadius: 20 }} />
        </View>
      </SafeAreaView>
    );
  }

  const communityRating = profile?.communityRating || 0;
  const firstLetter = (profile?.name || authUser?.name || 'N').trim().charAt(0).toUpperCase();

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: pageBg }]} edges={['top']}>
      {/* Top Header matching HomeScreen & ExploreScreen */}
      <View style={styles.topHeader}>
        <View>
          <Text style={[styles.screenTitle, { color: activeColors.text }]}>Profile</Text>
          <Text style={[styles.screenSub, { color: activeColors.textSecondary }]}>
            Your campus identity & activity
          </Text>
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity
            onPress={() => navigation.navigate('EditProfile')}
            style={[styles.iconCircleBtn, { backgroundColor: subtleSurface, borderColor: cardBorder }]}
            activeOpacity={0.8}
          >
            <Feather name="edit-2" size={18} color={activeColors.text} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => navigation.navigate('Settings')}
            style={[styles.iconCircleBtn, { backgroundColor: subtleSurface, borderColor: cardBorder }]}
            activeOpacity={0.8}
          >
            <Feather name="settings" size={18} color={activeColors.text} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        onScroll={handleTabBarScroll}
        scrollEventThrottle={16}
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
            <TouchableOpacity
              onPress={handleAvatarPress}
              activeOpacity={0.85}
              disabled={uploadingAvatar}
              style={[styles.avatarWrapper, { borderColor: isDark ? '#0F172A' : '#FFFFFF', backgroundColor: subtleSurface }]}
            >
              {hasValidAvatar ? (
                <ExpoImage
                  key={resolvedAvatarUrl}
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
              {uploadingAvatar ? (
                <View style={styles.avatarUploadOverlay}>
                  <ActivityIndicator size="small" color="#FFFFFF" />
                </View>
              ) : (
                <View style={[styles.avatarCameraBadge, { backgroundColor: isDark ? activeColors.primary : '#181A1F' }]}>
                  <Feather name="camera" size={12} color="#FFFFFF" />
                </View>
              )}
            </TouchableOpacity>

            <View style={styles.nameRow}>
              <Text style={[styles.userName, { color: activeColors.text }]}>
                {profile?.name || 'NestCU Student'}
              </Text>
              {profile?.verified && (
                <View style={styles.verifiedBadge}>
                  <Feather name="check" size={11} color="#fff" />
                </View>
              )}
              {(profile?.reputationPoints || 0) >= 10 && (
                <View style={styles.topHelperBadge}>
                  <Feather name="award" size={11} color="#D97706" style={{ marginRight: 3 }} />
                  <Text style={styles.topHelperText}>Top Helper</Text>
                </View>
              )}
            </View>

            {/* Campus Email Identity Badge */}
            <View style={[styles.emailBadge, { backgroundColor: subtleSurface, borderColor: cardBorder }]}>
              <Feather name="mail" size={12} color={activeColors.textSecondary} style={{ marginRight: 6 }} />
              <Text style={[styles.emailText, { color: activeColors.textSecondary }]} numberOfLines={1}>
                {profile?.email}
              </Text>
              <View style={styles.verifiedTag}>
                <Text style={styles.verifiedTagText}>Campus ID</Text>
              </View>
            </View>

            <Text style={[styles.userSub, { color: activeColors.textSecondary }]}>
              {profile?.department || 'Student'} · {profile?.yearOfStudy || 'COMSATS Attock'}
            </Text>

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

            {/* Signature Pill Actions */}
            <View style={styles.heroActionsRow}>
              <AnimatedButton
                title="Edit Profile"
                icon="edit-2"
                iconPosition="left"
                variant={isDark ? 'primary' : 'dark'}
                onPress={() => navigation.navigate('EditProfile')}
                style={styles.heroPrimaryBtn}
                textStyle={styles.heroBtnText}
              />
              <TouchableOpacity
                onPress={() => navigation.navigate('Settings')}
                style={[styles.heroSecondaryBtn, { backgroundColor: subtleSurface, borderColor: cardBorder }]}
                activeOpacity={0.8}
              >
                <Feather name="sliders" size={16} color={activeColors.text} style={{ marginRight: 6 }} />
                <Text style={[styles.heroSecondaryBtnText, { color: activeColors.text }]}>Settings</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Profile Completeness Card */}
        {renderCompletenessCard()}

        {/* Stats Card - always render immediately from cached/authStore values */}
        {(stats || profile || authUser || listings.length > 0 || activity.length > 0 || postsCount > 0 || friendsList.length > 0) && (
          <View style={[styles.statsCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
            <View style={styles.statBox}>
              <View style={[styles.statIconCircle, { backgroundColor: isDark ? 'rgba(37, 99, 235, 0.22)' : '#DBEAFE' }]}>
                <Feather name="navigation" size={16} color={colors.primary} />
              </View>
              <CountUpNumber
                targetValue={stats?.ridesCompleted || stats?.rides || 0}
                style={[styles.statNumber, { color: activeColors.text }]}
              />
              <Text style={[styles.statLabel, { color: activeColors.textSecondary }]}>Rides</Text>
            </View>

            <View style={[styles.statDivider, { backgroundColor: cardBorder }]} />

            <View style={styles.statBox}>
              <View style={[styles.statIconCircle, { backgroundColor: isDark ? 'rgba(5, 150, 105, 0.22)' : '#D1FAE5' }]}>
                <Feather name="shopping-bag" size={16} color="#059669" />
              </View>
              <CountUpNumber
                targetValue={stats?.itemsSold || 0}
                style={[styles.statNumber, { color: activeColors.text }]}
              />
              <Text style={[styles.statLabel, { color: activeColors.textSecondary }]}>Sold</Text>
            </View>

            <View style={[styles.statDivider, { backgroundColor: cardBorder }]} />

            <View style={styles.statBox}>
              <View style={[styles.statIconCircle, { backgroundColor: isDark ? 'rgba(124, 58, 237, 0.22)' : '#F3E8FF' }]}>
                <Feather name="layers" size={16} color="#7C3AED" />
              </View>
              <CountUpNumber
                targetValue={Number(
                  stats?.posts ??
                    stats?.postsCount ??
                    stats?.totalPosts ??
                    profile?.postsCount ??
                    (postsCount || listings?.length || activity?.length || 0)
                ) || Math.max(postsCount || 0, listings?.length || 0, activity?.length || 0)}
                style={[styles.statNumber, { color: activeColors.text }]}
              />
              <Text style={[styles.statLabel, { color: activeColors.textSecondary }]}>Posts</Text>
            </View>

            <View style={[styles.statDivider, { backgroundColor: cardBorder }]} />

            <TouchableOpacity
              style={styles.statBox}
              activeOpacity={0.75}
              onPress={() => navigation.navigate('FriendsManager', { initialTab: 'friends' })}
            >
              <View style={[styles.statIconCircle, { backgroundColor: isDark ? 'rgba(37, 99, 235, 0.22)' : '#EFF6FF' }]}>
                <Ionicons name="people" size={16} color={isDark ? '#60A5FA' : '#2563EB'} />
              </View>
              <CountUpNumber
                targetValue={friendsList.length}
                style={[styles.statNumber, { color: activeColors.text }]}
              />
              <Text style={[styles.statLabel, { color: activeColors.textSecondary }]}>Friends</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Facebook (iOS)-style Friends Quick-Access Row */}
        <TouchableOpacity
          activeOpacity={0.85}
          onPress={() =>
            navigation.navigate('FriendsManager', {
              initialTab: pendingFriendReqCount > 0 ? 'requests' : 'friends',
            })
          }
          style={[styles.friendsQuickCard, { backgroundColor: cardBg, borderColor: cardBorder }]}
        >
          <View style={styles.friendsQuickLeft}>
            <View style={[styles.friendsQuickIconCircle, { backgroundColor: isDark ? 'rgba(37, 99, 235, 0.22)' : '#EFF6FF' }]}>
              <Ionicons name="people" size={20} color={isDark ? '#60A5FA' : '#2563EB'} />
            </View>
            <View style={{ flex: 1 }}>
              <View style={styles.friendsQuickTitleRow}>
                <Text style={[styles.friendsQuickTitle, { color: activeColors.text }]}>Friends</Text>
                {pendingFriendReqCount > 0 ? (
                  <View style={styles.pendingFriendsBadge}>
                    <Text style={styles.pendingFriendsBadgeText}>
                      {pendingFriendReqCount} pending
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.friendsQuickSub, { color: activeColors.textSecondary }]}>
                {friendsList.length === 1 ? '1 friend' : `${friendsList.length} friends`} · Tap to manage
              </Text>
            </View>
          </View>

          <View style={styles.friendsQuickRight}>
            {friendsList.length > 0 && (
              <View style={styles.avatarStack}>
                {friendsList.slice(0, 4).map((f, idx) => {
                  const uri = resolveMediaUrl(f.avatarUrl);
                  return (
                    <View
                      key={f._id || idx}
                      style={[
                        styles.stackedAvatarWrap,
                        {
                          marginLeft: idx === 0 ? 0 : -10,
                          borderColor: cardBg,
                          backgroundColor: isDark ? '#1E3A8A' : '#DBEAFE',
                        },
                      ]}
                    >
                      {uri ? (
                        <ExpoImage source={{ uri }} style={styles.stackedAvatarImg} contentFit="cover" />
                      ) : (
                        <Text style={[styles.stackedAvatarLetter, { color: isDark ? '#93C5FD' : '#1D4ED8' }]}>
                          {(f.name || 'S').charAt(0).toUpperCase()}
                        </Text>
                      )}
                    </View>
                  );
                })}
              </View>
            )}
            <Feather name="chevron-right" size={18} color={activeColors.textSecondary} />
          </View>
        </TouchableOpacity>

        {/* FilterChip Tabs matching HomeScreen & ExploreScreen */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsScroll}
        >
          {PROFILE_TABS.map((tab) => (
            <FilterChip
              key={tab.key}
              label={tab.label}
              selected={activeTab === tab.key}
              onPress={() => setActiveTab(tab.key)}
            />
          ))}
        </ScrollView>

        {/* Active Tab View */}
        <View style={styles.tabContentContainer}>
          {loadingDetails &&
            ((activeTab === 'activity' && activity.length === 0) ||
              (activeTab === 'listings' && listings.length === 0) ||
              (activeTab === 'reviews' && reviews.length === 0) ||
              (activeTab === 'saved' && savedItems.length === 0)) ? (
            <View style={{ paddingVertical: 28, alignItems: 'center' }}>
              <ActivityIndicator size="small" color={activeColors.primary} />
            </View>
          ) : (
            <>
              {activeTab === 'activity' && renderActivityTimeline()}
              {activeTab === 'listings' && renderListingsGrid()}
              {activeTab === 'reviews' && renderReviewsTab()}
              {activeTab === 'saved' && renderSavedBookmarks()}
            </>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 12,
  },
  screenTitle: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  screenSub: {
    fontSize: 13,
    fontWeight: '500',
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconCircleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 110,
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
    marginTop: -46,
    marginBottom: 10,
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 4,
  },
  avatar: {
    width: '100%',
    height: '100%',
    borderRadius: 42,
  },
  avatarFallback: {
    width: '100%',
    height: '100%',
    borderRadius: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarFallbackLetter: {
    fontSize: 32,
    fontWeight: '800',
  },
  avatarCameraBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarUploadOverlay: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 42,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  userName: {
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  verifiedBadge: {
    backgroundColor: colors.success || '#10B981',
    width: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
  },
  topHelperBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.full,
  },
  topHelperText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#D97706',
  },
  emailBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
    borderWidth: 1,
    marginTop: 8,
    maxWidth: '100%',
  },
  emailText: {
    fontSize: 12,
    fontWeight: '600',
    flexShrink: 1,
  },
  verifiedTag: {
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.full,
    marginLeft: 8,
  },
  verifiedTagText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#1D4ED8',
  },
  userSub: {
    fontSize: 13,
    fontWeight: '500',
    marginTop: 6,
  },
  ratingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  ratingValue: {
    fontSize: 13,
    fontWeight: '800',
    marginRight: 6,
  },
  starsWrapper: {
    flexDirection: 'row',
    marginRight: 6,
  },
  reviewsCount: {
    fontSize: 12,
    fontWeight: '500',
  },
  heroActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 16,
    width: '100%',
  },
  heroPrimaryBtn: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  heroBtnText: {
    fontSize: 14,
  },
  heroSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 44,
    paddingHorizontal: 18,
    borderRadius: radii.full,
    borderWidth: 1.5,
  },
  heroSecondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  completenessCard: {
    padding: 16,
    borderRadius: 20,
    borderWidth: 1.5,
    marginBottom: 16,
  },
  completenessHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  completenessTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  smallIconBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  completenessTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  checklistRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  checkItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  checkText: {
    fontSize: 12,
    color: '#64748B',
    marginLeft: 5,
    fontWeight: '500',
  },
  checkTextDone: {
    color: '#059669',
    fontWeight: '700',
  },
  completeActionBtn: {
    minHeight: 42,
    paddingVertical: 10,
  },
  completeActionText: {
    fontSize: 13,
  },
  statsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 12,
    borderRadius: 22,
    borderWidth: 1.5,
    marginBottom: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 1,
  },
  statBox: {
    flex: 1,
    alignItems: 'center',
  },
  statIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  statDivider: {
    width: 1,
    height: 44,
  },
  statNumber: {
    fontSize: 19,
    fontWeight: '800',
  },
  statLabel: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  friendsQuickCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 20,
    borderWidth: 1.5,
    marginBottom: 18,
    gap: 10,
  },
  friendsQuickLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  friendsQuickIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  friendsQuickTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  friendsQuickTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  pendingFriendsBadge: {
    backgroundColor: '#EF4444',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  pendingFriendsBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '800',
  },
  friendsQuickSub: {
    fontSize: 12,
    fontWeight: '500',
    marginTop: 2,
  },
  friendsQuickRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  avatarStack: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  stackedAvatarWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  stackedAvatarImg: {
    width: '100%',
    height: '100%',
  },
  stackedAvatarLetter: {
    fontSize: 11,
    fontWeight: '800',
  },
  tabsScroll: {
    paddingBottom: 14,
  },
  tabContentContainer: {
    paddingTop: 2,
  },
  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    borderRadius: 20,
    borderWidth: 1.5,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginTop: 10,
  },
  emptyText: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
  },
  cardList: {
    gap: 12,
  },
  activityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 20,
    borderWidth: 1.5,
  },
  timelineIconWrapper: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  timelineContent: {
    flex: 1,
  },
  timelineText: {
    fontSize: 14,
    fontWeight: '600',
  },
  timelineDate: {
    fontSize: 11,
    marginTop: 3,
  },
  listingCard: {
    padding: 16,
    borderRadius: 20,
    borderWidth: 1.5,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    flex: 1,
    marginRight: 10,
  },
  moduleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  moduleBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  cardBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
  },
  cardBottomRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  listingDeleteBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  priceBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.full,
  },
  priceText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  cardDate: {
    fontSize: 11,
    fontWeight: '500',
  },
  reviewCard: {
    padding: 16,
    borderRadius: 20,
    borderWidth: 1.5,
  },
  reviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  reviewAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    marginRight: 10,
  },
  reviewAvatarFallback: {
    width: 36,
    height: 36,
    borderRadius: 18,
    marginRight: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewAvatarLetter: {
    fontSize: 14,
    fontWeight: '800',
    color: '#2563EB',
  },
  reviewAuthor: {
    fontSize: 14,
    fontWeight: '700',
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  moduleTag: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.full,
    marginLeft: 6,
  },
  moduleTagText: {
    fontSize: 9,
    color: '#64748B',
    textTransform: 'uppercase',
    fontWeight: '700',
  },
  reviewDate: {
    fontSize: 11,
    fontWeight: '500',
  },
  reviewComment: {
    fontSize: 13,
    lineHeight: 18,
    marginTop: 6,
  },
});
