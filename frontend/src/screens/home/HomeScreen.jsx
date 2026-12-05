import React, { useState, useEffect, useRef } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  TextInput, 
  ScrollView, 
  RefreshControl, 
  TouchableOpacity, 
  Dimensions, 
  FlatList,
  Modal,
  Image,
  ActivityIndicator
} from 'react-native';
import Animated, { 
  useSharedValue, 
  FadeInRight
} from 'react-native-reanimated';
import { Feather, Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { colors, spacing } from '../../theme';
import { useTheme } from '../../context/ThemeContext';
import { useAuthStore } from '../../store/authStore';
import { useSocket } from '../../context/SocketContext';
import { useTabBarScroll } from '../../context/TabBarScrollContext';
import api, { resolveMediaUrl } from '../../utils/api';
import { fetchWithCache } from '../../utils/queryCache';
import SkeletonShimmer from '../../components/animated/SkeletonShimmer';
import GlassCard from '../../components/glass/GlassCard';
import FilterChip from '../../components/animated/FilterChip';
import AnimatedButton from '../../components/animated/AnimatedButton';
import PillSearchBar from '../../components/common/PillSearchBar';
import ShowcaseCard from '../../components/common/ShowcaseCard';
import NotificationBell from '../../components/common/NotificationBell';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export default function HomeScreen({ navigation }) {
  const isFocused = useIsFocused();
  const { user } = useAuthStore();
  const { isDark, colors: themeColors } = useTheme();
  const { on, off } = useSocket();
  const { handleTabBarScroll } = useTabBarScroll();
  const [refreshing, setRefreshing] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const [recentListings, setRecentListings] = useState([]);
  const [loadingListings, setLoadingListings] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState('Most Viewed');
  const [savedItemIds, setSavedItemIds] = useState(new Set());
  const [avatarError, setAvatarError] = useState(false);
  const [pendingFriendRequestsCount, setPendingFriendRequestsCount] = useState(0);
  const searchDebounceTimeout = useRef(null);

  useEffect(() => {
    setAvatarError(false);
  }, [user?.avatarUrl]);

  const scrollY = useSharedValue(0);

  const fetchHomeData = async () => {
    try {
      await fetchWithCache(
        'home:recent-listings',
        async () => {
          const response = await api.get('/home/recent-listings');
          return response.data.listings || [];
        },
        {
          onData: (listings) => {
            setRecentListings(Array.isArray(listings) ? listings : []);
            setLoadingListings(false);
          },
        }
      );
    } catch (e) {
      if (e?.response?.status !== 401) {
        console.warn('Home listings fetch error:', e?.message || e);
      }
    } finally {
      setLoadingListings(false);
    }
  };

  const fetchPendingFriendRequests = async () => {
    try {
      const res = await api.get('/friends');
      const incoming = Array.isArray(res.data?.incomingRequests) ? res.data.incomingRequests : [];
      setPendingFriendRequestsCount(incoming.length);
    } catch {
      // Non-blocking friend badge check
    }
  };

  useEffect(() => {
    fetchHomeData();
    fetchPendingFriendRequests();
  }, []);

  useEffect(() => {
    if (isFocused) {
      fetchPendingFriendRequests();
    }
  }, [isFocused]);

  useEffect(() => {
    const syncReqBadge = () => fetchPendingFriendRequests();
    on('friend:request', syncReqBadge);
    on('friend:accepted', syncReqBadge);
    return () => {
      off('friend:request', syncReqBadge);
      off('friend:accepted', syncReqBadge);
    };
  }, [on, off]);

  const handleRefresh = async () => {
    setAvatarError(false);
    setRefreshing(true);
    await Promise.all([fetchHomeData(), fetchPendingFriendRequests()]);
    setRefreshing(false);
  };

  const handleToggleSave = (id) => {
    setSavedItemIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  // Search logic
  const handleSearch = (text) => {
    setSearchQuery(text);
    if (searchDebounceTimeout.current) {
      clearTimeout(searchDebounceTimeout.current);
    }

    if (!text.trim()) {
      setSearchResults(null);
      return;
    }

    searchDebounceTimeout.current = setTimeout(async () => {
      try {
        const response = await api.get(`/home/search?q=${encodeURIComponent(text)}`);
        setSearchResults(response.data);
      } catch (err) {
        if (err?.response?.status !== 401) {
          console.warn('Home search error:', err?.message || err);
        }
      }
    }, 300);
  };

  const clearSearch = () => {
    setSearchQuery('');
    setSearchResults(null);
  };

  const handleScroll = (event) => {
    scrollY.value = event.nativeEvent.contentOffset.y;
    handleTabBarScroll(event);
  };

  const firstName = user?.name ? user.name.split(' ')[0] : 'Student';

  // Category filter tabs
  const categories = ['Most Viewed', 'Nearby', 'Rides', 'Hostels', 'Books', 'Tech'];

  // Filtered popular showcase items
  const getFilteredShowcaseItems = () => {
    if (recentListings.length === 0) {
      return [];
    }

    if (selectedCategory === 'Most Viewed' || selectedCategory === 'Nearby') {
      return recentListings.map(item => ({
        ...item,
        title: item.title || item.name || 'Campus Listing',
        subtitle: item.subtitle || item.from?.address || item.author || 'COMSATS Attock',
        location: item.location || item.from?.address || item.city || 'COMSATS Attock',
        price: item.price !== undefined ? item.price : (item.exchangeOnly ? 'Exchange' : 0),
        rating: 4.9,
        tag: item.tag || (item.type ? item.type.charAt(0).toUpperCase() + item.type.slice(1) : 'Listing'),
        imageUrl: item.imageUrl || item.coverPhoto || item.photos?.[0] || null
      }));
    }

    const typeMap = {
      'Rides': 'ride',
      'Hostels': 'hostel',
      'Books': 'book',
      'Tech': 'tech'
    };
    const targetType = typeMap[selectedCategory];
    return recentListings
      .filter(item => item.type === targetType)
      .map(item => ({
        ...item,
        title: item.title || item.name || 'Campus Listing',
        subtitle: item.subtitle || item.from?.address || item.author || 'COMSATS Attock',
        location: item.location || item.from?.address || item.city || 'COMSATS Attock',
        price: item.price !== undefined ? item.price : (item.exchangeOnly ? 'Exchange' : 0),
        rating: 4.9,
        tag: item.tag || (item.type ? item.type.charAt(0).toUpperCase() + item.type.slice(1) : 'Listing'),
        imageUrl: item.imageUrl || item.coverPhoto || item.photos?.[0] || null
      }));
  };

  const showcaseItems = getFilteredShowcaseItems();

  return (
    <View style={[styles.container, { backgroundColor: themeColors.background }]}>
      {/* Top Header - Matching "Hi, David 👋 / Explore the world" with circular avatar */}
      <View style={[styles.header, { backgroundColor: themeColors.background }]}>
        <View style={styles.headerLeft}>
          <View style={styles.greetingRow}>
            <Text style={[styles.greetingName, { color: themeColors.text }]}>Hi, {firstName}</Text>
            <Text style={styles.waveEmoji}>👋</Text>
          </View>
          <Text style={[styles.greetingSub, { color: themeColors.textSecondary }]}>Explore the campus</Text>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <NotificationBell style={{ marginRight: 8 }} />
          <TouchableOpacity 
            style={styles.avatarButton} 
            activeOpacity={0.85}
            onPress={() => navigation.navigate('Profile')}
          >
            {resolveMediaUrl(user?.avatarUrl) && !avatarError ? (
              <Image
                source={{ uri: resolveMediaUrl(user?.avatarUrl) }}
                style={[styles.avatarImage, { borderColor: themeColors.border }]}
                onError={() => setAvatarError(true)}
              />
            ) : (
              <View style={[styles.avatarPlaceholder, { backgroundColor: themeColors.surfaceAlt, borderColor: themeColors.border }]}>
                <Text style={[styles.avatarLetter, { color: themeColors.text }]}>{firstName.charAt(0).toUpperCase()}</Text>
              </View>
            )}
            <View style={[styles.onlineDot, { borderColor: themeColors.background }]} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContainer}
        showsVerticalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={themeColors.text} />
        }
      >
        {/* Pill Search Bar with Inline Filter Button */}
        <View style={styles.searchSection}>
          <PillSearchBar
            value={searchQuery}
            onChangeText={handleSearch}
            onFilterPress={() => setShowCommandPalette(true)}
            placeholder="Search places, rides, books..."
          />
        </View>

        {/* Section: Popular Places / Listings */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionTitle, { color: themeColors.text }]}>Popular places</Text>
          <TouchableOpacity onPress={() => setShowCommandPalette(true)}>
            <Text style={[styles.viewAllText, { color: themeColors.textSecondary }]}>View all</Text>
          </TouchableOpacity>
        </View>

        {/* Segmented Pill Category Filter Chips */}
        <ScrollView 
          horizontal 
          showsHorizontalScrollIndicator={false} 
          contentContainerStyle={styles.categoriesScroll}
        >
          {categories.map(cat => (
            <FilterChip
              key={cat}
              label={cat}
              selected={selectedCategory === cat}
              onPress={() => setSelectedCategory(cat)}
            />
          ))}
        </ScrollView>

        {/* Horizontal Showcase Cards Carousel (Mount Fuji & Andes Style) */}
        {loadingListings ? (
          <View style={styles.skeletonCarousel}>
            <SkeletonShimmer width={240} height={300} style={{ borderRadius: 24 }} />
            <SkeletonShimmer width={240} height={300} style={{ borderRadius: 24 }} />
          </View>
        ) : showcaseItems.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: themeColors.card, borderWidth: 1, borderColor: themeColors.border }]}>
            <Text style={[styles.emptyText, { color: themeColors.textSecondary }]}>No listings found in {selectedCategory}.</Text>
          </View>
        ) : (
          <FlatList
            data={showcaseItems}
            keyExtractor={(item) => item._id}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.showcaseCarousel}
            renderItem={({ item, index }) => (
              <Animated.View entering={FadeInRight.delay(index * 60).springify()}>
                <ShowcaseCard
                  title={item.title}
                  subtitle={item.subtitle}
                  location={item.location}
                  imageUrl={item.imageUrl}
                  rating={item.rating}
                  price={item.price}
                  tag={item.tag}
                  isSaved={savedItemIds.has(item._id)}
                  onSavePress={() => handleToggleSave(item._id)}
                  onPress={() => {
                    if (item.type === 'book') navigation.navigate('BookDetail', { id: item._id });
                    else if (item.type === 'hostel') navigation.navigate('HostelDetail', { id: item._id });
                    else if (item.type === 'ride') navigation.navigate('RideDetail', { id: item._id });
                    else if (item.type === 'tech') navigation.navigate('TechItemDetail', { id: item._id });
                    else navigation.navigate('BookMarketplace');
                  }}
                  style={{ marginRight: 16 }}
                />
              </Animated.View>
            )}
          />
        )}

        {/* Prominent People / Campus Peers Card directly above Campus Services */}
        <View style={styles.peopleModuleSection}>
          <TouchableOpacity
            activeOpacity={0.85}
            style={[styles.peopleModuleCard, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}
            onPress={() =>
              navigation.navigate('PeopleDirectory', {
                initialTab: pendingFriendRequestsCount > 0 ? 'requests' : 'find',
              })
            }
          >
            <View style={[styles.peopleIconCircle, { backgroundColor: isDark ? 'rgba(37, 99, 235, 0.2)' : '#EEF2FF' }]}>
              <Ionicons name="people" size={24} color={isDark ? '#60A5FA' : '#2563EB'} />
            </View>
            <View style={styles.peopleTextCol}>
              <View style={styles.peopleTopRow}>
                <Text style={[styles.peopleTitle, { color: themeColors.text }]}>People</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {pendingFriendRequestsCount > 0 ? (
                    <View style={styles.peopleReqBadge}>
                      <Text style={styles.peopleReqBadgeText}>
                        {pendingFriendRequestsCount} new {pendingFriendRequestsCount === 1 ? 'request' : 'requests'}
                      </Text>
                    </View>
                  ) : null}
                  <View style={[styles.peoplePillTag, { backgroundColor: isDark ? 'rgba(99, 102, 241, 0.22)' : '#EEF2FF' }]}>
                    <Text style={[styles.peoplePillTagText, { color: isDark ? '#A5B4FC' : '#4338CA' }]}>CAMPUS PEERS</Text>
                  </View>
                </View>
              </View>
              <Text style={[styles.peopleTagline, { color: isDark ? '#60A5FA' : '#2563EB' }]}>Wanna connect with your friends?</Text>
              <Text style={[styles.peopleSubtitle, { color: themeColors.textSecondary }]}>
                Browse all registered COMSATS students, search by roll number, and send friend requests
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={themeColors.textSecondary} />
          </TouchableOpacity>
        </View>

        {/* Quick Hub Hub Navigation Grid with Dark Action Buttons */}
        <View style={styles.hubSection}>
          <Text style={[styles.sectionTitle, { color: themeColors.text }]}>Campus Services</Text>

          <View style={styles.hubGrid}>
            {/* Rides Hub Card */}
            <View style={[styles.hubCard, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
              <View style={styles.hubHeader}>
                <View style={[styles.hubIconBadge, { backgroundColor: isDark ? 'rgba(37, 99, 235, 0.2)' : '#DBEAFE' }]}>
                  <Feather name="navigation" size={20} color={isDark ? '#60A5FA' : colors.primary} />
                </View>
                <Text style={[styles.hubCardTag, { color: themeColors.textSecondary }]}>Daily Commute</Text>
              </View>
              <Text style={[styles.hubCardTitle, { color: themeColors.text }]}>Campus Rides</Text>
              <Text style={[styles.hubCardSub, { color: themeColors.textSecondary }]}>Find student carpools or offer empty seats on your route</Text>
              <AnimatedButton
                title="Book Ride"
                icon="arrow-right"
                variant={isDark ? 'primary' : 'dark'}
                onPress={() => navigation.navigate('RidesHome')}
                style={{ marginTop: spacing.md }}
              />
            </View>

            {/* Hostels Hub Card */}
            <View style={[styles.hubCard, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
              <View style={styles.hubHeader}>
                <View style={[styles.hubIconBadge, { backgroundColor: isDark ? 'rgba(147, 51, 234, 0.2)' : '#F3E8FF' }]}>
                  <Feather name="home" size={20} color={isDark ? '#C084FC' : '#9333EA'} />
                </View>
                <Text style={[styles.hubCardTag, { color: themeColors.textSecondary }]}>Verified Rooms</Text>
              </View>
              <Text style={[styles.hubCardTitle, { color: themeColors.text }]}>Student Hostels</Text>
              <Text style={[styles.hubCardSub, { color: themeColors.textSecondary }]}>Compare verified hostels and schedule physical visits</Text>
              <AnimatedButton
                title="Find Hostel"
                icon="arrow-right"
                variant={isDark ? 'primary' : 'dark'}
                onPress={() => navigation.navigate('HostelList')}
                style={{ marginTop: spacing.md }}
              />
            </View>

            {/* Books & Tech Cards in 2 columns */}
            <View style={styles.miniHubRow}>
              <TouchableOpacity 
                style={[styles.miniHubCard, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}
                activeOpacity={0.88}
                onPress={() => navigation.navigate('BookMarketplace')}
              >
                <View style={[styles.hubIconBadge, { backgroundColor: isDark ? 'rgba(217, 119, 6, 0.22)' : '#FEF3C7' }]}>
                  <Feather name="book-open" size={18} color={isDark ? '#FBBF24' : '#D97706'} />
                </View>
                <Text style={[styles.miniHubTitle, { color: themeColors.text }]}>Books Market</Text>
                <Text style={[styles.miniHubSub, { color: themeColors.textSecondary }]}>Buy, sell or trade course sets</Text>
              </TouchableOpacity>

              <TouchableOpacity 
                style={[styles.miniHubCard, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}
                activeOpacity={0.88}
                onPress={() => navigation.navigate('TechMarketplace')}
              >
                <View style={[styles.hubIconBadge, { backgroundColor: isDark ? 'rgba(5, 150, 105, 0.22)' : '#D1FAE5' }]}>
                  <Feather name="cpu" size={18} color={isDark ? '#34D399' : '#059669'} />
                </View>
                <Text style={[styles.miniHubTitle, { color: themeColors.text }]}>Tech Resale</Text>
                <Text style={[styles.miniHubSub, { color: themeColors.textSecondary }]}>Laptops, calculators & gear</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </ScrollView>

      {/* ⌘K Command Palette Overlay Modal */}
      <Modal
        visible={showCommandPalette}
        animationType="fade"
        transparent
        onRequestClose={() => setShowCommandPalette(false)}
      >
        <View style={styles.cmdOverlay}>
          <GlassCard style={[styles.cmdCard, { backgroundColor: themeColors.card }]}>
            <View style={[styles.cmdHeader, { borderBottomColor: themeColors.border }]}>
              <Feather name="search" size={20} color={themeColors.text} style={{ marginRight: 10 }} />
              <TextInput
                style={[styles.cmdInput, { color: themeColors.text }]}
                placeholder="Type to search NestCU campus..."
                placeholderTextColor={themeColors.textSecondary}
                value={searchQuery}
                onChangeText={handleSearch}
                autoFocus
              />
              <TouchableOpacity onPress={() => setShowCommandPalette(false)}>
                <Feather name="x" size={20} color={themeColors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.cmdResultsScroll}>
              {!searchQuery ? (
                <View style={{ gap: spacing.sm }}>
                  <Text style={[styles.cmdSectionHeader, { color: themeColors.textSecondary }]}>Quick Navigation</Text>
                  {[
                    { label: 'Campus Rides Hub', screen: 'RidesHome', icon: 'navigation' },
                    { label: 'Verified Student Hostels', screen: 'HostelList', icon: 'home' },
                    { label: 'Books & Bundles Marketplace', screen: 'BookMarketplace', icon: 'book' },
                    { label: 'Tech & Gadgets Resale', screen: 'TechMarketplace', icon: 'cpu' },
                    { label: 'Find Peers & Roll No. Directory', screen: 'PeopleDirectory', icon: 'users' },
                    { label: 'FYP & Study Groups Hub', screen: 'AcademicHub', icon: 'award' },
                  ].map((shortcut) => (
                    <TouchableOpacity
                      key={shortcut.screen}
                      style={[styles.shortcutRow, { borderBottomColor: themeColors.border }]}
                      onPress={() => {
                        setShowCommandPalette(false);
                        navigation.navigate(shortcut.screen);
                      }}
                    >
                      <Feather name={shortcut.icon} size={16} color={themeColors.text} style={{ marginRight: 12 }} />
                      <Text style={[styles.shortcutText, { color: themeColors.text }]}>{shortcut.label}</Text>
                      <Feather name="arrow-right" size={16} color={themeColors.textSecondary} />
                    </TouchableOpacity>
                  ))}
                </View>
              ) : searchResults ? (
                Object.keys(searchResults).map((module) => {
                  const items = searchResults[module];
                  if (!items || items.length === 0) return null;

                  const getModuleDetails = () => {
                    switch (module) {
                      case 'rides': return { icon: 'navigation', title: 'Rides', label: (i) => `${i.from?.address || i.from} -> ${i.to?.address || i.to}`, screen: 'RideDetail' };
                      case 'hostels': return { icon: 'home', title: 'Hostels', label: (i) => i.name, screen: 'HostelDetail' };
                      case 'books': return { icon: 'book', title: 'Books', label: (i) => i.title, screen: 'BookDetail' };
                      case 'tech': return { icon: 'cpu', title: 'Tech', label: (i) => i.name, screen: 'TechItemDetail' };
                    }
                  };

                  const details = getModuleDetails();

                  return (
                    <View key={module} style={{ marginBottom: spacing.base }}>
                      <Text style={[styles.cmdSectionHeader, { color: themeColors.textSecondary }]}>{details.title}</Text>
                      {items.map((item) => (
                        <TouchableOpacity
                          key={item._id}
                          style={styles.searchResultItem}
                          onPress={() => {
                            setShowCommandPalette(false);
                            clearSearch();
                            navigation.navigate(details.screen, { id: item._id });
                          }}
                        >
                          <Feather name={details.icon} size={16} color={themeColors.text} style={{ marginRight: 10 }} />
                          <Text style={[styles.searchResultLabel, { color: themeColors.text }]}>{details.label(item)}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  );
                })
              ) : (
                <ActivityIndicator size="small" color={themeColors.primary} style={{ marginVertical: 20 }} />
              )}
            </ScrollView>
          </GlassCard>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 54,
    paddingBottom: 16,
    backgroundColor: '#FFFFFF',
  },
  headerLeft: {
    gap: 2,
  },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  greetingName: {
    fontSize: 24,
    fontWeight: '800',
    color: '#181A1F',
    letterSpacing: -0.5,
  },
  waveEmoji: {
    fontSize: 22,
  },
  greetingSub: {
    fontSize: 14,
    color: '#94A3B8',
    fontWeight: '500',
  },
  avatarButton: {
    position: 'relative',
  },
  avatarImage: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: '#E2E8F0',
  },
  avatarPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#E2E8F0',
  },
  avatarLetter: {
    fontSize: 18,
    fontWeight: '800',
    color: '#181A1F',
  },
  onlineDot: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#10B981',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  scrollContainer: {
    paddingBottom: 118,
  },
  searchSection: {
    paddingHorizontal: 20,
    marginTop: 8,
    marginBottom: 20,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginBottom: 14,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#181A1F',
    letterSpacing: -0.3,
  },
  viewAllText: {
    fontSize: 13,
    color: '#94A3B8',
    fontWeight: '600',
  },
  categoriesScroll: {
    paddingHorizontal: 20,
    paddingBottom: 16,
  },
  showcaseCarousel: {
    paddingHorizontal: 20,
    paddingBottom: 10,
  },
  skeletonCarousel: {
    flexDirection: 'row',
    gap: 16,
    paddingHorizontal: 20,
  },
  emptyCard: {
    marginHorizontal: 20,
    padding: 24,
    backgroundColor: '#F8FAFC',
    borderRadius: 20,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 13,
    color: '#94A3B8',
  },
  peopleModuleSection: {
    marginTop: 22,
    paddingHorizontal: 20,
  },
  peopleModuleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 2,
    gap: 14,
  },
  peopleIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  peopleTextCol: {
    flex: 1,
  },
  peopleTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  peopleTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  peoplePillTag: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 9999,
  },
  peoplePillTagText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#4338CA',
    letterSpacing: 0.5,
  },
  peopleReqBadge: {
    backgroundColor: '#EF4444',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 9999,
  },
  peopleReqBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  peopleTagline: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#2563EB',
    marginTop: 2,
  },
  peopleSubtitle: {
    fontSize: 12.5,
    color: '#64748B',
    lineHeight: 17,
    marginTop: 3,
  },
  hubSection: {
    marginTop: 24,
    paddingHorizontal: 20,
  },
  hubGrid: {
    marginTop: 14,
    gap: 14,
  },
  hubCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 20,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  hubHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  hubIconBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hubCardTag: {
    fontSize: 11,
    fontWeight: '700',
    color: '#94A3B8',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  hubCardTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#181A1F',
    marginBottom: 4,
  },
  hubCardSub: {
    fontSize: 13,
    color: '#64748B',
    lineHeight: 18,
  },
  miniHubRow: {
    flexDirection: 'row',
    gap: 12,
  },
  miniHubCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
    gap: 6,
  },
  miniHubTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#181A1F',
    marginTop: 4,
  },
  miniHubSub: {
    fontSize: 11,
    color: '#64748B',
    lineHeight: 14,
  },
  cmdOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    padding: 20,
    justifyContent: 'center',
  },
  cmdCard: {
    borderRadius: 24,
    padding: 18,
    maxHeight: '80%',
    backgroundColor: '#FFFFFF',
  },
  cmdHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  cmdInput: {
    flex: 1,
    fontSize: 15,
    color: '#181A1F',
    fontWeight: '600',
  },
  cmdResultsScroll: {
    marginTop: 14,
  },
  cmdSectionHeader: {
    fontSize: 11,
    fontWeight: '800',
    color: '#94A3B8',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  shortcutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 0.5,
    borderBottomColor: '#F1F5F9',
  },
  shortcutText: {
    flex: 1,
    fontSize: 14,
    color: '#181A1F',
    fontWeight: '600',
  },
  searchResultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
  searchResultLabel: {
    fontSize: 14,
    color: '#181A1F',
    fontWeight: '500',
  },
});
