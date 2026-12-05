import React, { useState, useEffect } from 'react';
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
import { Feather } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { colors, spacing, typography, radii } from '../../theme';
import api, { resolveMediaUrl } from '../../utils/api';
import { fetchWithCache } from '../../utils/queryCache';
import { useAuthStore } from '../../store/authStore';
import { useSocket } from '../../context/SocketContext';
import { useTabBarScroll } from '../../context/TabBarScrollContext';

export default function MessagesHubScreen({ navigation }) {
  const currentUser = useAuthStore(state => state.user);
  const setUnreadMessagesCount = useAuthStore(state => state.setUnreadMessagesCount);
  const { on, off } = useSocket();
  const { handleTabBarScroll } = useTabBarScroll();

  const isFocused = useIsFocused();
  const [loading, setLoading] = useState(true);
  const [conversations, setConversations] = useState([]);
  const [search, setSearch] = useState('');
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

  useEffect(() => {
    if (isFocused) {
      fetchConversations();
    }
  }, [isFocused]);

  useEffect(() => {
    fetchConversations();

    // Listen to real-time message events to update preview
    const handleNewMessage = (msg) => {
      setConversations(prevConvs => {
        // Find if conversation already exists in state
        const convIdx = prevConvs.findIndex(c => c._id === msg.conversation);

        if (convIdx !== -1) {
          const updatedConvs = [...prevConvs];
          const conv = { ...updatedConvs[convIdx] };

          conv.lastMessage = {
            text: msg.text || (msg.attachment ? 'Sent a photo' : ''),
            sender: msg.sender?._id || msg.sender,
            createdAt: msg.createdAt
          };

          // Increment unread count if message is not from me
          if (msg.sender?._id !== currentUser?._id && msg.sender !== currentUser?._id) {
            const currentUnread = conv.unreadCounts?.[currentUser._id] || 0;
            conv.unreadCounts = {
              ...(conv.unreadCounts || {}),
              [currentUser._id]: currentUnread + 1
            };
          }

          updatedConvs.splice(convIdx, 1); // remove
          updatedConvs.unshift(conv); // prepend to top
          return updatedConvs;
        } else {
          // If conversation is brand new, we fetch lists again
          fetchConversations();
          return prevConvs;
        }
      });
    };

    on('message:new', handleNewMessage);

    return () => {
      off('message:new', handleNewMessage);
    };
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    fetchConversations();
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

  const filteredConversations = conversations.filter(conv => {
    const recipient = getRecipient(conv);
    return recipient?.name?.toLowerCase().includes(search.toLowerCase());
  });

  const renderConversationRow = ({ item }) => {
    const recipient = getRecipient(item);
    if (!recipient) return null;

    const myId = (currentUser?._id || currentUser?.id)?.toString();
    const unreadCount = item.unreadCounts?.[myId] || 0;
    const isUnread = unreadCount > 0;
    const isLastMsgMine = (item.lastMessage?.sender?._id || item.lastMessage?.sender)?.toString() === myId;
    const recipientIdStr = (recipient._id || recipient.id)?.toString();
    const avatarUri = !failedAvatars[recipientIdStr] ? resolveMediaUrl(recipient.avatarUrl) : null;

    return (
      <View style={styles.rowContainer}>
        <TouchableOpacity
          style={styles.rowMain}
          onPress={() => navigation.navigate('Chat', {
            conversationId: item._id,
            recipientId: recipient._id,
            recipientName: recipient.name,
            recipientAvatar: recipient.avatarUrl,
            context: item.context
          })}
          activeOpacity={0.7}
        >
          {/* Avatar with blue ring if unread */}
          <View style={[styles.avatarContainer, isUnread && styles.avatarUnreadRing]}>
            <View style={styles.avatar}>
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
              <Text style={[styles.nameText, isUnread && styles.nameUnread]}>{recipient.name}</Text>
              <Text style={styles.timeText}>{getFormattedTime(item.lastMessage?.createdAt || item.updatedAt)}</Text>
            </View>

            <View style={styles.rowBody}>
              <Text style={[styles.previewText, isUnread && styles.previewUnread]} numberOfLines={1}>
                {isLastMsgMine ? 'You: ' : ''}{item.lastMessage?.text || (item.lastMessage?.createdAt ? 'Sent a photo' : 'No messages yet')}
              </Text>

              {/* Unread badge & Context Chip */}
              <View style={styles.indicators}>
                {item.context?.module ? (
                  <View style={styles.contextChip}>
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
          <Feather name="trash-2" size={18} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Search Header */}
      <View style={styles.searchContainer}>
        <View style={styles.searchWrapper}>
          <Feather name="search" size={20} color={colors.textSecondary} />
          <TextInput
            placeholder="Search conversations..."
            value={search}
            onChangeText={setSearch}
            style={styles.searchInput}
            placeholderTextColor={colors.textSecondary}
          />
        </View>
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={filteredConversations}
          keyExtractor={(item) => item._id}
          renderItem={renderConversationRow}
          contentContainerStyle={styles.listContent}
          onScroll={handleTabBarScroll}
          scrollEventThrottle={16}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Feather name="message-square" size={48} color={colors.textTertiary} />
              <Text style={styles.emptyTitle}>No Conversations</Text>
              <Text style={styles.emptySubtitle}>Start a chat from one of the listings or stubs!</Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  searchContainer: { padding: spacing.base, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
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
  emptySubtitle: { ...typography.body, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.sm }
});
