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
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather, Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { colors, radii } from '../../theme';
import { useTheme } from '../../context/ThemeContext';
import api, { resolveMediaUrl, isRequestCanceled, retryOnNetworkError } from '../../utils/api';
import { invalidateCache } from '../../utils/queryCache';
import { useSocket } from '../../context/SocketContext';

export default function PeopleDirectoryScreen({ route, navigation }) {
  const initialTab = route?.params?.initialTab || 'find';
  const { isDark, colors: activeColors } = useTheme();
  const { on, off } = useSocket();

  const [activeTab, setActiveTab] = useState(initialTab); // 'find' | 'friends' | 'requests'
  const [search, setSearch] = useState('');
  const [allUsers, setAllUsers] = useState([]);
  const [totalStudents, setTotalStudents] = useState(0);
  const [searchResults, setSearchResults] = useState([]);
  const [friends, setFriends] = useState([]);
  const [incomingRequests, setIncomingRequests] = useState([]);
  const [outgoingRequests, setOutgoingRequests] = useState([]);
  const [loadingSearch, setLoadingSearch] = useState(true);
  const [loadingFriends, setLoadingFriends] = useState(true);
  const [searchError, setSearchError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busyIds, setBusyIds] = useState({});
  const [failedAvatars, setFailedAvatars] = useState({});
  const debounceRef = useRef(null);
  const searchAbortRef = useRef(null);
  const overviewAbortRef = useRef(null);

  const setBusy = (key, val) => {
    setBusyIds((prev) => ({ ...prev, [key]: val }));
  };

  const fetchSearch = useCallback(async (queryText = '') => {
    const trimmed = queryText.trim();
    if (searchAbortRef.current) {
      searchAbortRef.current.abort();
    }
    const controller = new AbortController();
    searchAbortRef.current = controller;

    if (!trimmed) setLoadingSearch(true);
    setSearchError(null);
    try {
      const res = await retryOnNetworkError(
        () => api.get(`/friends/search?q=${encodeURIComponent(trimmed)}&limit=200`, { signal: controller.signal }),
        { retries: 1, delayMs: 800, signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      const list = Array.isArray(res.data?.users) ? res.data.users : [];
      setSearchResults(list);
      if (!trimmed) {
        setAllUsers(list);
        setTotalStudents(typeof res.data?.total === 'number' ? res.data.total : list.length);
      }
    } catch (err) {
      if (isRequestCanceled(err) || controller.signal.aborted) return;
      console.warn('Directory search error:', err?.message || err);
      setSearchError(err?.response?.data?.error || 'Could not load students directory.');
    } finally {
      if (!controller.signal.aborted) {
        setLoadingSearch(false);
        setRefreshing(false);
      }
    }
  }, []);

  const fetchOverview = useCallback(async () => {
    if (overviewAbortRef.current) {
      overviewAbortRef.current.abort();
    }
    const controller = new AbortController();
    overviewAbortRef.current = controller;
    try {
      const res = await retryOnNetworkError(
        () => api.get('/friends', { signal: controller.signal }),
        { retries: 1, delayMs: 800, signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      setFriends(Array.isArray(res.data?.friends) ? res.data.friends : []);
      setIncomingRequests(Array.isArray(res.data?.incomingRequests) ? res.data.incomingRequests : []);
      setOutgoingRequests(Array.isArray(res.data?.outgoingRequests) ? res.data.outgoingRequests : []);
    } catch (err) {
      if (isRequestCanceled(err) || controller.signal.aborted) return;
      console.warn('Friends overview error:', err?.message || err);
    } finally {
      if (!controller.signal.aborted) {
        setLoadingFriends(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchSearch('');
    fetchOverview();
    return () => {
      if (searchAbortRef.current) searchAbortRef.current.abort();
      if (overviewAbortRef.current) overviewAbortRef.current.abort();
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [fetchSearch, fetchOverview]);

  useEffect(() => {
    const refreshBoth = () => {
      fetchOverview();
      fetchSearch(search);
    };
    on('friend:request', refreshBoth);
    on('friend:accepted', refreshBoth);
    on('friend:removed', refreshBoth);
    return () => {
      off('friend:request', refreshBoth);
      off('friend:accepted', refreshBoth);
      off('friend:removed', refreshBoth);
    };
  }, [on, off, fetchOverview, fetchSearch, search]);

  const handleSearchChange = (text) => {
    setSearch(text);
    const trimmed = text.trim().toLowerCase();
    if (!trimmed) {
      setSearchResults(allUsers);
    } else if (allUsers.length > 0) {
      setSearchResults(
        allUsers.filter(
          (u) =>
            (u.name || '').toLowerCase().includes(trimmed) ||
            (u.rollNumber || '').toLowerCase().includes(trimmed) ||
            (u.department || '').toLowerCase().includes(trimmed)
        )
      );
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      fetchSearch(text);
    }, 260);
  };

  const handleRefresh = () => {
    setRefreshing(true);
    fetchOverview();
    fetchSearch(search);
  };

  const handleSendRequest = async (peer) => {
    setBusy(peer._id, true);
    try {
      const res = await api.post(`/friends/request/${peer._id}`);
      const nextStatus = res.data?.status || 'outgoing_pending';
      const nextReqId = res.data?.requestId || null;
      const updatePeerRow = (list) =>
        list.map((u) =>
          u._id === peer._id ? { ...u, friendshipStatus: nextStatus, requestId: nextReqId } : u
        );
      setSearchResults(updatePeerRow);
      setAllUsers(updatePeerRow);
      invalidateCache('friends:overview');
      invalidateCache('profile:me');
      fetchOverview();
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Could not send friend request.');
    } finally {
      setBusy(peer._id, false);
    }
  };

  const handleCancelRequest = async (peerId, requestId) => {
    if (!requestId) return;
    setBusy(peerId || requestId, true);
    try {
      await api.delete(`/friends/request/${requestId}`);
      const clearReqRow = (list) =>
        list.map((u) =>
          u._id === peerId ? { ...u, friendshipStatus: 'none', requestId: null } : u
        );
      setSearchResults(clearReqRow);
      setAllUsers(clearReqRow);
      setOutgoingRequests((prev) => prev.filter((r) => String(r._id) !== String(requestId)));
      invalidateCache('friends:overview');
      invalidateCache('profile:me');
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Could not cancel request.');
    } finally {
      setBusy(peerId || requestId, false);
    }
  };

  const handleAcceptRequest = async (peerId, requestId) => {
    if (!requestId) return;
    setBusy(peerId || requestId, true);
    try {
      await api.post(`/friends/accept/${requestId}`);
      invalidateCache('friends:overview');
      invalidateCache('profile:me');
      invalidateCache('conversations:list');
      await Promise.all([fetchOverview(), fetchSearch(search)]);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Could not accept friend request.');
    } finally {
      setBusy(peerId || requestId, false);
    }
  };

  const handleDeclineRequest = async (peerId, requestId) => {
    if (!requestId) return;
    setBusy(peerId || requestId, true);
    try {
      await api.post(`/friends/decline/${requestId}`);
      setIncomingRequests((prev) => prev.filter((r) => String(r._id) !== String(requestId)));
      const clearReqRow = (list) =>
        list.map((u) =>
          u._id === peerId ? { ...u, friendshipStatus: 'none', requestId: null } : u
        );
      setSearchResults(clearReqRow);
      setAllUsers(clearReqRow);
      invalidateCache('friends:overview');
      invalidateCache('profile:me');
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Could not decline friend request.');
    } finally {
      setBusy(peerId || requestId, false);
    }
  };

  const handleUnfriend = (peer) => {
    Alert.alert(
      'Remove Friend',
      `Remove ${peer.name} from your friends list?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            setBusy(peer._id, true);
            try {
              await api.delete(`/friends/${peer._id}`);
              setFriends((prev) => prev.filter((f) => String(f._id) !== String(peer._id)));
              setSearchResults((prev) =>
                prev.map((u) =>
                  u._id === peer._id ? { ...u, friendshipStatus: 'none', requestId: null } : u
                )
              );
              invalidateCache('friends:overview');
              invalidateCache('profile:me');
            } catch (err) {
              Alert.alert('Error', err.response?.data?.error || 'Failed to remove friend.');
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
      Alert.alert('Error', err.response?.data?.error || 'Could not start chat.');
    } finally {
      setBusy(`msg-${peer._id}`, false);
    }
  };

  const pageBg = activeColors.background;
  const cardBg = activeColors.card;
  const cardBorder = activeColors.border;

  const renderPeerCard = (peer, overrideActions = null) => {
    const avatarUri = !failedAvatars[peer._id] ? resolveMediaUrl(peer.avatarUrl) : null;
    const isBusy = Boolean(busyIds[peer._id] || busyIds[peer.requestId]);
    const isMsgBusy = Boolean(busyIds[`msg-${peer._id}`]);

    return (
      <View style={[styles.peerCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
        <TouchableOpacity
          style={styles.peerMainRow}
          activeOpacity={0.8}
          onPress={() => navigation.navigate('UserProfile', { id: peer._id, initialUser: peer })}
        >
          <View style={[styles.avatarWrap, { backgroundColor: isDark ? 'rgba(37, 99, 235, 0.22)' : '#DBEAFE' }]}>
            {avatarUri ? (
              <ExpoImage
                source={{ uri: avatarUri }}
                style={styles.avatarImg}
                contentFit="cover"
                onError={() => setFailedAvatars((p) => ({ ...p, [peer._id]: true }))}
              />
            ) : (
              <Text style={[styles.avatarLetter, { color: isDark ? '#60A5FA' : '#1D4ED8' }]}>
                {(peer.name || 'S').charAt(0).toUpperCase()}
              </Text>
            )}
          </View>

          <View style={{ flex: 1 }}>
            <View style={styles.nameRollRow}>
              <Text style={[styles.peerName, { color: activeColors.text }]} numberOfLines={1}>
                {peer.name}
              </Text>
              {peer.rollNumber ? (
                <View style={[styles.rollBadge, { backgroundColor: isDark ? 'rgba(37, 99, 235, 0.2)' : '#EFF6FF', borderColor: isDark ? 'rgba(59, 130, 246, 0.4)' : '#BFDBFE' }]}>
                  <Text style={[styles.rollBadgeText, { color: isDark ? '#93C5FD' : '#1D4ED8' }]}>{peer.rollNumber}</Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.peerMeta, { color: activeColors.textSecondary }]} numberOfLines={1}>
              {[peer.department || 'CUI Attock', peer.yearOfStudy || peer.year].filter(Boolean).join(' · ')}
            </Text>
          </View>
        </TouchableOpacity>

        <View style={styles.actionsRow}>
          {overrideActions || (
            <>
              {peer.friendshipStatus === 'friends' ? (
                <TouchableOpacity
                  style={[styles.friendsBadgeBtn, { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.18)' : '#ECFDF5', borderColor: isDark ? 'rgba(16, 185, 129, 0.38)' : '#A7F3D0' }]}
                  onPress={() => handleUnfriend(peer)}
                  disabled={isBusy}
                >
                  <Feather name="check" size={13} color={isDark ? '#34D399' : '#059669'} />
                  <Text style={[styles.friendsBadgeText, { color: isDark ? '#34D399' : '#059669' }]}>Friends</Text>
                </TouchableOpacity>
              ) : peer.friendshipStatus === 'outgoing_pending' ? (
                <TouchableOpacity
                  style={[styles.pendingBtn, { backgroundColor: activeColors.surfaceAlt, borderColor: cardBorder }]}
                  onPress={() => handleCancelRequest(peer._id, peer.requestId)}
                  disabled={isBusy}
                >
                  <Text style={[styles.pendingBtnText, { color: activeColors.textSecondary }]}>Requested ×</Text>
                </TouchableOpacity>
              ) : peer.friendshipStatus === 'incoming_pending' ? (
                <View style={{ flexDirection: 'row', gap: 6, flex: 1 }}>
                  <TouchableOpacity
                    style={[styles.acceptBtn, { flex: 1 }]}
                    onPress={() => handleAcceptRequest(peer._id, peer.requestId)}
                    disabled={isBusy}
                  >
                    <Text style={styles.acceptBtnText}>Accept</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.declineBtn, { backgroundColor: activeColors.surfaceAlt }]}
                    onPress={() => handleDeclineRequest(peer._id, peer.requestId)}
                    disabled={isBusy}
                  >
                    <Text style={[styles.declineBtnText, { color: activeColors.textSecondary }]}>Decline</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity
                  style={styles.addFriendBtn}
                  onPress={() => handleSendRequest(peer)}
                  disabled={isBusy}
                >
                  {isBusy ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="person-add-outline" size={14} color="#FFFFFF" />
                      <Text style={styles.addFriendBtnText}>Add Friend</Text>
                    </>
                  )}
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={[styles.messagePillBtn, { borderColor: cardBorder, backgroundColor: activeColors.surfaceAlt }]}
                onPress={() => handleMessagePeer(peer)}
                disabled={isMsgBusy}
              >
                {isMsgBusy ? (
                  <ActivityIndicator size="small" color={activeColors.primary} />
                ) : (
                  <>
                    <Ionicons name="chatbubble-ellipses-outline" size={15} color={activeColors.primary} />
                    <Text style={[styles.messagePillText, { color: activeColors.primary }]}>Message</Text>
                  </>
                )}
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    );
  };

  const renderRequestsTab = () => {
    const sections = [];
    if (incomingRequests.length > 0) {
      sections.push({ key: 'in-hdr', isHeader: true, title: `Incoming Requests (${incomingRequests.length})` });
      incomingRequests.forEach((r) => sections.push({ key: `in-${r._id}`, reqType: 'in', req: r }));
    }
    if (outgoingRequests.length > 0) {
      sections.push({ key: 'out-hdr', isHeader: true, title: `Sent Requests (${outgoingRequests.length})` });
      outgoingRequests.forEach((r) => sections.push({ key: `out-${r._id}`, reqType: 'out', req: r }));
    }

    return (
      <FlatList
        data={sections}
        keyExtractor={(item) => item.key}
        contentContainerStyle={styles.listContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
        renderItem={({ item }) => {
          if (item.isHeader) {
            return <Text style={[styles.sectionHeader, { color: activeColors.text }]}>{item.title}</Text>;
          }
          const peer = item.req.user;
          if (item.reqType === 'in') {
            return renderPeerCard(
              peer,
              <>
                <TouchableOpacity
                  style={[styles.acceptBtn, { flex: 1 }]}
                  onPress={() => handleAcceptRequest(peer._id, item.req._id)}
                  disabled={Boolean(busyIds[peer._id] || busyIds[item.req._id])}
                >
                  <Text style={styles.acceptBtnText}>Accept</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.declineBtn, { flex: 1, backgroundColor: activeColors.surfaceAlt }]}
                  onPress={() => handleDeclineRequest(peer._id, item.req._id)}
                  disabled={Boolean(busyIds[peer._id] || busyIds[item.req._id])}
                >
                  <Text style={[styles.declineBtnText, { color: activeColors.textSecondary }]}>Decline</Text>
                </TouchableOpacity>
              </>
            );
          }
          return renderPeerCard(
            peer,
            <>
              <TouchableOpacity
                style={[styles.pendingBtn, { flex: 1, backgroundColor: activeColors.surfaceAlt, borderColor: cardBorder }]}
                onPress={() => handleCancelRequest(peer._id, item.req._id)}
                disabled={Boolean(busyIds[peer._id] || busyIds[item.req._id])}
              >
                <Text style={[styles.pendingBtnText, { color: activeColors.textSecondary }]}>Cancel Sent Request</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.messagePillBtn, { borderColor: cardBorder, backgroundColor: activeColors.surfaceAlt }]}
                onPress={() => handleMessagePeer(peer)}
              >
                <Ionicons name="chatbubble-ellipses-outline" size={15} color={activeColors.primary} />
                <Text style={[styles.messagePillText, { color: activeColors.primary }]}>Message</Text>
              </TouchableOpacity>
            </>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons name="person-add-outline" size={44} color={colors.textTertiary} />
            <Text style={[styles.emptyTitle, { color: activeColors.text }]}>No Pending Requests</Text>
            <Text style={[styles.emptySub, { color: activeColors.textSecondary }]}>
              Search by Roll Number (e.g. FA23-BCS-029) under Find People to connect with classmates.
            </Text>
          </View>
        }
      />
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: pageBg }]} edges={['top', 'bottom']}>
      {/* Top Header */}
      <View style={[styles.header, { backgroundColor: cardBg, borderBottomColor: cardBorder }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerIconBtn}>
          <Feather name="arrow-left" size={22} color={activeColors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 8 }}>
          <Text style={[styles.headerTitle, { color: activeColors.text }]}>Campus Directory</Text>
          <Text style={[styles.headerSub, { color: activeColors.textSecondary }]}>
            Search students by Roll No. or name
          </Text>
        </View>
        <TouchableOpacity
          style={styles.newGroupHeaderBtn}
          onPress={() => navigation.navigate('CreateGroup')}
          activeOpacity={0.85}
        >
          <Ionicons name="people-outline" size={17} color="#FFFFFF" />
          <Text style={styles.newGroupHeaderText}>New Group</Text>
        </TouchableOpacity>
      </View>

      {/* Search Bar */}
      {activeTab === 'find' && (
        <View style={[styles.searchBoxWrap, { backgroundColor: cardBg, borderBottomColor: cardBorder }]}>
          <View style={[styles.searchPill, { backgroundColor: isDark ? '#0F172A' : '#F1F5F9', borderColor: cardBorder }]}>
            <Feather name="search" size={18} color={activeColors.textSecondary} />
            <TextInput
              style={[styles.searchInput, { color: activeColors.text }]}
              placeholder="Search by name, roll number (e.g. FA23-BCS-029), or department..."
              placeholderTextColor={colors.textTertiary}
              value={search}
              onChangeText={handleSearchChange}
              autoCapitalize="none"
            />
            {search.length > 0 && (
              <TouchableOpacity onPress={() => handleSearchChange('')}>
                <Feather name="x" size={16} color={activeColors.textSecondary} />
              </TouchableOpacity>
            )}
          </View>
        </View>
      )}

      {/* Segmented Tabs */}
      <View style={[styles.tabsBar, { backgroundColor: cardBg, borderBottomColor: cardBorder }]}>
        {[
          { key: 'find', label: 'Find People' },
          { key: 'friends', label: `Friends (${friends.length})` },
          { key: 'requests', label: `Requests (${incomingRequests.length})`, badge: incomingRequests.length },
        ].map((tab) => {
          const isSelected = activeTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              style={[
                styles.tabPill,
                { backgroundColor: activeColors.surfaceAlt },
                isSelected && { backgroundColor: isDark ? activeColors.primary : '#181A1F' },
              ]}
              onPress={() => setActiveTab(tab.key)}
            >
              <Text style={[styles.tabText, { color: activeColors.textSecondary }, isSelected && styles.tabTextActive]}>{tab.label}</Text>
              {tab.badge > 0 && !isSelected ? <View style={styles.tabDot} /> : null}
            </TouchableOpacity>
          );
        })}
      </View>

      {activeTab === 'find' ? (
        loadingSearch && searchResults.length === 0 ? (
          <View style={styles.centerLoader}>
            <ActivityIndicator size="large" color={activeColors.primary} />
          </View>
        ) : searchError && searchResults.length === 0 ? (
          <View style={styles.emptyBox}>
            <Feather name="wifi-off" size={44} color={activeColors.textSecondary} />
            <Text style={[styles.emptyTitle, { color: activeColors.text }]}>Could not load directory</Text>
            <Text style={[styles.emptySub, { color: activeColors.textSecondary }]}>{searchError}</Text>
            <TouchableOpacity
              style={[styles.addFriendBtn, { flex: 0, paddingHorizontal: 22, marginTop: 14 }]}
              onPress={() => fetchSearch(search)}
            >
              <Feather name="refresh-cw" size={14} color="#FFFFFF" />
              <Text style={styles.addFriendBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <FlatList
            data={searchResults}
            keyExtractor={(item) => item._id}
            renderItem={({ item }) => renderPeerCard(item)}
            contentContainerStyle={styles.listContent}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={activeColors.primary} />}
            ListHeaderComponent={
              <Text style={[styles.sectionHeader, { color: activeColors.text }]}>
                {search.trim()
                  ? `Matching Students (${searchResults.length})`
                  : `All Registered Students (${totalStudents || searchResults.length})`}
              </Text>
            }
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Feather name="users" size={44} color={activeColors.textTertiary} />
                <Text style={[styles.emptyTitle, { color: activeColors.text }]}>No Students Found</Text>
                <Text style={[styles.emptySub, { color: activeColors.textSecondary }]}>
                  Try searching another Roll Number (e.g. FA23-BCS-029) or student name.
                </Text>
              </View>
            }
          />
        )
      ) : activeTab === 'friends' ? (
        loadingFriends && friends.length === 0 ? (
          <View style={styles.centerLoader}>
            <ActivityIndicator size="large" color={activeColors.primary} />
          </View>
        ) : (
          <FlatList
            data={friends}
            keyExtractor={(item) => item._id}
            renderItem={({ item }) => renderPeerCard(item)}
            contentContainerStyle={styles.listContent}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={activeColors.primary} />}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Ionicons name="people-outline" size={44} color={colors.textTertiary} />
                <Text style={[styles.emptyTitle, { color: activeColors.text }]}>No Friends Yet</Text>
                <Text style={[styles.emptySub, { color: activeColors.textSecondary }]}>
                  Switch to Find People to add classmates by their Roll Number.
                </Text>
              </View>
            }
          />
        )
      ) : (
        renderRequestsTab()
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  headerIconBtn: { padding: 6 },
  headerTitle: { fontSize: 18, fontWeight: '800' },
  headerSub: { fontSize: 12, marginTop: 1 },
  newGroupHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.full,
  },
  newGroupHeaderText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  searchBoxWrap: { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1 },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  searchInput: { flex: 1, fontSize: 14, paddingVertical: 0 },
  tabsBar: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
    borderBottomWidth: 1,
  },
  tabPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: radii.full,
    backgroundColor: '#F1F5F9',
    gap: 5,
  },
  tabPillActive: { backgroundColor: '#181A1F' },
  tabText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  tabTextActive: { color: '#FFFFFF' },
  tabDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#EF4444' },
  centerLoader: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  listContent: { padding: 16, gap: 12, paddingBottom: 40 },
  sectionHeader: { fontSize: 13, fontWeight: '800', marginTop: 4, marginBottom: 4 },
  peerCard: {
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
  },
  peerMainRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatarWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarLetter: { fontSize: 18, fontWeight: '800', color: '#1D4ED8' },
  nameRollRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  peerName: { fontSize: 15, fontWeight: '700', flexShrink: 1 },
  rollBadge: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  rollBadgeText: { fontSize: 10, fontWeight: '800', color: '#1D4ED8' },
  peerMeta: { fontSize: 12, marginTop: 3 },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  addFriendBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingVertical: 9,
    borderRadius: radii.full,
  },
  addFriendBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  friendsBadgeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingVertical: 9,
    borderRadius: radii.full,
  },
  friendsBadgeText: { color: '#059669', fontSize: 13, fontWeight: '700' },
  pendingBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingVertical: 9,
    borderRadius: radii.full,
  },
  pendingBtnText: { color: '#475569', fontSize: 13, fontWeight: '700' },
  acceptBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#10B981',
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: radii.full,
  },
  acceptBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  declineBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F9',
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: radii.full,
  },
  declineBtnText: { color: '#475569', fontSize: 13, fontWeight: '700' },
  messagePillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: radii.full,
    borderWidth: 1,
    backgroundColor: '#FFFFFF',
  },
  messagePillText: { color: colors.primary, fontSize: 13, fontWeight: '700' },
  emptyBox: { alignItems: 'center', justifyContent: 'center', paddingVertical: 64, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 16, fontWeight: '700', marginTop: 12 },
  emptySub: { fontSize: 13, textAlign: 'center', marginTop: 4, lineHeight: 19 },
});
