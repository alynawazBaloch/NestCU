import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import { Feather, Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { radii } from '../../theme';
import { useTheme } from '../../context/ThemeContext';
import api, { resolveMediaUrl, isRequestCanceled, retryOnNetworkError } from '../../utils/api';
import { invalidateCache, setCached } from '../../utils/queryCache';
import { useSocket } from '../../context/SocketContext';
import { triggerHaptic } from '../../utils/haptics';

const SEGMENTS = [
  { key: 'friends', label: 'All Friends' },
  { key: 'requests', label: 'Requests' },
  { key: 'sent', label: 'Sent' },
  { key: 'find', label: 'Find Friends' },
];

export default function FriendsManagerScreen({ route, navigation }) {
  const initialTab = route?.params?.initialTab;
  const isFocused = useIsFocused();
  const { isDark, colors: activeColors } = useTheme();
  const { on, off } = useSocket();

  const [activeTab, setActiveTab] = useState(
    ['friends', 'requests', 'sent', 'find'].includes(initialTab) ? initialTab : 'friends'
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [friends, setFriends] = useState([]);
  const [incomingRequests, setIncomingRequests] = useState([]);
  const [outgoingRequests, setOutgoingRequests] = useState([]);
  const [directoryUsers, setDirectoryUsers] = useState([]);

  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingDirectory, setLoadingDirectory] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState(null);
  const [busyIds, setBusyIds] = useState({});
  const [failedAvatars, setFailedAvatars] = useState({});

  const overviewAbortRef = useRef(null);
  const searchAbortRef = useRef(null);
  const searchDebounceRef = useRef(null);

  const setBusy = (key, val) => {
    setBusyIds((prev) => ({ ...prev, [key]: val }));
  };

  const syncFriendsCache = useCallback((nextFriends, nextIn, nextOut) => {
    setCached('friends:overview', {
      friends: nextFriends,
      incomingRequests: nextIn,
      outgoingRequests: nextOut,
    });
  }, []);

  const fetchOverview = useCallback(async () => {
    if (overviewAbortRef.current) {
      overviewAbortRef.current.abort();
    }
    const controller = new AbortController();
    overviewAbortRef.current = controller;
    setFetchError(null);

    try {
      const res = await retryOnNetworkError(
        () => api.get('/friends', { signal: controller.signal }),
        { retries: 1, delayMs: 800, signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      const nextFriends = Array.isArray(res.data?.friends) ? res.data.friends : [];
      const nextIn = Array.isArray(res.data?.incomingRequests) ? res.data.incomingRequests : [];
      const nextOut = Array.isArray(res.data?.outgoingRequests) ? res.data.outgoingRequests : [];

      setFriends(nextFriends);
      setIncomingRequests(nextIn);
      setOutgoingRequests(nextOut);
      syncFriendsCache(nextFriends, nextIn, nextOut);
    } catch (err) {
      if (isRequestCanceled(err) || controller.signal.aborted) return;
      console.warn('FriendsManager overview error:', err?.message || err);
      setFetchError(err?.response?.data?.error || 'Could not load friends list.');
    } finally {
      if (!controller.signal.aborted) {
        setLoadingOverview(false);
        setRefreshing(false);
      }
    }
  }, [syncFriendsCache]);

  const fetchDirectory = useCallback(async (q = '') => {
    if (searchAbortRef.current) {
      searchAbortRef.current.abort();
    }
    const controller = new AbortController();
    searchAbortRef.current = controller;
    setLoadingDirectory(true);

    try {
      const res = await retryOnNetworkError(
        () => api.get(`/friends/search?q=${encodeURIComponent(q.trim())}&limit=200`, { signal: controller.signal }),
        { retries: 1, delayMs: 800, signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      setDirectoryUsers(Array.isArray(res.data?.users) ? res.data.users : []);
    } catch (err) {
      if (isRequestCanceled(err) || controller.signal.aborted) return;
      console.warn('FriendsManager directory error:', err?.message || err);
    } finally {
      if (!controller.signal.aborted) {
        setLoadingDirectory(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchOverview();
    return () => {
      if (overviewAbortRef.current) overviewAbortRef.current.abort();
      if (searchAbortRef.current) searchAbortRef.current.abort();
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, [fetchOverview]);

  useEffect(() => {
    if (isFocused) {
      fetchOverview();
      if (activeTab === 'find') {
        fetchDirectory(searchQuery);
      }
    }
  }, [isFocused, activeTab, fetchOverview, fetchDirectory]);

  useEffect(() => {
    const handleSync = () => {
      fetchOverview();
      if (activeTab === 'find') {
        fetchDirectory(searchQuery);
      }
    };
    on('friend:request', handleSync);
    on('friend:accepted', handleSync);
    on('friend:removed', handleSync);
    return () => {
      off('friend:request', handleSync);
      off('friend:accepted', handleSync);
      off('friend:removed', handleSync);
    };
  }, [on, off, activeTab, searchQuery, fetchOverview, fetchDirectory]);

  const handleSearchInput = (text) => {
    setSearchQuery(text);
    if (activeTab === 'find') {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
      searchDebounceRef.current = setTimeout(() => {
        fetchDirectory(text);
      }, 260);
    }
  };

  const handleRefresh = () => {
    setRefreshing(true);
    fetchOverview();
    if (activeTab === 'find') {
      fetchDirectory(searchQuery);
    }
  };

  const invalidateRelatedCaches = () => {
    invalidateCache('friends:overview');
    invalidateCache('profile:me');
    invalidateCache('conversations:list');
  };

  const handleConfirmRequest = async (peerId, requestId) => {
    if (!requestId) return;
    triggerHaptic('selection');
    setBusy(peerId || requestId, true);
    try {
      await api.post(`/friends/accept/${requestId}`);
      invalidateRelatedCaches();
      await Promise.all([
        fetchOverview(),
        activeTab === 'find' ? fetchDirectory(searchQuery) : Promise.resolve(),
      ]);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Could not confirm friend request.');
    } finally {
      setBusy(peerId || requestId, false);
    }
  };

  const handleDeleteIncoming = async (peerId, requestId) => {
    if (!requestId) return;
    triggerHaptic('impactLight');
    setBusy(peerId || requestId, true);
    try {
      await api.post(`/friends/decline/${requestId}`);
      const nextIn = incomingRequests.filter((r) => String(r._id) !== String(requestId));
      setIncomingRequests(nextIn);
      syncFriendsCache(friends, nextIn, outgoingRequests);
      setDirectoryUsers((prev) =>
        prev.map((u) => (u._id === peerId ? { ...u, friendshipStatus: 'none', requestId: null } : u))
      );
      invalidateRelatedCaches();
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Could not remove friend request.');
    } finally {
      setBusy(peerId || requestId, false);
    }
  };

  const handleCancelSent = async (peerId, requestId) => {
    if (!requestId) return;
    triggerHaptic('impactLight');
    setBusy(peerId || requestId, true);
    try {
      await api.delete(`/friends/request/${requestId}`);
      const nextOut = outgoingRequests.filter((r) => String(r._id) !== String(requestId));
      setOutgoingRequests(nextOut);
      syncFriendsCache(friends, incomingRequests, nextOut);
      setDirectoryUsers((prev) =>
        prev.map((u) => (u._id === peerId ? { ...u, friendshipStatus: 'none', requestId: null } : u))
      );
      invalidateRelatedCaches();
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Could not cancel request.');
    } finally {
      setBusy(peerId || requestId, false);
    }
  };

  const handleAddFriend = async (peer) => {
    if (!peer?._id) return;
    triggerHaptic('selection');
    setBusy(peer._id, true);
    try {
      const res = await api.post(`/friends/request/${peer._id}`);
      const nextStatus = res.data?.status || 'outgoing_pending';
      const nextReqId = res.data?.requestId || null;
      setDirectoryUsers((prev) =>
        prev.map((u) =>
          u._id === peer._id ? { ...u, friendshipStatus: nextStatus, requestId: nextReqId } : u
        )
      );
      invalidateRelatedCaches();
      fetchOverview();
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Could not send friend request.');
    } finally {
      setBusy(peer._id, false);
    }
  };

  const handleRemoveFriend = (peer) => {
    if (!peer?._id) return;
    Alert.alert(
      'Remove Friend',
      `Are you sure you want to unfriend ${peer.name}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            setBusy(peer._id, true);
            try {
              await api.delete(`/friends/${peer._id}`);
              const nextFriends = friends.filter((f) => String(f._id) !== String(peer._id));
              setFriends(nextFriends);
              syncFriendsCache(nextFriends, incomingRequests, outgoingRequests);
              setDirectoryUsers((prev) =>
                prev.map((u) =>
                  u._id === peer._id ? { ...u, friendshipStatus: 'none', requestId: null } : u
                )
              );
              invalidateRelatedCaches();
            } catch (err) {
              Alert.alert('Error', err.response?.data?.error || 'Could not remove friend.');
            } finally {
              setBusy(peer._id, false);
            }
          },
        },
      ]
    );
  };

  const handleMessagePeer = async (peer) => {
    if (!peer?._id) return;
    setBusy(`msg-${peer._id}`, true);
    try {
      const res = await api.post('/conversations', { recipientId: peer._id, contextType: 'general' });
      const conv = res.data?.conversation;
      if (conv?._id) {
        navigation.navigate('Chat', {
          conversationId: conv._id,
          conversation: conv,
          recipientId: peer._id,
          recipientName: peer.name,
          recipientAvatar: peer.avatarUrl,
        });
      }
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Could not open chat.');
    } finally {
      setBusy(`msg-${peer._id}`, false);
    }
  };

  const matchesSearch = (person) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      (person?.name || '').toLowerCase().includes(q) ||
      (person?.rollNumber || '').toLowerCase().includes(q) ||
      (person?.department || '').toLowerCase().includes(q)
    );
  };

  const filteredFriends = friends.filter(matchesSearch);
  const filteredIncoming = incomingRequests.filter((r) => matchesSearch(r.user));
  const filteredOutgoing = outgoingRequests.filter((r) => matchesSearch(r.user));
  const filteredDirectory = directoryUsers.filter((u) => matchesSearch(u));

  const mutedActionBg = isDark ? '#334155' : '#E2E8F0';
  const mutedActionText = isDark ? '#F1F5F9' : '#0F172A';

  const renderAvatar = (person) => {
    const avatarUri = person?._id && !failedAvatars[person._id] ? resolveMediaUrl(person.avatarUrl) : null;
    return (
      <View style={[styles.avatarCircle, { backgroundColor: isDark ? 'rgba(37, 99, 235, 0.24)' : '#DBEAFE' }]}>
        {avatarUri ? (
          <ExpoImage
            source={{ uri: avatarUri }}
            style={styles.avatarImage}
            contentFit="cover"
            transition={150}
            onError={() => setFailedAvatars((prev) => ({ ...prev, [person._id]: true }))}
          />
        ) : (
          <Text style={[styles.avatarLetter, { color: isDark ? '#93C5FD' : '#1D4ED8' }]}>
            {(person?.name || 'S').charAt(0).toUpperCase()}
          </Text>
        )}
      </View>
    );
  };

  const renderFriendRow = ({ item }) => {
    const isBusy = Boolean(busyIds[item._id]);
    const isMsgBusy = Boolean(busyIds[`msg-${item._id}`]);

    return (
      <View style={[styles.rowCard, { backgroundColor: activeColors.card, borderColor: activeColors.border }]}>
        <TouchableOpacity
          style={styles.rowTop}
          activeOpacity={0.8}
          onPress={() => navigation.navigate('UserProfile', { id: item._id, initialUser: item })}
        >
          {renderAvatar(item)}
          <View style={{ flex: 1 }}>
            <View style={styles.nameRow}>
              <Text style={[styles.personName, { color: activeColors.text }]} numberOfLines={1}>
                {item.name}
              </Text>
              {item.rollNumber ? (
                <View style={[styles.rollBadge, { backgroundColor: isDark ? 'rgba(37, 99, 235, 0.2)' : '#EFF6FF', borderColor: isDark ? 'rgba(59, 130, 246, 0.35)' : '#BFDBFE' }]}>
                  <Text style={[styles.rollBadgeText, { color: isDark ? '#93C5FD' : '#1D4ED8' }]}>{item.rollNumber}</Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.personMeta, { color: activeColors.textSecondary }]} numberOfLines={1}>
              {[item.department || 'CUI Attock', item.yearOfStudy || item.year].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </TouchableOpacity>

        <View style={styles.fbActionsRow}>
          <TouchableOpacity
            style={[styles.fbPrimaryBtn, { backgroundColor: activeColors.primary }]}
            onPress={() => handleMessagePeer(item)}
            disabled={isMsgBusy}
            activeOpacity={0.85}
          >
            {isMsgBusy ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="chatbubble-ellipses-outline" size={15} color="#FFFFFF" />
                <Text style={styles.fbPrimaryBtnText}>Message</Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.fbSecondaryBtn, { backgroundColor: mutedActionBg }]}
            onPress={() => handleRemoveFriend(item)}
            disabled={isBusy}
            activeOpacity={0.85}
          >
            {isBusy ? (
              <ActivityIndicator size="small" color={mutedActionText} />
            ) : (
              <Text style={[styles.fbSecondaryBtnText, { color: mutedActionText }]}>Unfriend</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderIncomingRow = ({ item }) => {
    const peer = item.user || {};
    const isBusy = Boolean(busyIds[peer._id] || busyIds[item._id]);

    return (
      <View style={[styles.rowCard, { backgroundColor: activeColors.card, borderColor: activeColors.border }]}>
        <TouchableOpacity
          style={styles.rowTop}
          activeOpacity={0.8}
          onPress={() => navigation.navigate('UserProfile', { id: peer._id, initialUser: peer })}
        >
          {renderAvatar(peer)}
          <View style={{ flex: 1 }}>
            <View style={styles.nameRow}>
              <Text style={[styles.personName, { color: activeColors.text }]} numberOfLines={1}>
                {peer.name || 'COMSATS Student'}
              </Text>
              {peer.rollNumber ? (
                <View style={[styles.rollBadge, { backgroundColor: isDark ? 'rgba(37, 99, 235, 0.2)' : '#EFF6FF', borderColor: isDark ? 'rgba(59, 130, 246, 0.35)' : '#BFDBFE' }]}>
                  <Text style={[styles.rollBadgeText, { color: isDark ? '#93C5FD' : '#1D4ED8' }]}>{peer.rollNumber}</Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.personMeta, { color: activeColors.textSecondary }]} numberOfLines={1}>
              {[peer.department || 'CUI Attock', peer.yearOfStudy || peer.year].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </TouchableOpacity>

        <View style={styles.fbActionsRow}>
          <TouchableOpacity
            style={[styles.fbPrimaryBtn, { backgroundColor: '#2563EB' }]}
            onPress={() => handleConfirmRequest(peer._id, item._id)}
            disabled={isBusy}
            activeOpacity={0.85}
          >
            {isBusy ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.fbPrimaryBtnText}>Confirm</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.fbSecondaryBtn, { backgroundColor: mutedActionBg }]}
            onPress={() => handleDeleteIncoming(peer._id, item._id)}
            disabled={isBusy}
            activeOpacity={0.85}
          >
            <Text style={[styles.fbSecondaryBtnText, { color: mutedActionText }]}>Delete</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderSentRow = ({ item }) => {
    const peer = item.user || {};
    const isBusy = Boolean(busyIds[peer._id] || busyIds[item._id]);

    return (
      <View style={[styles.rowCard, { backgroundColor: activeColors.card, borderColor: activeColors.border }]}>
        <TouchableOpacity
          style={styles.rowTop}
          activeOpacity={0.8}
          onPress={() => navigation.navigate('UserProfile', { id: peer._id, initialUser: peer })}
        >
          {renderAvatar(peer)}
          <View style={{ flex: 1 }}>
            <View style={styles.nameRow}>
              <Text style={[styles.personName, { color: activeColors.text }]} numberOfLines={1}>
                {peer.name || 'COMSATS Student'}
              </Text>
              {peer.rollNumber ? (
                <View style={[styles.rollBadge, { backgroundColor: isDark ? 'rgba(37, 99, 235, 0.2)' : '#EFF6FF', borderColor: isDark ? 'rgba(59, 130, 246, 0.35)' : '#BFDBFE' }]}>
                  <Text style={[styles.rollBadgeText, { color: isDark ? '#93C5FD' : '#1D4ED8' }]}>{peer.rollNumber}</Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.personMeta, { color: activeColors.textSecondary }]} numberOfLines={1}>
              {[peer.department || 'CUI Attock', peer.yearOfStudy || peer.year].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </TouchableOpacity>

        <View style={styles.fbActionsRow}>
          <TouchableOpacity
            style={[styles.fbSecondaryBtn, { backgroundColor: mutedActionBg }]}
            onPress={() => handleCancelSent(peer._id, item._id)}
            disabled={isBusy}
            activeOpacity={0.85}
          >
            {isBusy ? (
              <ActivityIndicator size="small" color={mutedActionText} />
            ) : (
              <Text style={[styles.fbSecondaryBtnText, { color: mutedActionText }]}>Cancel Request</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.fbSecondaryBtn, { backgroundColor: isDark ? '#1E293B' : '#EFF6FF', borderWidth: 1, borderColor: isDark ? 'rgba(59, 130, 246, 0.35)' : '#BFDBFE' }]}
            onPress={() => handleMessagePeer(peer)}
            activeOpacity={0.85}
          >
            <Text style={[styles.fbSecondaryBtnText, { color: activeColors.primary }]}>Message</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderDirectoryRow = ({ item }) => {
    const isBusy = Boolean(busyIds[item._id] || busyIds[item.requestId]);

    return (
      <View style={[styles.rowCard, { backgroundColor: activeColors.card, borderColor: activeColors.border }]}>
        <TouchableOpacity
          style={styles.rowTop}
          activeOpacity={0.8}
          onPress={() => navigation.navigate('UserProfile', { id: item._id, initialUser: item })}
        >
          {renderAvatar(item)}
          <View style={{ flex: 1 }}>
            <View style={styles.nameRow}>
              <Text style={[styles.personName, { color: activeColors.text }]} numberOfLines={1}>
                {item.name}
              </Text>
              {item.rollNumber ? (
                <View style={[styles.rollBadge, { backgroundColor: isDark ? 'rgba(37, 99, 235, 0.2)' : '#EFF6FF', borderColor: isDark ? 'rgba(59, 130, 246, 0.35)' : '#BFDBFE' }]}>
                  <Text style={[styles.rollBadgeText, { color: isDark ? '#93C5FD' : '#1D4ED8' }]}>{item.rollNumber}</Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.personMeta, { color: activeColors.textSecondary }]} numberOfLines={1}>
              {[item.department || 'CUI Attock', item.yearOfStudy || item.year].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </TouchableOpacity>

        <View style={styles.fbActionsRow}>
          {item.friendshipStatus === 'friends' ? (
            <TouchableOpacity
              style={[styles.fbSecondaryBtn, { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.18)' : '#ECFDF5', borderWidth: 1, borderColor: isDark ? 'rgba(16, 185, 129, 0.35)' : '#A7F3D0' }]}
              onPress={() => handleRemoveFriend(item)}
              disabled={isBusy}
            >
              <Feather name="check" size={14} color={isDark ? '#34D399' : '#059669'} />
              <Text style={[styles.fbSecondaryBtnText, { color: isDark ? '#34D399' : '#059669' }]}>Friends</Text>
            </TouchableOpacity>
          ) : item.friendshipStatus === 'outgoing_pending' ? (
            <TouchableOpacity
              style={[styles.fbSecondaryBtn, { backgroundColor: mutedActionBg }]}
              onPress={() => handleCancelSent(item._id, item.requestId)}
              disabled={isBusy}
            >
              <Text style={[styles.fbSecondaryBtnText, { color: mutedActionText }]}>Cancel Request</Text>
            </TouchableOpacity>
          ) : item.friendshipStatus === 'incoming_pending' ? (
            <>
              <TouchableOpacity
                style={[styles.fbPrimaryBtn, { backgroundColor: '#2563EB' }]}
                onPress={() => handleConfirmRequest(item._id, item.requestId)}
                disabled={isBusy}
              >
                <Text style={styles.fbPrimaryBtnText}>Confirm</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.fbSecondaryBtn, { backgroundColor: mutedActionBg }]}
                onPress={() => handleDeleteIncoming(item._id, item.requestId)}
                disabled={isBusy}
              >
                <Text style={[styles.fbSecondaryBtnText, { color: mutedActionText }]}>Delete</Text>
              </TouchableOpacity>
            </>
          ) : (
            <TouchableOpacity
              style={[styles.fbPrimaryBtn, { backgroundColor: '#2563EB' }]}
              onPress={() => handleAddFriend(item)}
              disabled={isBusy}
            >
              {isBusy ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="person-add-outline" size={15} color="#FFFFFF" />
                  <Text style={styles.fbPrimaryBtnText}>Add Friend</Text>
                </>
              )}
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  const getTabLabel = (seg) => {
    if (seg.key === 'friends') return `All Friends (${friends.length})`;
    if (seg.key === 'requests') return `Requests (${incomingRequests.length})`;
    if (seg.key === 'sent') return `Sent (${outgoingRequests.length})`;
    return seg.label;
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: activeColors.background }]} edges={['top', 'bottom']}>
      {/* Top Facebook-Style Header */}
      <View style={[styles.header, { backgroundColor: activeColors.surface, borderBottomColor: activeColors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerIconBtn}>
          <Feather name="arrow-left" size={22} color={activeColors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: activeColors.text }]}>Friends</Text>
        <TouchableOpacity
          onPress={() => setSearchOpen((prev) => !prev)}
          style={[styles.searchCircleBtn, { backgroundColor: activeColors.surfaceAlt }]}
          activeOpacity={0.8}
        >
          <Feather name={searchOpen ? 'x' : 'search'} size={18} color={activeColors.text} />
        </TouchableOpacity>
      </View>

      {/* Expandable Search Bar */}
      {searchOpen && (
        <View style={[styles.searchWrap, { backgroundColor: activeColors.surface, borderBottomColor: activeColors.border }]}>
          <View style={[styles.searchPill, { backgroundColor: activeColors.inputBg, borderColor: activeColors.border }]}>
            <Feather name="search" size={16} color={activeColors.textSecondary} />
            <TextInput
              style={[styles.searchInput, { color: activeColors.text }]}
              placeholder="Search friends or Roll No. (e.g. FA23-BCS-029)..."
              placeholderTextColor={activeColors.textTertiary}
              value={searchQuery}
              onChangeText={handleSearchInput}
              autoCapitalize="none"
              autoFocus
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => handleSearchInput('')}>
                <Feather name="x" size={16} color={activeColors.textSecondary} />
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      {/* Horizontal Segmented Pills */}
      <View style={[styles.segmentsBar, { backgroundColor: activeColors.surface, borderBottomColor: activeColors.border }]}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.segmentsScroll}>
          {SEGMENTS.map((seg) => {
            const isSelected = activeTab === seg.key;
            const hasAlert = seg.key === 'requests' && incomingRequests.length > 0 && !isSelected;
            return (
              <TouchableOpacity
                key={seg.key}
                style={[
                  styles.segmentPill,
                  { backgroundColor: activeColors.surfaceAlt },
                  isSelected && { backgroundColor: isDark ? 'rgba(37, 99, 235, 0.24)' : '#EFF6FF', borderColor: '#2563EB', borderWidth: 1 },
                ]}
                onPress={() => {
                  triggerHaptic('selection');
                  setActiveTab(seg.key);
                }}
              >
                <Text
                  style={[
                    styles.segmentPillText,
                    { color: isSelected ? (isDark ? '#60A5FA' : '#1D4ED8') : activeColors.textSecondary },
                  ]}
                >
                  {getTabLabel(seg)}
                </Text>
                {hasAlert ? <View style={styles.segmentDot} /> : null}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Tab Body */}
      {activeTab === 'find' ? (
        loadingDirectory && directoryUsers.length === 0 ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={activeColors.primary} />
          </View>
        ) : (
          <FlatList
            data={filteredDirectory}
            keyExtractor={(item) => item._id}
            renderItem={renderDirectoryRow}
            contentContainerStyle={styles.listContent}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={activeColors.primary} />}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Feather name="users" size={44} color={activeColors.textTertiary} />
                <Text style={[styles.emptyTitle, { color: activeColors.text }]}>No Students Found</Text>
                <Text style={[styles.emptySub, { color: activeColors.textSecondary }]}>
                  Tap the search icon above to search by name or COMSATS Roll Number.
                </Text>
              </View>
            }
          />
        )
      ) : loadingOverview && friends.length === 0 && incomingRequests.length === 0 ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={activeColors.primary} />
        </View>
      ) : fetchError && friends.length === 0 && incomingRequests.length === 0 ? (
        <View style={styles.emptyBox}>
          <Feather name="wifi-off" size={44} color={activeColors.textSecondary} />
          <Text style={[styles.emptyTitle, { color: activeColors.text }]}>Could not load friends</Text>
          <Text style={[styles.emptySub, { color: activeColors.textSecondary }]}>{fetchError}</Text>
          <TouchableOpacity
            style={[styles.fbPrimaryBtn, { flex: 0, paddingHorizontal: 24, marginTop: 14, backgroundColor: '#2563EB' }]}
            onPress={fetchOverview}
          >
            <Text style={styles.fbPrimaryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : activeTab === 'friends' ? (
        <FlatList
          data={filteredFriends}
          keyExtractor={(item) => item._id}
          renderItem={renderFriendRow}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={activeColors.primary} />}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="people-outline" size={48} color={activeColors.textTertiary} />
              <Text style={[styles.emptyTitle, { color: activeColors.text }]}>No Friends Yet</Text>
              <Text style={[styles.emptySub, { color: activeColors.textSecondary }]}>
                Connect with COMSATS Attock peers under Find Friends to see them here.
              </Text>
              <TouchableOpacity
                style={[styles.fbPrimaryBtn, { flex: 0, paddingHorizontal: 22, marginTop: 14, backgroundColor: '#2563EB' }]}
                onPress={() => setActiveTab('find')}
              >
                <Text style={styles.fbPrimaryBtnText}>Find Friends</Text>
              </TouchableOpacity>
            </View>
          }
        />
      ) : activeTab === 'requests' ? (
        <FlatList
          data={filteredIncoming}
          keyExtractor={(item) => item._id}
          renderItem={renderIncomingRow}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={activeColors.primary} />}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="person-add-outline" size={46} color={activeColors.textTertiary} />
              <Text style={[styles.emptyTitle, { color: activeColors.text }]}>No Friend Requests</Text>
              <Text style={[styles.emptySub, { color: activeColors.textSecondary }]}>
                Incoming requests from classmates will appear here for you to confirm or delete.
              </Text>
            </View>
          }
        />
      ) : (
        <FlatList
          data={filteredOutgoing}
          keyExtractor={(item) => item._id}
          renderItem={renderSentRow}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={activeColors.primary} />}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Feather name="send" size={42} color={activeColors.textTertiary} />
              <Text style={[styles.emptyTitle, { color: activeColors.text }]}>No Sent Requests</Text>
              <Text style={[styles.emptySub, { color: activeColors.textSecondary }]}>
                Friend requests you send to other students appear here until accepted.
              </Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  headerIconBtn: { padding: 6 },
  headerTitle: { fontSize: 22, fontWeight: '800', flex: 1, marginLeft: 8, letterSpacing: -0.3 },
  searchCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchWrap: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  searchInput: { flex: 1, fontSize: 14, paddingVertical: 0 },
  segmentsBar: {
    borderBottomWidth: 1,
  },
  segmentsScroll: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
    alignItems: 'center',
  },
  segmentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radii.full,
  },
  segmentPillText: {
    fontSize: 13,
    fontWeight: '700',
  },
  segmentDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#EF4444',
  },
  centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  listContent: { padding: 16, gap: 12, paddingBottom: 40 },
  rowCard: {
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImage: { width: '100%', height: '100%' },
  avatarLetter: { fontSize: 22, fontWeight: '800' },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  personName: { fontSize: 16, fontWeight: '700', flexShrink: 1 },
  rollBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  rollBadgeText: { fontSize: 10, fontWeight: '800' },
  personMeta: { fontSize: 12.5, marginTop: 3 },
  fbActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  fbPrimaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 38,
    borderRadius: 10,
  },
  fbPrimaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  fbSecondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 38,
    borderRadius: 10,
  },
  fbSecondaryBtnText: { fontSize: 14, fontWeight: '700' },
  emptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 64,
    paddingHorizontal: 28,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', marginTop: 12, textAlign: 'center' },
  emptySub: { fontSize: 13, textAlign: 'center', marginTop: 6, lineHeight: 19 },
});
