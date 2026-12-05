import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Alert
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import api from '../../utils/api';
import { typography, radii, shadows } from '../../theme';
import { useTheme } from '../../context/ThemeContext';
import { useAuthStore } from '../../store/authStore';
import { triggerHaptic } from '../../utils/haptics';

export default function NotificationsScreen({ navigation }) {
  const setUnreadNotificationsCount = useAuthStore((s) => s.setUnreadNotificationsCount);
  const { isDark, colors: activeColors } = useTheme();

  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);

  const fetchNotifications = async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true);
      else if (notifications.length === 0) setLoading(true);

      const res = await api.get('/notifications?limit=20');
      const items = res.data.notifications || [];
      setNotifications(items);
      setHasMore(res.data.hasMore || false);
      if (res.data.unreadCount !== undefined) {
        setUnreadNotificationsCount(res.data.unreadCount);
      }
    } catch (err) {
      console.error('Error fetching notifications:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
  }, []);

  const loadMore = async () => {
    if (loadingMore || !hasMore || notifications.length === 0) return;
    try {
      setLoadingMore(true);
      const lastId = notifications[notifications.length - 1]._id;
      const res = await api.get(`/notifications?before=${lastId}&limit=20`);
      const newItems = res.data.notifications || [];
      setNotifications(prev => [...prev, ...newItems]);
      setHasMore(res.data.hasMore || false);
    } catch (err) {
      console.error('Error loading more notifications:', err);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleMarkAllRead = async () => {
    triggerHaptic('light');
    try {
      await api.put('/notifications/read-all');
      setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
      setUnreadNotificationsCount(0);
    } catch (err) {
      Alert.alert('Error', 'Failed to mark all as read.');
    }
  };

  const handleClearRead = async () => {
    triggerHaptic('medium');
    try {
      await api.delete('/notifications');
      setNotifications(prev => prev.filter(n => !n.isRead));
    } catch (err) {
      Alert.alert('Error', 'Failed to clear read notifications.');
    }
  };

  const handleDeleteOne = async (id) => {
    triggerHaptic('light');
    try {
      await api.delete(`/notifications/${id}`);
      setNotifications(prev => prev.filter(n => n._id !== id));
    } catch (err) {
      Alert.alert('Error', 'Failed to remove notification.');
    }
  };

  const handleNotificationPress = async (item) => {
    triggerHaptic('selection');
    // Mark as read locally and on server
    if (!item.isRead) {
      setNotifications(prev =>
        prev.map(n => (n._id === item._id ? { ...n, isRead: true } : n))
      );
      useAuthStore.getState().decrementUnreadNotificationsCount();
      api.put(`/notifications/${item._id}/read`).catch(() => {});
    }

    const { module, type, refId, data } = item;
    const notifType = type || data?.type;

    try {
      if (notifType === 'friend_request') {
        navigation.navigate('PeopleDirectory', { initialTab: 'requests' });
        return;
      }
      if (notifType === 'friend_accepted') {
        navigation.navigate('PeopleDirectory', { initialTab: 'friends' });
        return;
      }
      if (notifType === 'group_invite' || notifType === 'message_request') {
        navigation.navigate('MainTab', { screen: 'Messages', params: { initialTab: 'requests' } });
        return;
      }

      if (!refId && !data?.conversationId && !data?.rideId && !data?.bookId && !data?.techItemId) {
        return;
      }

      if (module === 'rides' || data?.type === 'ride_request' || data?.type === 'ride_confirmed') {
        navigation.navigate('RideDetail', { id: refId || data?.rideId });
      } else if (module === 'messages' || data?.conversationId || notifType === 'chat_message') {
        navigation.navigate('Chat', {
          conversationId: refId || data?.conversationId,
          recipientName: item.actor?.name || 'Chat'
        });
      } else if (module === 'books' || data?.bookId) {
        navigation.navigate('BookDetail', { id: refId || data?.bookId });
      } else if (module === 'tech' || data?.techItemId) {
        navigation.navigate('TechItemDetail', { id: refId || data?.techItemId });
      } else if (module === 'hostels' || data?.hostelId) {
        navigation.navigate('HostelDetail', { id: refId || data?.hostelId });
      } else if (module === 'academic') {
        if (data?.questionId) {
          navigation.navigate('QuestionDetail', { id: data.questionId });
        } else if (data?.postId) {
          navigation.navigate('FYPPostDetail', { id: data.postId });
        } else if (data?.groupId) {
          navigation.navigate('StudyGroupChat', { id: data.groupId, name: item.title });
        }
      }
    } catch (navErr) {
      Alert.alert('Unavailable', 'This item is no longer available.');
    }
  };

  const getModuleIcon = (module) => {
    switch (module) {
      case 'rides': return { icon: 'navigation', color: '#2563EB', bg: '#EFF6FF' };
      case 'messages': return { icon: 'message-square', color: '#059669', bg: '#ECFDF5' };
      case 'friends': return { icon: 'user-plus', color: '#2563EB', bg: '#EFF6FF' };
      case 'books': return { icon: 'book', color: '#D97706', bg: '#FEF3C7' };
      case 'tech': return { icon: 'cpu', color: '#7C3AED', bg: '#F5F3FF' };
      case 'hostels': return { icon: 'home', color: '#0284C7', bg: '#E0F2FE' };
      case 'academic': return { icon: 'award', color: '#E11D48', bg: '#FFE4E6' };
      default: return { icon: 'bell', color: activeColors.primary, bg: '#F1F5F9' };
    }
  };

  const renderItem = ({ item }) => {
    const iconMeta = getModuleIcon(item.module);
    const hasActor = item.actor && item.actor.avatarUrl;

    return (
      <TouchableOpacity
        style={[
          styles.itemContainer,
          { backgroundColor: isDark ? activeColors.card : '#FFFFFF' },
          !item.isRead && styles.unreadContainer
        ]}
        activeOpacity={0.8}
        onPress={() => handleNotificationPress(item)}
      >
        <View style={styles.leftCol}>
          {hasActor ? (
            <ExpoImage source={{ uri: item.actor.avatarUrl }} style={styles.actorAvatar} />
          ) : (
            <View style={[styles.iconCircle, { backgroundColor: iconMeta.bg }]}>
              <Feather name={iconMeta.icon} size={20} color={iconMeta.color} />
            </View>
          )}
        </View>

        <View style={styles.midCol}>
          <View style={styles.titleRow}>
            <Text style={[styles.title, { color: activeColors.text }]} numberOfLines={1}>
              {item.title}
            </Text>
            {item.count > 1 && (
              <View style={styles.countBadge}>
                <Text style={styles.countText}>{item.count} updates</Text>
              </View>
            )}
          </View>
          <Text style={[styles.body, { color: activeColors.textSecondary }]} numberOfLines={2}>
            {item.body}
          </Text>
          <Text style={styles.timeText}>
            {new Date(item.createdAt).toLocaleDateString()} · {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </Text>
        </View>

        <View style={styles.rightCol}>
          {!item.isRead && <View style={styles.unreadDot} />}
          <TouchableOpacity
            style={styles.deleteBtn}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            onPress={() => handleDeleteOne(item._id)}
          >
            <Feather name="x" size={16} color={activeColors.textTertiary || '#94A3B8'} />
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: activeColors.background }]}>
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: isDark ? '#334155' : '#E2E8F0' }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Feather name="arrow-left" size={24} color={activeColors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: activeColors.text }]}>Notifications</Text>
        <View style={styles.headerActions}>
          <TouchableOpacity onPress={handleMarkAllRead} style={styles.headerBtn}>
            <Feather name="check-circle" size={20} color={activeColors.primary} />
          </TouchableOpacity>
          <TouchableOpacity onPress={handleClearRead} style={[styles.headerBtn, { marginLeft: 12 }]}>
            <Feather name="trash-2" size={20} color="#EF4444" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Main List */}
      {loading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={activeColors.primary} />
        </View>
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => item._id}
          renderItem={renderItem}
          contentContainerStyle={notifications.length === 0 ? styles.emptyListContent : styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchNotifications(true)}
              tintColor={activeColors.primary}
            />
          }
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footerLoader}>
                <ActivityIndicator size="small" color={activeColors.primary} />
              </View>
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <View style={[styles.emptyIconCircle, { backgroundColor: isDark ? '#1E293B' : '#F1F5F9' }]}>
                <Feather name="bell-off" size={42} color={activeColors.textSecondary} />
              </View>
              <Text style={[styles.emptyTitle, { color: activeColors.text }]}>No Notifications Yet</Text>
              <Text style={[styles.emptySubtitle, { color: activeColors.textSecondary }]}>
                You will be notified about ride updates, messages, inquiries, and campus alerts right here.
              </Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1
  },
  backBtn: {
    padding: 4
  },
  headerTitle: {
    ...typography.h3,
    fontSize: 18,
    fontWeight: '700'
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  headerBtn: {
    padding: 4
  },
  listContent: {
    paddingVertical: 8
  },
  emptyListContent: {
    flexGrow: 1
  },
  itemContainer: {
    flexDirection: 'row',
    padding: 14,
    marginHorizontal: 16,
    marginVertical: 4,
    borderRadius: radii.lg,
    alignItems: 'flex-start',
    ...shadows.sm
  },
  unreadContainer: {
    borderLeftWidth: 3,
    borderLeftColor: '#2563EB'
  },
  leftCol: {
    marginRight: 12
  },
  actorAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center'
  },
  midCol: {
    flex: 1
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2
  },
  title: {
    ...typography.bodyBold,
    fontSize: 15,
    flex: 1
  },
  countBadge: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.sm,
    marginLeft: 6
  },
  countText: {
    fontSize: 11,
    color: '#2563EB',
    fontWeight: '600'
  },
  body: {
    ...typography.caption,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 4
  },
  timeText: {
    fontSize: 11,
    color: '#94A3B8'
  },
  rightCol: {
    marginLeft: 8,
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 44
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#2563EB',
    marginBottom: 8
  },
  deleteBtn: {
    padding: 2
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center'
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32
  },
  emptyIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16
  },
  emptyTitle: {
    ...typography.h3,
    fontSize: 18,
    marginBottom: 8,
    textAlign: 'center'
  },
  emptySubtitle: {
    ...typography.caption,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20
  },
  footerLoader: {
    paddingVertical: 16,
    alignItems: 'center'
  }
});

