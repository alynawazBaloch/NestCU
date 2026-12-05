import React, { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  Alert,
  TextInput,
  ActivityIndicator,
  Dimensions
} from 'react-native';
import { Feather, Ionicons } from '@expo/vector-icons';
import { radii } from '../../theme';
import api from '../../utils/api';
import SkeletonShimmer from '../../components/animated/SkeletonShimmer';
import AnimatedButton from '../../components/animated/AnimatedButton';
import BottomSheet from '../../components/animated/BottomSheet';
import Toast from '../../components/animated/Toast';
import BookCoverPlaceholder from '../../components/books/BookCoverPlaceholder';
import { useAuthStore } from '../../store/authStore';
import { invalidateCache } from '../../utils/queryCache';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const CONDITION_COLORS = {
  'Like New': { text: '#059669', bg: '#D1FAE5', border: '#10B981' },
  'Good': { text: '#2563EB', bg: '#DBEAFE', border: '#3B82F6' },
  'Fair': { text: '#D97706', bg: '#FEF3C7', border: '#F59E0B' },
  'Poor': { text: '#DC2626', bg: '#FEE2E2', border: '#EF4444' }
};

export default function BookDetailScreen({ route, navigation }) {
  const id = route?.params?.id;
  const currentUser = useAuthStore(state => state.user);
  const fetchMe = useAuthStore(state => state.fetchMe);
  const toastRef = useRef(null);
  const exchangeSheetRef = useRef(null);

  const [book, setBook] = useState(null);
  const [sellerStats, setSellerStats] = useState(null);
  const [fairPriceStats, setFairPriceStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [deleting, setDeleting] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [activeTab, setActiveTab] = useState('Overview'); // 'Overview' | 'Details'

  // Propose Exchange State
  const [myBooks, setMyBooks] = useState([]);
  const [selectedTradeBookId, setSelectedTradeBookId] = useState(null);
  const [exchangeNote, setExchangeNote] = useState('');
  const [submittingExchange, setSubmittingExchange] = useState(false);
  const [loadingMyBooks, setLoadingMyBooks] = useState(false);

  const fetchBookDetail = async () => {
    setLoading(true);
    try {
      const response = await api.get(`/books/${id}`);
      setBook(response.data.book);
      setSellerStats(response.data.sellerStats);
      setFairPriceStats(response.data.fairPriceStats);

      const savedRes = await api.get('/books/saved');
      const isBookSaved = (savedRes.data.savedBooks || []).some(b => b._id === id);
      setIsSaved(isBookSaved);
    } catch (e) {
      console.error(e);
      toastRef.current?.show('Failed to fetch details', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBookDetail();
  }, [id]);

  const handleToggleSave = async () => {
    try {
      const res = await api.post(`/books/${id}/save`);
      setIsSaved(res.data.isSaved);
      toastRef.current?.show(res.data.message, 'success');
    } catch (err) {
      toastRef.current?.show('Failed to update wishlist', 'error');
    }
  };

  const handleOpenExchangeSheet = async () => {
    if (!currentUser) return;
    exchangeSheetRef.current?.show();
    setLoadingMyBooks(true);
    try {
      const res = await api.get(`/books?seller=${currentUser._id}&status=available`);
      setMyBooks(res.data.books || []);
      if (res.data.books && res.data.books.length > 0) {
        setSelectedTradeBookId(res.data.books[0]._id);
      }
    } catch (e) {
      console.error('Failed to load user books:', e);
    } finally {
      setLoadingMyBooks(false);
    }
  };

  const handleSubmitExchangeProposal = async () => {
    setSubmittingExchange(true);
    try {
      const res = await api.post(`/books/${id}/exchange-proposal`, {
        proposedBookId: selectedTradeBookId || undefined,
        note: exchangeNote.trim() || undefined
      });

      exchangeSheetRef.current?.hide();
      toastRef.current?.show('Exchange proposal sent! Opening chat...', 'success');

      setTimeout(() => {
        navigation.navigate('Chat', {
          conversationId: res.data.conversationId,
          recipientId: res.data.recipientId,
          recipientName: res.data.recipientName,
          context: {
            module: 'book',
            refId: book._id,
            subject: `Exchange: ${book.title}`
          }
        });
      }, 1000);
    } catch (err) {
      const msg = err.response?.data?.error || 'Failed to submit proposal';
      toastRef.current?.show(msg, 'error');
    } finally {
      setSubmittingExchange(false);
    }
  };

  const ownerId = book?.seller?._id || book?.seller || book?.user?._id || book?.user;
  const currentUserId = currentUser?._id || currentUser?.id;
  const isOwner = Boolean(currentUserId && ownerId && String(currentUserId) === String(ownerId));

  const handleDirectChat = async () => {
    if (isOwner || !ownerId) return;
    try {
      const res = await api.post('/conversations', {
        recipientId: ownerId,
        contextType: 'book',
        contextTitle: book.title,
        context: {
          module: 'book',
          refId: book._id,
          subject: book.title
        }
      });
      navigation.navigate('Chat', {
        conversationId: res.data.conversation._id,
        conversation: res.data.conversation,
        recipientId: ownerId,
        recipientName: book.seller?.name || 'Seller',
        context: {
          module: 'book',
          refId: book._id,
          subject: book.title
        }
      });
    } catch (err) {
      console.error('Failed to initiate chat:', err);
      Alert.alert('Error', 'Failed to start chat with seller.');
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
              await api.delete(`/books/${id}`);
              invalidateCache('book');
              invalidateCache('profile:');
              invalidateCache('home:');
              const prevUser = useAuthStore.getState().user;
              if (prevUser && typeof prevUser.postsCount === 'number') {
                useAuthStore.getState().updateUser({ postsCount: Math.max(0, prevUser.postsCount - 1) });
              }
              fetchMe().catch(() => {});
              toastRef.current?.show('Book listing deleted', 'success');
              setTimeout(handleBack, 350);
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
    Alert.alert('Report Item', 'Submit report to administrators for review?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Report', onPress: () => toastRef.current?.show('Listing reported to admins', 'success') }
    ]);
  };

  const handleBack = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate('BookMarketplace');
    }
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <View style={styles.loadingHeader}>
          <TouchableOpacity onPress={handleBack} style={styles.circleBtn} hitSlop={10}>
            <Feather name="arrow-left" size={20} color="#181A1F" />
          </TouchableOpacity>
        </View>
        <View style={{ padding: 20, gap: 16 }}>
          <SkeletonShimmer height={260} style={{ borderRadius: 28 }} />
          <SkeletonShimmer height={80} style={{ borderRadius: 20 }} />
          <SkeletonShimmer height={120} style={{ borderRadius: 20 }} />
        </View>
      </View>
    );
  }

  if (!book) {
    return (
      <View style={styles.container}>
        <View style={styles.loadingHeader}>
          <TouchableOpacity onPress={handleBack} style={styles.circleBtn} hitSlop={10}>
            <Feather name="arrow-left" size={20} color="#181A1F" />
          </TouchableOpacity>
        </View>
        <View style={styles.empty}>
          <Text style={styles.emptyText}>Book details not found.</Text>
        </View>
      </View>
    );
  }

  const condColor = CONDITION_COLORS[book.condition] || CONDITION_COLORS['Good'];
  const isMyOwnListing = isOwner;
  const memberSinceFormatted = sellerStats?.memberSince 
    ? new Date(sellerStats.memberSince).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
    : 'Recently';

  return (
    <View style={styles.container}>
      <ScrollView 
        contentContainerStyle={styles.scrollContent} 
        showsVerticalScrollIndicator={false}
      >
        {/* Top Hero Banner - Matching 3rd Phone in Reference */}
        <View style={styles.heroContainer}>
          <BookCoverPlaceholder
            title={book.title}
            author={book.author}
            courseCode={book.courseCode}
            coverPhoto={book.coverPhoto}
            isBundle={book.isBundle}
            height={300}
            style={styles.heroCover}
          />

          {/* Floating Circular Top Buttons */}
          <View style={styles.floatingTopBar}>
            <TouchableOpacity 
              onPress={handleBack} 
              style={styles.circleGlassBtn}
              activeOpacity={0.85}
              hitSlop={10}
            >
              <Feather name="chevron-left" size={22} color="#FFFFFF" />
            </TouchableOpacity>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              {isOwner ? (
                <View style={styles.yourListingGlassPill}>
                  <Text style={styles.yourListingGlassText}>Your Listing</Text>
                </View>
              ) : (
                <>
                  <TouchableOpacity 
                    onPress={handleToggleSave} 
                    style={styles.circleGlassBtn}
                    activeOpacity={0.85}
                  >
                    <Feather name="bookmark" size={18} color={isSaved ? '#10B981' : '#FFFFFF'} />
                  </TouchableOpacity>
                  <TouchableOpacity 
                    onPress={handleReport} 
                    style={styles.circleGlassBtn}
                    activeOpacity={0.85}
                  >
                    <Feather name="shield" size={18} color="#FFFFFF" />
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>

          {/* Floating Dark Glass Overlay Card Over Hero (Matching Andes Mountain Card) */}
          <View style={styles.floatingHeroCard}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={styles.heroCardTitle} numberOfLines={1}>{book.title}</Text>
              <View style={styles.heroLocationRow}>
                <Feather name="map-pin" size={12} color="rgba(255,255,255,0.7)" style={{ marginRight: 4 }} />
                <Text style={styles.heroLocationText} numberOfLines={1}>
                  {book.courseCode ? `${book.courseCode} • COMSATS Attock` : 'COMSATS Attock Campus'}
                </Text>
              </View>
            </View>

            <View style={styles.heroPriceCol}>
              <Text style={styles.heroPriceLabel}>Price</Text>
              <Text style={styles.heroPriceValue}>
                {book.exchangeOnly ? 'Trade' : `PKR ${book.price?.toLocaleString()}`}
              </Text>
            </View>
          </View>
        </View>

        {/* Content Section */}
        <View style={styles.contentSection}>
          {/* Segmented Tabs: Overview vs Details */}
          <View style={styles.tabsRow}>
            <TouchableOpacity 
              onPress={() => setActiveTab('Overview')} 
              style={styles.tabBtn}
            >
              <Text style={[styles.tabText, activeTab === 'Overview' && styles.tabTextActive]}>
                Overview
              </Text>
              {activeTab === 'Overview' && <View style={styles.tabIndicator} />}
            </TouchableOpacity>

            <TouchableOpacity 
              onPress={() => setActiveTab('Details')} 
              style={styles.tabBtn}
            >
              <Text style={[styles.tabText, activeTab === 'Details' && styles.tabTextActive]}>
                Details
              </Text>
              {activeTab === 'Details' && <View style={styles.tabIndicator} />}
            </TouchableOpacity>
          </View>

          {/* Quick Stat Pill Chips Row (Matching ⏱ 8 hours, ☁ 16°C, ⭐ 4.5) */}
          <View style={styles.statsPillRow}>
            {book.condition ? (
              <View style={styles.statPill}>
                <Feather name="tag" size={14} color="#64748B" style={{ marginRight: 6 }} />
                <Text style={styles.statPillText}>{book.condition}</Text>
              </View>
            ) : null}

            {book.semester ? (
              <View style={styles.statPill}>
                <Feather name="calendar" size={14} color="#64748B" style={{ marginRight: 6 }} />
                <Text style={styles.statPillText}>Sem {book.semester}</Text>
              </View>
            ) : null}

            <View style={styles.statPill}>
              <Feather name="star" size={14} color="#F59E0B" style={{ marginRight: 6 }} />
              <Text style={styles.statPillText}>
                {sellerStats?.communityRating > 0 ? sellerStats.communityRating.toFixed(1) : '4.8'}
              </Text>
            </View>
          </View>

          {/* Overview Content */}
          {activeTab === 'Overview' ? (
            <>
              {/* Description Body */}
              <View style={styles.bodyCard}>
                <Text style={styles.bodyDescription}>
                  {book.description || `High quality ${book.condition} textbook available for sale or exchange on campus. Perfect for coursework and exam preparation.`}
                </Text>
              </View>

              {/* Fair Price Sanity Box */}
              {fairPriceStats && (
                <View style={styles.fairPriceBox}>
                  <View style={styles.fairPriceHeader}>
                    <Feather name="trending-up" size={16} color="#181A1F" />
                    <Text style={styles.fairPriceTitle}>Fair-Price Benchmark</Text>
                  </View>
                  <Text style={styles.fairPriceSub}>
                    Average campus price: <Text style={{ fontWeight: '800', color: '#181A1F' }}>PKR {fairPriceStats.avgPrice?.toLocaleString()}</Text> ({fairPriceStats.sampleCount} listings).
                  </Text>
                </View>
              )}

              {/* Bundle items if bundle */}
              {book.isBundle && book.bundleItems?.length > 0 && (
                <View style={styles.bundleBox}>
                  <Text style={styles.sectionHeader}>Bundle Contents ({book.bundleItems.length} books)</Text>
                  {book.bundleItems.map((item, idx) => (
                    <View key={idx} style={styles.bundleItemRow}>
                      <Feather name="book" size={16} color="#181A1F" style={{ marginRight: 10 }} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.bundleTitle}>{item.title}</Text>
                        <Text style={styles.bundleSub}>by {item.author} • {item.condition}</Text>
                      </View>
                    </View>
                  ))}
                </View>
              )}

              {/* Seller Profile Card */}
              <Text style={styles.sectionHeader}>Seller Profile</Text>
              <View style={styles.sellerCard}>
                <TouchableOpacity 
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}
                  onPress={() => navigation.navigate('UserProfile', { id: book.seller?._id })}
                >
                  <View style={styles.avatarPlaceholder}>
                    <Text style={styles.avatarLetter}>{book.seller?.name?.charAt(0)}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text style={styles.sellerName}>{book.seller?.name || 'Campus Seller'}</Text>
                      {isOwner && (
                        <View style={styles.yourListingBadge}>
                          <Text style={styles.yourListingBadgeText}>Your Listing</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.sellerSub}>
                      ⭐ {sellerStats?.communityRating > 0 ? sellerStats.communityRating.toFixed(1) : 'Top Seller'} • {sellerStats?.totalListings || 1} listings
                    </Text>
                  </View>
                </TouchableOpacity>
                {!isOwner && (
                  <TouchableOpacity style={styles.sellerChatBtn} onPress={handleDirectChat}>
                    <Feather name="message-square" size={18} color="#181A1F" />
                  </TouchableOpacity>
                )}
              </View>
            </>
          ) : (
            /* Details Tab */
            <View style={styles.detailsGrid}>
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Author</Text>
                <Text style={styles.detailValue}>{book.author}</Text>
              </View>
              {book.courseCode && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Course Code</Text>
                  <Text style={styles.detailValue}>{book.courseCode}</Text>
                </View>
              )}
              {book.semester && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Semester</Text>
                  <Text style={styles.detailValue}>Semester {book.semester}</Text>
                </View>
              )}
              {book.isbn && (
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>ISBN</Text>
                  <Text style={styles.detailValue}>{book.isbn}</Text>
                </View>
              )}
              <View style={styles.detailRow}>
                <Text style={styles.detailLabel}>Listing Type</Text>
                <Text style={styles.detailValue}>{book.exchangeOnly ? 'Exchange Only' : 'Direct Sale'}</Text>
              </View>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Sticky Bottom Action Bar: Buyer vs Owner */}
      {!isMyOwnListing ? (
        <View style={styles.bottomBar}>
          <View style={styles.bottomBarActions}>
            <AnimatedButton
              title="Message Seller"
              icon="send"
              variant="dark"
              onPress={handleDirectChat}
              style={{ flex: 1 }}
            />
            <TouchableOpacity 
              style={styles.proposeTradeIconBtn} 
              onPress={handleOpenExchangeSheet}
              activeOpacity={0.85}
            >
              <Feather name="repeat" size={20} color="#181A1F" />
            </TouchableOpacity>
          </View>
        </View>
      ) : (
        <View style={styles.bottomBar}>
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

      {/* Propose Exchange Bottom Sheet */}
      <BottomSheet ref={exchangeSheetRef} title="Propose Book Exchange 📚">
        <Text style={styles.sheetSub}>
          Select one of your active book listings to trade for "{book.title}":
        </Text>

        {loadingMyBooks ? (
          <ActivityIndicator size="small" color="#181A1F" style={{ marginVertical: 16 }} />
        ) : myBooks.length === 0 ? (
          <View style={styles.noBooksAlert}>
            <Text style={styles.noBooksText}>
              You have no active listings. Type a trade proposal note below to message the seller!
            </Text>
          </View>
        ) : (
          <View style={styles.myBooksList}>
            {myBooks.map((myBook) => {
              const isSelected = selectedTradeBookId === myBook._id;
              return (
                <TouchableOpacity
                  key={myBook._id}
                  style={[styles.myBookChoice, isSelected && styles.myBookChoiceActive]}
                  onPress={() => setSelectedTradeBookId(isSelected ? null : myBook._id)}
                >
                  <Feather 
                    name={isSelected ? "check-circle" : "circle"} 
                    size={18} 
                    color={isSelected ? '#181A1F' : '#94A3B8'} 
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.myBookChoiceTitle} numberOfLines={1}>{myBook.title}</Text>
                    <Text style={styles.myBookChoiceSub}>{myBook.author} • {myBook.condition}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        <TextInput
          style={styles.exchangeNoteInput}
          placeholder="Add an optional trade note (e.g. Can meet in CS department)..."
          value={exchangeNote}
          onChangeText={setExchangeNote}
          multiline
          numberOfLines={2}
          placeholderTextColor="#94A3B8"
        />

        <AnimatedButton
          title={submittingExchange ? "Sending Proposal..." : "Send Trade Proposal"}
          icon="arrow-right"
          variant="dark"
          onPress={handleSubmitExchangeProposal}
          loading={submittingExchange}
          style={{ marginTop: 14 }}
        />
      </BottomSheet>

      <Toast ref={toastRef} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#FFFFFF' },
  loadingHeader: { paddingTop: 50, paddingHorizontal: 20 },
  circleBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  scrollContent: { paddingBottom: 110 },
  heroContainer: { position: 'relative', overflow: 'hidden' },
  heroCover: { borderRadius: 0, borderBottomLeftRadius: 32, borderBottomRightRadius: 32 },
  floatingTopBar: {
    position: 'absolute',
    top: 50,
    left: 20,
    right: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    zIndex: 20,
  },
  circleGlassBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  floatingHeroCard: {
    position: 'absolute',
    bottom: 16,
    left: 20,
    right: 20,
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    borderRadius: 22,
    paddingVertical: 14,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 4,
  },
  heroCardTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  heroLocationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  heroLocationText: {
    color: 'rgba(255, 255, 255, 0.75)',
    fontSize: 12,
    fontWeight: '500',
  },
  heroPriceCol: {
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  heroPriceLabel: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  heroPriceValue: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    marginTop: 1,
  },
  contentSection: {
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  tabsRow: {
    flexDirection: 'row',
    gap: 24,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    marginBottom: 16,
  },
  tabBtn: {
    paddingBottom: 10,
    position: 'relative',
  },
  tabText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#94A3B8',
  },
  tabTextActive: {
    color: '#181A1F',
    fontWeight: '800',
  },
  tabIndicator: {
    position: 'absolute',
    bottom: -1,
    left: 0,
    right: 0,
    height: 2.5,
    backgroundColor: '#181A1F',
    borderRadius: 2,
  },
  statsPillRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 20,
  },
  statPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: radii.full,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  statPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  bodyCard: {
    marginBottom: 16,
  },
  bodyDescription: {
    fontSize: 14,
    color: '#64748B',
    lineHeight: 22,
  },
  fairPriceBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 20,
  },
  fairPriceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  fairPriceTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#181A1F',
  },
  fairPriceSub: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 18,
  },
  bundleBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 20,
  },
  bundleItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 0.5,
    borderBottomColor: '#E2E8F0',
  },
  bundleTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#181A1F',
  },
  bundleSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  sectionHeader: {
    fontSize: 16,
    fontWeight: '800',
    color: '#181A1F',
    marginBottom: 12,
  },
  sellerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 14,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 1,
    marginBottom: 24,
  },
  avatarPlaceholder: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  avatarLetter: {
    fontSize: 17,
    fontWeight: '800',
    color: '#181A1F',
  },
  sellerName: {
    fontSize: 15,
    fontWeight: '800',
    color: '#181A1F',
  },
  sellerSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  sellerChatBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  detailsGrid: {
    backgroundColor: '#F8FAFC',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 12,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
    borderBottomWidth: 0.5,
    borderBottomColor: '#E2E8F0',
  },
  detailLabel: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
  },
  detailValue: {
    fontSize: 13,
    color: '#181A1F',
    fontWeight: '700',
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 32,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 8,
  },
  bottomBarActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  yourListingGlassPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9999,
    backgroundColor: 'rgba(15, 23, 42, 0.7)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  yourListingGlassText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  yourListingBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 9999,
    backgroundColor: '#DBEAFE',
    borderWidth: 1,
    borderColor: '#93C5FD',
  },
  yourListingBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  deletePostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#EF4444',
    paddingVertical: 14,
    borderRadius: 9999,
  },
  deletePostBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  proposeTradeIconBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  empty: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  emptyText: { fontSize: 14, color: '#94A3B8' },
  sheetSub: { fontSize: 13, color: '#64748B', marginBottom: 14 },
  noBooksAlert: { backgroundColor: '#F8FAFC', padding: 14, borderRadius: 16, marginBottom: 14 },
  noBooksText: { fontSize: 12, color: '#64748B', lineHeight: 18 },
  myBooksList: { gap: 8, marginBottom: 14 },
  myBookChoice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  myBookChoiceActive: {
    borderColor: '#181A1F',
    backgroundColor: '#F8FAFC',
  },
  myBookChoiceTitle: { fontSize: 13, fontWeight: '700', color: '#181A1F' },
  myBookChoiceSub: { fontSize: 11, color: '#64748B' },
  exchangeNoteInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    padding: 14,
    fontSize: 13,
    color: '#181A1F',
    height: 64,
    textAlignVertical: 'top',
  },
});
