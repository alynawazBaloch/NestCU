import React, { useEffect, useContext, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSequence,
  withTiming
} from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useAuthStore } from '../../store/authStore';
import { SocketContext } from '../../context/SocketContext';
import api from '../../utils/api';
import { triggerHaptic } from '../../utils/haptics';
import { colors, radii } from '../../theme';

export default function NotificationBell({ color = colors.text, size = 22, style }) {
  const navigation = useNavigation();
  const socketContext = useContext(SocketContext);
  const unreadCount = useAuthStore(state => state.unreadNotificationsCount);
  const setUnreadCount = useAuthStore(state => state.setUnreadNotificationsCount);
  const incrementUnreadCount = useAuthStore(state => state.incrementUnreadNotificationsCount);

  const rotation = useSharedValue(0);

  const triggerShake = () => {
    rotation.value = withSequence(
      withTiming(-16, { duration: 60 }),
      withTiming(16, { duration: 80 }),
      withTiming(-12, { duration: 70 }),
      withTiming(12, { duration: 70 }),
      withTiming(-6, { duration: 60 }),
      withTiming(6, { duration: 60 }),
      withTiming(0, { duration: 50 })
    );
  };

  useEffect(() => {
    const fetchUnread = async () => {
      try {
        const res = await api.get('/notifications/unread-count');
        if (res.data?.unreadCount !== undefined) {
          setUnreadCount(res.data.unreadCount);
        }
      } catch (e) {
        // Safe ignore
      }
    };
    fetchUnread();
  }, []);

  useEffect(() => {
    if (!socketContext?.on) return;

    const handleNewNotif = () => {
      incrementUnreadCount();
      triggerShake();
      triggerHaptic('notification');
    };

    socketContext.on('notification:new', handleNewNotif);
    return () => {
      socketContext.off?.('notification:new', handleNewNotif);
    };
  }, [socketContext]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value}deg` }]
  }));

  const handlePress = () => {
    triggerHaptic('light');
    navigation.navigate('Notifications');
  };

  return (
    <TouchableOpacity
      style={[styles.container, style]}
      onPress={handlePress}
      activeOpacity={0.8}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
    >
      <Animated.View style={animatedStyle}>
        <Feather name="bell" size={size} color={color} />
      </Animated.View>
      {unreadCount > 0 && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>
            {unreadCount > 99 ? '99+' : unreadCount}
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    padding: 6,
    justifyContent: 'center',
    alignItems: 'center'
  },
  badge: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#EF4444',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: '#FFFFFF'
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '700'
  }
});

