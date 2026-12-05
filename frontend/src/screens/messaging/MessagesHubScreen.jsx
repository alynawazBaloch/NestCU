import { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  RefreshControl
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import { Feather, Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { colors, spacing, typography, radii } from '../../theme';
import { useTheme } from '../../context/ThemeContext';
import api, { resolveMediaUrl } from '../../utils/api';
import { fetchWithCache, invalidateCache } from '../../utils/queryCache';
import { useAuthStore } from '../../store/authStore';
import { useSocket } from '../../context/SocketContext';
import { useTabBarScroll } from '../../context/TabBarScrollContext';

export default function MessagesHubScreen({ route, navigation }) {
  const currentUser = useAuthStore(state => state.user);
  const setUnreadMessagesCount = useAuthStore(state => state.setUnreadMessagesCount);
  const { isDark, colors: themeColors } = useTheme();
  const { on, off } = useSocket();
  const { handleTabBarScroll } = useTabBarScroll();

  const isFocused = useIsFocused();
  const [loading, setLoading] = useState(true);
  const [conversations, setConversations] = useState([]);
  const [search, setSearch] = useState('');
  const initialTabParam = route?.params?.initialTab;
  const [activeFilter, setActiveFilter] = useState(
    ['all', 'direct', 'groups', 'requests'].includes(initialTabParam) ? initialTabParam : 'all'
  ); // 'all' | 'direct' | 'groups' | 'requests'
  const [pendingRequestsCount, setPendingRequestsCount] = useState(0);
  const [groupInvites, setGroupInvites] = useState([]);
  const [busyInviteId, setBusyInviteId] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [failedAvatars, setFailedAvatars] = useState({});

  const syncUnreadTotal = (convList) => {
    const myId = (currentUser?._id || currentUser?.id)?.toString();
    if (!myId) return;
    const total = (convList || []).reduce((sum, conv) => {
      const count = conv?.unreadCounts?.[myId] || 0;
      return sum + (typeof count === 'number' ? count : 0);
    }, 0);
    setUnreadMessagesCount(total);
  };

  const fetchConversations = async () => {
    try {
      await fetchWithCache(
        'conversations:list',
        async () => {
          const res = await api.get('/conversations');
          return res.data.conversations || [];
        },
        {
          onData: (convs) => {
            const list = Array.isArray(convs) ? convs : [];
            setConversations(list);
            syncUnreadTotal(list);
            setLoading(false);
          },
        }
      );
    } catch (err) {
      console.error('Error fetching conversations:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const fetchPendingFriendCount = async () => {
    try {
      const res = await api.get('/friends');
      const incoming = Array.isArray(res.data?.incomingRequests) ? res.data.incomingRequests : [];
      setPendingRequestsCount(incoming.length);
    } catch {
      // Non-blocking badge sync
    }
  };

  const fetchGroupInvites = async () => {
    try {
      const res = await api.get('/conversations/group-invites');
      setGroupInvites(Array.isArray(res.data?.invites) ? res.data.invites : []);
    } catch {
      // Non-blocking group invite sync
    }
  };

  useEffect(() => {
    const reqTab = route?.params?.initialTab;
    if (reqTab && ['all', 'direct', 'groups', 'requests'].includes(reqTab)) {
      setActiveFilter(reqTab);
    }
  }, [route?.params?.initialTab]);

  useEffect(() => {
    if (isFocused) {
      fetchConversations();
      fetchPendingFriendCount();
      fetchGroupInvites();
    }
  }, [isFocused]);

  useEffect(() => {
    fetchConversations();
    fetchPendingFriendCount();
    fetchGroupInvites();

    // Listen to real-time message events to update preview
    const handleNewMessage = (msg) => {
      setConversations(prevConvs => {
        const convIdx = prevConvs.findIndex(c => c._id === msg.conversation);

        if (convIdx !== -1) {
          const updatedConvs = [...prevConvs];
          const conv = { ...updatedConvs[convIdx] };

          conv.lastMessage = {
            text: msg.text || (msg.type === 'audio' || msg.audioUrl ? '🎤 Voice message' : msg.attachment ? 'Sent a photo' : ''),
            sender: msg.sender?._id || msg.sender,
            senderName: msg.sender?.name,
            createdAt: msg.createdAt
          };

          const senderId = (msg.sender?._id || msg.sender)?.toString();
          const myIdStr = (currentUser?._id || currentUser?.id)?.toString();
          if (senderId && myIdStr && senderId !== myIdStr) {
            const currentUnread = conv.unreadCounts?.[myIdStr] || 0;
            conv.unreadCounts = {
              ...(conv.unreadCounts || {}),
              [myIdStr]: currentUnread + 1
            };
          }

          updatedConvs.splice(convIdx, 1);
          updatedConvs.unshift(conv);
          return updatedConvs;
        } else {
          fetchConversations();
          return prevConvs;
        }
      });
    };

    const handleGroupOrConvChange = () => {
      fetchConversations();
      fetchGroupInvites();
    };
    const handleFriendUpdate = () => fetchPendingFriendCount();
    const handleGroupInviteChange = () => fetchGroupInvites();

    on('message:new', handleNewMessage);
    on('conversation:updated', handleGroupOrConvChange);
    on('message:edited', handleGroupOrConvChange);
    on('message:deleted_everyone', handleGroupOrConvChange);
    on('conversation:new', handleGroupOrConvChange);
    on('conversation:request_accepted', handleGroupOrConvChange);
    on('conversation:request_declined', handleGroupOrConvChange);
    on('group:updated', handleGroupOrConvChange);
    on('group:removed', handleGroupOrConvChange);
    on('group:deleted', handleGroupOrConvChange);
    on('group:invite', handleGroupInviteChange);
    on('group:invite_accepted', handleGroupOrConvChange);
    on('group:invite_rejected', handleGroupInviteChange);
    on('group:invite_cancelled', handleGroupInviteChange);
    on('friend:request', handleFriendUpdate);
    on('friend:accepted', handleFriendUpdate);

    return () => {
      off('message:new', handleNewMessage);
      off('conversation:updated', handleGroupOrConvChange);
      off('message:edited', handleGroupOrConvChange);
      off('message:deleted_everyone', handleGroupOrConvChange);
      off('conversation:new', handleGroupOrConvChange);
      off('conversation:request_accepted', handleGroupOrConvChange);
      off('conversation:request_declined', handleGroupOrConvChange);
      off('group:updated', handleGroupOrConvChange);
      off('group:removed', handleGroupOrConvChange);
      off('group:deleted', handleGroupOrConvChange);
      off('group:invite', handleGroupInviteChange);
      off('group:invite_accepted', handleGroupOrConvChange);
      off('group:invite_rejected', handleGroupInviteChange);
      off('group:invite_cancelled', handleGroupInviteChange);
      off('friend:request', handleFriendUpdate);
      off('friend:accepted', handleFriendUpdate);
    };
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    fetchConversations();
    fetchPendingFriendCount();
    fetchGroupInvites();
  };

  const handleAcceptGroupInvite = async (invite) => {
    if (!invite?._id || busyInviteId) return;
    setBusyInviteId(invite._id);
    try {
      const res = await api.post(`/conversations/group-invites/${invite._id}/accept`);
      setGroupInvites((prev) => prev.filter((item) => item._id !== invite._id));
      invalidateCache('conversations:list');
      fetchConversations();
      const conv = res.data?.conversation;
      if (conv?._id) {
        navigation.navigate('Chat', {
          conversationId: conv._id,
          conversation: conv,
        });
      }
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Could not accept group invitation.');
    } finally {
      setBusyInviteId(null);
    }
  };

  const handleRejectGroupInvite = async (invite) => {
    if (!invite?._id || busyInviteId) return;
    setBusyInviteId(invite._id);
    try {
      await api.post(`/conversations/group-invites/${invite._id}/reject`);
      setGroupInvites((prev) => prev.filter((item) => item._id !== invite._id));
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Could not reject group invitation.');
    } finally {
      setBusyInviteId(null);
    }
  };

  const handleDelete = (convId) => {
    Alert.alert(
      'Delete Conversation',
      'Are you sure you want to delete this conversation? This will delete it for you.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/conversations/${convId}`);
              setConversations(prev => prev.filter(c => c._id !== convId));
            } catch (err) {
              console.error('Failed to delete conversation:', err);
              Alert.alert('Error', 'Failed to delete conversation.');
            }
          }
        }
      ]
    );
  };

  const renderContextIcon = (module) => {
    switch (module) {
      case 'ride': return <Feather name="navigation" size={10} color={colors.primary} style={{ marginRight: 3 }} />;
      case 'book': return <Feather name="book" size={10} color={colors.primary} style={{ marginRight: 3 }} />;
      case 'tech': return <Feather name="cpu" size={10} color={colors.primary} style={{ marginRight: 3 }} />;
      case 'hostel': return <Feather name="home" size={10} color={colors.primary} style={{ marginRight: 3 }} />;
      default: return null;
    }
  };

  const getRecipient = (conv) => {
    const myId = (currentUser?._id || currentUser?.id)?.toString();
    return conv.participants?.find(p => (p?._id || p?.id)?.toString() !== myId);
  };

  const getFormattedTime = (dateStr) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    const now = new Date();

    // If today, show time
    if (date.toDateString() === now.toDateString()) {
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }

    // Otherwise show date
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  const myIdStr = (currentUser?._id || currentUser?.id)?.toString() || '';
  const isIncomingMsgRequest = (conv) => {
    const reqBy = (conv?.requestedBy?._id || conv?.requestedBy)?.toString();
    return !conv?.isGroup && conv?.requestStatus === 'pending' && Boolean(reqBy) && reqBy !== myIdStr;
  };
  const isOutgoingMsgRequest = (conv) => {
    const reqBy = (conv?.requestedBy?._id || conv?.requestedBy)?.toString();
    return !conv?.isGroup && conv?.requestStatus === 'pending' && Boolean(reqBy) && reqBy === myIdStr;
  };
  const incomingMsgRequestsCount = conversations.filter(isIncomingMsgRequest).length;
  const totalRequestsCount = incomingMsgRequestsCount + groupInvites.length;

  const getContextBadgeLabel = (mod) => {
    switch (mod) {
      case 'ride': return '🚗 Ride';
      case 'hostel': return '🏠 Hostel';
      case 'book': return '📚 Book';
      case 'tech': return '💻 Tech';
      default: return null;
    }
  };

  const filteredConversations = conversations.filter(conv => {
    const incomingReq = isIncomingMsgRequest(conv);
    if (conv.requestStatus === 'declined' && (conv.requestedBy?._id || conv.requestedBy)?.toString() !== myIdStr) {
      return false;
    }
    if (activeFilter === 'requests') {
      if (!incomingReq) return false;
    } else {
      if (incomingReq) return false;
      if (activeFilter === 'groups' && !conv.isGroup) return false;
      if (activeFilter === 'direct' && conv.isGroup) return false;
    }

    const q = search.trim().toLowerCase();
    if (!q) return true;
    if (conv.isGroup) {
      return (conv.groupName || '').toLowerCase().includes(q);
    }
    const recipient = getRecipient(conv);
    return (
      recipient?.name?.toLowerCase().includes(q) ||
      recipient?.rollNumber?.toLowerCase().includes(q)
    );
  });

  const renderConversationRow = ({ item }) => {
    const myId = (currentUser?._id || currentUser?.id)?.toString();
    const unreadCount = item.unreadCounts?.[myId] || 0;
    const isUnread = unreadCount > 0;
    const lastSenderObj = item.lastMessage?.sender && typeof item.lastMessage.sender === 'object'
      ? item.lastMessage.sender
      : null;
    const lastSenderId = (lastSenderObj?._id || item.lastMessage?.sender)?.toString();
    const isLastMsgMine = Boolean(lastSenderId && myId && lastSenderId === myId);

    if (item.isGroup) {
      const groupAvatarUri = !failedAvatars[`grp-${item._id}`] ? resolveMediaUrl(item.groupAvatar) : null;
      const senderFirstName =
        item.lastMessage?.senderName?.split(' ')[0] ||
        lastSenderObj?.name?.split(' ')[0] ||
        '';
      const rawPreview = item.lastMessage?.text || (item.lastMessage?.createdAt ? 'Sent a photo' : 'Group created');
      const groupPreview = isLastMsgMine
        ? `You: ${rawPreview}`
        : senderFirstName
          ? `${senderFirstName}: ${rawPreview}`
          : rawPreview;

      const isCreator = item.createdBy && ((item.createdBy?._id || item.createdBy)?.toString() === myId);

      return (
        <View style={[styles.rowContainer, { backgroundColor: themeColors.card, borderBottomColor: themeColors.border }]}>
          <TouchableOpacity
            style={styles.rowMain}
            onPress={() => navigation.navigate('Chat', {
              conversationId: item._id,
              conversation: item,
            })}
            activeOpacity={0.7}
          >
            <View style={[styles.avatarContainer, isUnread && styles.avatarUnreadRing]}>
              <View style={[styles.avatar, { backgroundColor: isDark ? 'rgba(5, 150, 105, 0.2)' : '#ECFDF5' }]}>
                {groupAvatarUri ? (
                  <ExpoImage
                    source={{ uri: groupAvatarUri }}
                    style={styles.avatarImage}
                    contentFit="cover"
                    transition={200}
                    onError={() => setFailedAvatars(prev => ({ ...prev, [`grp-${item._id}`]: true }))}
                  />
                ) : (
                  <Ionicons name="people-outline" size={20} color="#059669" />
                )}
              </View>
            </View>

            <View style={{ flex: 1 }}>
              <View style={styles.rowHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, marginRight: 8 }}>
                  <Text style={[styles.nameText, { color: themeColors.text }, isUnread && styles.nameUnread]} numberOfLines={1}>
                    {item.groupName || 'Campus Group'}
                  </Text>
                  <View style={[styles.groupBadgeChip, { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.18)' : '#ECFDF5', borderColor: isDark ? 'rgba(16, 185, 129, 0.35)' : '#A7F3D0' }]}>
                    <Text style={styles.groupBadgeChipText}>GROUP</Text>
                  </View>
                </View>
                <Text style={[styles.timeText, { color: themeColors.textSecondary }]}>{getFormattedTime(item.lastMessage?.createdAt || item.updatedAt)}</Text>
              </View>

              <View style={styles.rowBody}>
                <Text style={[styles.previewText, { color: isUnread ? themeColors.text : themeColors.textSecondary }, isUnread && styles.previewUnread]} numberOfLines={1}>
                  {groupPreview}
                </Text>
                <View style={styles.indicators}>
                  {isUnread && (
                    <View style={styles.unreadBadge}>
                      <Text style={styles.unreadBadgeText}>{unreadCount}</Text>
                    </View>
                  )}
                </View>
              </View>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.deleteBtn}
            onPress={() => {
              if (isCreator) {
                handleDelete(item._id);
              } else {
                navigation.navigate('GroupInfo', { conversationId: item._id, initialConversation: item });
              }
            }}
          >
            <Feather name={isCreator ? 'trash-2' : 'info'} size={18} color={themeColors.textSecondary} />
          </TouchableOpacity>
        </View>
      );
    }

    const recipient = getRecipient(item);
    if (!recipient) return null;

    const recipientIdStr = (recipient._id || recipient.id)?.toString();
    const avatarUri = !failedAvatars[recipientIdStr] ? resolveMediaUrl(recipient.avatarUrl) : null;
    const workCtx = item.contextType && item.contextType !== 'general' ? item.contextType : item.context?.module;
    const workCtxLabel = getContextBadgeLabel(workCtx);
    const outgoingReq = isOutgoingMsgRequest(item);
    const incomingReq = isIncomingMsgRequest(item);

    return (
      <View style={[styles.rowContainer, { backgroundColor: themeColors.card, borderBottomColor: themeColors.border }]}>
        <TouchableOpacity
          style={styles.rowMain}
          onPress={() => navigation.navigate('Chat', {
            conversationId: item._id,
            conversation: item,
            recipientId: recipient._id,
            recipientName: recipient.name,
            recipientAvatar: recipient.avatarUrl,
            context: item.context
          })}
          activeOpacity={0.7}
        >
          {/* Avatar with blue ring if unread */}
          <View style={[styles.avatarContainer, isUnread && styles.avatarUnreadRing]}>
            <View style={[styles.avatar, { backgroundColor: isDark ? 'rgba(37, 99, 235, 0.22)' : colors.primaryLight }]}>
              {avatarUri ? (
                <ExpoImage
                  source={{ uri: avatarUri }}
                  style={styles.avatarImage}
                  contentFit="cover"
                  transition={200}
                  onError={() => setFailedAvatars(prev => ({ ...prev, [recipientIdStr]: true }))}
                />
              ) : (
                <Text style={styles.avatarText}>{recipient.name?.charAt(0)?.toUpperCase()}</Text>
              )}
            </View>
          </View>

          {/* Details */}
          <View style={{ flex: 1 }}>
            <View style={styles.rowHeader}>
              <Text style={[styles.nameText, { color: themeColors.text }, isUnread && styles.nameUnread]}>{recipient.name}</Text>
              <Text style={[styles.timeText, { color: themeColors.textSecondary }]}>{getFormattedTime(item.lastMessage?.createdAt || item.updatedAt)}</Text>
            </View>

            <View style={styles.rowBody}>
              <Text style={[styles.previewText, { color: isUnread ? themeColors.text : themeColors.textSecondary }, isUnread && styles.previewUnread]} numberOfLines={1}>
                {isLastMsgMine ? 'You: ' : ''}{item.lastMessage?.text || (item.lastMessage?.createdAt ? 'Sent a photo' : 'No messages yet')}
              </Text>

              {/* Unread badge, Message Request Status & Work Context Chip */}
              <View style={styles.indicators}>
                {outgoingReq ? (
                  <View style={[styles.requestSentChip, { backgroundColor: themeColors.surfaceAlt, borderColor: themeColors.border }]}>
                    <Text style={[styles.requestSentChipText, { color: themeColors.textSecondary }]}>Request Sent</Text>
                  </View>
                ) : incomingReq ? (
                  <View style={[styles.incomingReqChip, { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.2)' : '#FEF3C7', borderColor: isDark ? 'rgba(245, 158, 11, 0.4)' : '#FCD34D' }]}>
                    <Text style={[styles.incomingReqChipText, { color: isDark ? '#FBBF24' : '#B45309' }]}>Message Request</Text>
                  </View>
                ) : workCtxLabel ? (
                  <View style={[styles.contextChip, { backgroundColor: themeColors.surfaceAlt }]}>
                    <Text style={styles.contextChipText}>{workCtxLabel}</Text>
                  </View>
                ) : item.context?.module ? (
                  <View style={[styles.contextChip, { backgroundColor: themeColors.surfaceAlt }]}>
                    {renderContextIcon(item.context.module)}
                    <Text style={styles.contextChipText}>{item.context.module.toUpperCase()}</Text>
                  </View>
                ) : null}

                {isUnread && (
                  <View style={styles.unreadBadge}>
                    <Text style={styles.unreadBadgeText}>{unreadCount}</Text>
                  </View>
                )}
              </View>
            </View>
          </View>
        </TouchableOpacity>

        {/* Delete Action Icon */}
        <TouchableOpacity style={styles.deleteBtn} onPress={() => handleDelete(item._id)}>
          <Feather name="trash-2" size={18} color={themeColors.textSecondary} />
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: themeColors.background }]}>
      {/* Top Action Header: Find People / Friends + New Group */}
      <View style={[styles.topHeader, { backgroundColor: themeColors.surface }]}>
        <Text style={[styles.headerBrandTitle, { color: themeColors.text }]}>Messages</Text>
        <View style={styles.headerActionBtns}>
          <TouchableOpacity
            style={[styles.directoryPillBtn, { backgroundColor: isDark ? 'rgba(37, 99, 235, 0.2)' : '#EFF6FF', borderColor: isDark ? 'rgba(59, 130, 246, 0.4)' : '#BFDBFE' }]}
            onPress={() => navigation.navigate('PeopleDirectory', { initialTab: pendingRequestsCount > 0 ? 'requests' : 'find' })}
            activeOpacity={0.85}
          >
            <Ionicons name="person-add-outline" size={15} color={themeColors.primary} />
            <Text style={[styles.directoryPillText, { color: themeColors.primary }]}>Find People</Text>
            {pendingRequestsCount > 0 && (
              <View style={styles.reqBadge}>
                <Text style={styles.reqBadgeText}>{pendingRequestsCount}</Text>
              </View>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.newGroupBtn}
            onPress={() => navigation.navigate('CreateGroup')}
            activeOpacity={0.85}
          >
            <Ionicons name="people-outline" size={16} color="#FFFFFF" />
            <Text style={styles.newGroupBtnText}>New Group</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Search & Filter Header */}
      <View style={[styles.searchContainer, { borderBottomColor: themeColors.border, backgroundColor: themeColors.surface }]}>
        <View style={[styles.searchWrapper, { backgroundColor: themeColors.inputBg, borderColor: themeColors.border, borderWidth: 1 }]}>
          <Feather name="search" size={18} color={themeColors.textSecondary} />
          <TextInput
            placeholder="Search chats, Roll No., or groups..."
            value={search}
            onChangeText={setSearch}
            style={[styles.searchInput, { color: themeColors.text }]}
            placeholderTextColor={themeColors.textSecondary}
          />
        </View>
        <View style={styles.filterRow}>
          {[
            { key: 'all', label: 'All' },
            { key: 'direct', label: 'Direct' },
            { key: 'groups', label: 'Groups' },
            {
              key: 'requests',
              label: totalRequestsCount > 0 ? `Requests (${totalRequestsCount})` : 'Requests',
              badge: totalRequestsCount,
            },
          ].map((f) => (
            <TouchableOpacity
              key={f.key}
              style={[
                styles.filterChip,
                { backgroundColor: isDark ? '#0F172A' : '#F1F5F9' },
                activeFilter === f.key && { backgroundColor: isDark ? themeColors.primary : '#181A1F' },
              ]}
              onPress={() => setActiveFilter(f.key)}
            >
              <Text
                style={[
                  styles.filterChipText,
                  { color: themeColors.textSecondary },
                  activeFilter === f.key && styles.filterChipTextActive,
                ]}
              >
                {f.label}
              </Text>
              {f.badge > 0 && activeFilter !== f.key ? <View style={styles.filterReqDot} /> : null}
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={themeColors.primary} />
        </View>
      ) : (
        <FlatList
          data={filteredConversations}
          keyExtractor={(item) => item._id}
          renderItem={renderConversationRow}
          contentContainerStyle={styles.listContent}
          onScroll={handleTabBarScroll}
          scrollEventThrottle={16}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={themeColors.primary} />}
          ListHeaderComponent={
            activeFilter === 'requests' && groupInvites.length > 0 ? (
              <View style={styles.invitesHeaderWrap}>
                <Text style={[styles.requestsSectionLabel, { color: themeColors.textSecondary }]}>
                  GROUP INVITATIONS ({groupInvites.length})
                </Text>
                {groupInvites.map((inv) => {
                  const grp = inv.conversation || {};
                  const inviter = inv.invitedBy || {};
                  const memberCount = Array.isArray(grp.participants) ? grp.participants.length : 1;
                  const grpAvatarUri = resolveMediaUrl(grp.groupAvatar);
                  const isBusy = busyInviteId === inv._id;

                  return (
                    <View key={inv._id} style={[styles.groupInviteCard, { backgroundColor: themeColors.card, borderColor: themeColors.border }]}>
                      <View style={styles.groupInviteTop}>
                        <View style={[styles.avatar, { backgroundColor: isDark ? 'rgba(5, 150, 105, 0.2)' : '#ECFDF5', width: 46, height: 46 }]}>
                          {grpAvatarUri ? (
                            <ExpoImage source={{ uri: grpAvatarUri }} style={styles.avatarImage} contentFit="cover" />
                          ) : (
                            <Ionicons name="people-outline" size={22} color="#059669" />
                          )}
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.groupInviteTitle, { color: themeColors.text }]} numberOfLines={1}>
                            {grp.groupName || 'Campus Group'}
                          </Text>
                          <Text style={[styles.groupInviteMeta, { color: themeColors.textSecondary }]}>
                            Invited by {inviter.name || 'A friend'}
                            {inviter.rollNumber ? ` (${inviter.rollNumber})` : ''} · {memberCount} member{memberCount === 1 ? '' : 's'}
                          </Text>
                          {grp.groupDescription ? (
                            <Text style={[styles.groupInviteDesc, { color: themeColors.textSecondary }]} numberOfLines={2}>
                              {grp.groupDescription}
                            </Text>
                          ) : null}
                        </View>
                      </View>

                      <View style={styles.groupInviteActions}>
                        <TouchableOpacity
                          style={[styles.acceptInviteBtn, isBusy && { opacity: 0.65 }]}
                          onPress={() => handleAcceptGroupInvite(inv)}
                          disabled={isBusy}
                          activeOpacity={0.85}
                        >
                          <Feather name="check" size={14} color="#FFFFFF" />
                          <Text style={styles.acceptInviteText}>{isBusy ? 'Joining...' : 'Accept'}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.rejectInviteBtn, isDark && { backgroundColor: 'rgba(220, 38, 38, 0.16)', borderColor: 'rgba(220, 38, 38, 0.4)' }, isBusy && { opacity: 0.65 }]}
                          onPress={() => handleRejectGroupInvite(inv)}
                          disabled={isBusy}
                          activeOpacity={0.85}
                        >
                          <Feather name="x" size={14} color="#DC2626" />
                          <Text style={styles.rejectInviteText}>Reject</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  );
                })}
                {filteredConversations.length > 0 && (
                  <Text style={[styles.requestsSectionLabel, { marginTop: 10, color: themeColors.textSecondary }]}>
                    DIRECT MESSAGE REQUESTS ({filteredConversations.length})
                  </Text>
                )}
              </View>
            ) : null
          }
          ListEmptyComponent={
            activeFilter === 'requests' && groupInvites.length > 0 ? null : (
              <View style={styles.emptyContainer}>
                <Feather name="message-square" size={48} color={themeColors.textTertiary} />
                <Text style={[styles.emptyTitle, { color: themeColors.text }]}>
                  {activeFilter === 'requests' ? 'No Requests' : 'No Conversations'}
                </Text>
                <Text style={[styles.emptySubtitle, { color: themeColors.textSecondary }]}>
                  {activeFilter === 'requests'
                    ? 'Group invitations and non-friend message requests appear here for your approval.'
                    : 'Start a chat from listings, Friends, or Find People!'}
                </Text>
              </View>
            )
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  topHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.base,
    paddingTop: 10,
    paddingBottom: 8,
    backgroundColor: colors.surface,
  },
  headerBrandTitle: { fontSize: 22, fontWeight: '800', color: colors.text },
  headerActionBtns: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  directoryPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radii.full,
  },
  directoryPillText: { fontSize: 12, fontWeight: '700', color: colors.primary },
  reqBadge: {
    backgroundColor: '#EF4444',
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  reqBadgeText: { color: '#FFFFFF', fontSize: 10, fontWeight: '800' },
  newGroupBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.primary,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: radii.full,
  },
  newGroupBtnText: { fontSize: 12, fontWeight: '700', color: '#FFFFFF' },
  searchContainer: { paddingHorizontal: spacing.base, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  filterRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: radii.full,
    backgroundColor: '#F1F5F9',
  },
  filterChipActive: { backgroundColor: '#181A1F' },
  filterChipText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  filterChipTextActive: { color: '#FFFFFF' },
  filterReqDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#F59E0B' },
  requestSentChip: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  requestSentChipText: { fontSize: 9, fontWeight: '700', color: '#475569' },
  incomingReqChip: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FCD34D',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  incomingReqChipText: { fontSize: 9, fontWeight: '800', color: '#B45309' },
  groupBadgeChip: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radii.full,
  },
  groupBadgeChipText: { fontSize: 9, fontWeight: '800', color: '#059669' },
  searchWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.background,
    borderRadius: radii.md,
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm
  },
  searchInput: { flex: 1, ...typography.body, color: colors.text },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  listContent: { paddingVertical: spacing.sm, paddingBottom: 118 },
  rowContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.base,
    padding: spacing.base
  },
  avatarContainer: {
    width: 48,
    height: 48,
    borderRadius: radii.full,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center'
  },
  avatarUnreadRing: { borderColor: colors.primary },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: radii.full,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden'
  },
  avatarImage: { width: '100%', height: '100%' },
  avatarText: { ...typography.h3, color: colors.primary, fontWeight: '700' },
  rowHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  nameText: { ...typography.body, fontWeight: '600', color: colors.text },
  nameUnread: { fontWeight: '700' },
  timeText: { fontSize: 10, color: colors.textSecondary },
  rowBody: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  previewText: { ...typography.bodySmall, color: colors.textSecondary, flex: 1, marginRight: spacing.md },
  previewUnread: { color: colors.text, fontWeight: '600' },

  indicators: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  contextChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.backgroundAlt,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.sm
  },
  contextChipText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.primary,
  },
  unreadBadge: {
    backgroundColor: colors.primary,
    borderRadius: radii.full,
    minWidth: 18,
    height: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4
  },
  unreadBadgeText: { fontSize: 9, fontWeight: '700', color: '#fff' },
  deleteBtn: { padding: spacing.lg },

  emptyContainer: { padding: spacing.xxl, alignItems: 'center', justifyContent: 'center', marginTop: 80 },
  emptyTitle: { ...typography.h3, color: colors.text, fontWeight: '700', marginTop: spacing.base },
  emptySubtitle: { ...typography.body, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.sm },
  invitesHeaderWrap: { paddingHorizontal: spacing.base, paddingTop: 10, paddingBottom: 4 },
  requestsSectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    color: '#64748B',
    marginBottom: 8,
  },
  groupInviteCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    marginBottom: 10,
  },
  groupInviteTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  groupInviteTitle: { fontSize: 15, fontWeight: '800', color: '#0F172A' },
  groupInviteMeta: { fontSize: 12, fontWeight: '600', color: '#475569', marginTop: 2 },
  groupInviteDesc: { fontSize: 12, color: '#64748B', marginTop: 4, lineHeight: 17 },
  groupInviteActions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  acceptInviteBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#059669',
    paddingVertical: 9,
    borderRadius: radii.full,
  },
  acceptInviteText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  rejectInviteBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingVertical: 9,
    borderRadius: radii.full,
  },
  rejectInviteText: { color: '#DC2626', fontSize: 13, fontWeight: '800' },
});
