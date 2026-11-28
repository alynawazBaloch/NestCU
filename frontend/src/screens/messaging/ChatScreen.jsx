import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Image,
  ScrollView
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Animated, { FadeInRight, FadeInLeft, FadeInDown } from 'react-native-reanimated';
import { Feather } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { colors, spacing, typography, radii, shadows } from '../../theme';
import api, { resolveMediaUrl } from '../../utils/api';
import { useAuthStore } from '../../store/authStore';
import { useSocket } from '../../context/SocketContext';
import GlassCard from '../../components/glass/GlassCard';

const CAMPUS_MEETUP_POINTS = ['Library', 'Main Cafeteria', 'Admin Block Lobby', 'Student Center'];

export default function ChatScreen({ route, navigation }) {
  const { conversationId, recipientId, recipientName, recipientAvatar, context } = route.params;
  const currentUser = useAuthStore(state => state.user);
  const { joinRoom, leaveRoom, on, off, emit } = useSocket();

  const [loading, setLoading] = useState(true);
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [attachedImage, setAttachedImage] = useState(null);
  const [headerAvatarError, setHeaderAvatarError] = useState(false);

  // Safety tip & Offer negotiation state
  const [safetyTipDismissed, setSafetyTipDismissed] = useState(true);
  const [activeOffer, setActiveOffer] = useState(null);
  const [counterInputVisible, setCounterInputVisible] = useState(false);
  const [counterVal, setCounterVal] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  // Typing Indicator State
  const [isRecipientTyping, setIsRecipientTyping] = useState(false);
  const typingTimeoutRef = useRef(null);

  const flatListRef = useRef(null);

  const fetchActiveOffer = async () => {
    if (context?.module === 'tech' && context?.refId) {
      try {
        const res = await api.get(`/tech/${context.refId}/offers`);
        const offers = res.data.offers || [];
        if (offers.length > 0) {
          setActiveOffer(offers[0]);
        }
      } catch (err) {
        console.error('Failed to load tech offers:', err);
      }
    }
  };

  const fetchMessages = async () => {
    try {
      const res = await api.get(`/conversations/${conversationId}/messages`);
      setMessages(res.data.messages || []);
      
      // Mark as read on mount
      await api.put(`/conversations/${conversationId}/read`);
    } catch (err) {
      console.error('Error fetching chat messages:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMessages();

    if (context?.module === 'tech') {
      AsyncStorage.getItem(`safe_meetup_dismissed_${conversationId}`).then(val => {
        if (!val) setSafetyTipDismissed(false);
      });
      fetchActiveOffer();
    }

    // Join room
    joinRoom('conversation', conversationId);

    // Listen to incoming messages
    const handleNewMessage = (msg) => {
      if (msg.conversation === conversationId) {
        setMessages(prev => [...prev, msg]);
        // Auto mark read via api
        api.put(`/conversations/${conversationId}/read`).catch(e => {});
        // Scroll to bottom
        setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
      }
    };

    // Listen to typing status
    const handleTypingStart = (data) => {
      if (data.conversationId === conversationId) {
        setIsRecipientTyping(true);
      }
    };

    const handleTypingStop = (data) => {
      if (data.conversationId === conversationId) {
        setIsRecipientTyping(false);
      }
    };

    on('message:new', handleNewMessage);
    on('typing:start', handleTypingStart);
    on('typing:stop', handleTypingStop);

    return () => {
      leaveRoom('conversation', conversationId);
      off('message:new', handleNewMessage);
      off('typing:start', handleTypingStart);
      off('typing:stop', handleTypingStop);
    };
  }, [conversationId]);

  // Handle typing emitters
  const handleTextChange = (text) => {
    setInputText(text);

    // Emit typing:start
    emit('typing:start', { conversationId });

    // Clear previous timeout
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }

    // Set timeout to emit typing:stop after 2 seconds of inactivity
    typingTimeoutRef.current = setTimeout(() => {
      emit('typing:stop', { conversationId });
    }, 2000);
  };

  const handleSend = async () => {
    if (!inputText.trim() && !attachedImage) return;
    setSending(true);

    // Stop typing immediately
    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
    }
    emit('typing:stop', { conversationId });

    const messageText = inputText.trim() || 'Sent an image attachment';
    const attachmentUrl = attachedImage || undefined;

    // Optimistic message
    const tempId = `temp-${Date.now()}`;
    const optimisticMsg = {
      _id: tempId,
      conversation: conversationId,
      sender: currentUser._id,
      text: messageText,
      attachment: attachmentUrl || null,
      readBy: [currentUser._id],
      createdAt: new Date().toISOString()
    };

    setMessages(prev => [...prev, optimisticMsg]);
    setInputText('');
    setAttachedImage(null);
    setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);

    try {
      await api.post(`/conversations/${conversationId}/messages`, {
        text: messageText,
        attachment: attachmentUrl
      });
    } catch (err) {
      console.error('Failed to send message:', err);
      Alert.alert('Error', 'Message failed to send.');
      // Remove optimistic message on error
      setMessages(prev => prev.filter(m => m._id !== tempId));
    } finally {
      setSending(false);
    }
  };

  const handleAttachImageMock = () => {
    setAttachedImage('https://picsum.photos/400/300');
  };

  const handleRemoveImage = () => {
    setAttachedImage(null);
  };

  const renderContextIcon = (module) => {
    switch (module) {
      case 'ride':
        return <Feather name="navigation" size={12} color={colors.primary} style={{ marginRight: 4 }} />;
      case 'book':
        return <Feather name="book" size={12} color={colors.primary} style={{ marginRight: 4 }} />;
      case 'tech':
        return <Feather name="cpu" size={12} color={colors.primary} style={{ marginRight: 4 }} />;
      case 'hostel':
        return <Feather name="home" size={12} color={colors.primary} style={{ marginRight: 4 }} />;
      default:
        return <Feather name="tag" size={12} color={colors.primary} style={{ marginRight: 4 }} />;
    }
  };

  const renderMessageItem = ({ item, index }) => {
    const isMe = item.sender === currentUser?._id || item.sender?._id === currentUser?._id;
    const isRead = item.readBy?.includes(recipientId);

    // Grouping check: if same sender as previous message within 2 minutes
    const prevMsg = messages[index - 1];
    let isGrouped = false;
    if (prevMsg) {
      const prevSender = prevMsg.sender?._id || prevMsg.sender;
      const currSender = item.sender?._id || item.sender;
      const timeDiff = (new Date(item.createdAt) - new Date(prevMsg.createdAt)) / 1000 / 60; // in minutes
      if (prevSender === currSender && timeDiff < 2) {
        isGrouped = true;
      }
    }

    return (
      <Animated.View 
        entering={isMe ? FadeInRight.springify() : FadeInLeft.springify()}
        style={[
          styles.messageRow, 
          isMe ? styles.myRow : styles.otherRow,
          isGrouped && { marginTop: 2 }
        ]}
      >
        <View style={{ maxWidth: '75%' }}>
          <View style={[
            styles.bubble, 
            isMe ? styles.myBubble : styles.otherBubble,
            isGrouped && (isMe ? styles.myGroupedBubble : styles.otherGroupedBubble)
          ]}>
            {resolveMediaUrl(item.attachment) ? (
              <Image source={{ uri: resolveMediaUrl(item.attachment) }} style={styles.bubbleImage} />
            ) : null}
            <Text style={[styles.messageText, isMe ? styles.myMessageText : styles.otherMessageText]}>
              {item.text}
            </Text>
          </View>
          
          {!isGrouped && (
            <View style={[styles.timeRow, isMe && { justifyContent: 'flex-end' }]}>
              <Text style={styles.messageTime}>
                {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </Text>
              {isMe && (
                <Feather 
                  name="check" 
                  size={12} 
                  color={isRead ? colors.primary : colors.textSecondary} 
                  style={{ marginLeft: 2 }}
                />
              )}
            </View>
          )}
        </View>
      </Animated.View>
    );
  };

  const isSeller = activeOffer?.seller === currentUser?._id || activeOffer?.seller?._id === currentUser?._id;
  const isBuyer = activeOffer?.buyer === currentUser?._id || activeOffer?.buyer?._id === currentUser?._id;

  const handleMeetupPointTap = (location) => {
    setInputText(`Can we meet at the ${location} to exchange this?`);
  };

  const handleDismissSafetyTip = async () => {
    setSafetyTipDismissed(true);
    try {
      await AsyncStorage.setItem(`safe_meetup_dismissed_${conversationId}`, 'true');
    } catch (e) {}
  };

  const handleAcceptOffer = async () => {
    if (!activeOffer) return;
    setActionLoading(true);
    try {
      const res = await api.put(`/tech/${context.refId}/offers/${activeOffer._id}`, {
        action: 'accept'
      });
      setActiveOffer(res.data.offer);
      fetchMessages();
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to accept offer');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeclineOffer = async () => {
    if (!activeOffer) return;
    setActionLoading(true);
    try {
      const res = await api.put(`/tech/${context.refId}/offers/${activeOffer._id}`, {
        action: 'decline'
      });
      setActiveOffer(res.data.offer);
      fetchMessages();
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to decline offer');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCounterOffer = async () => {
    const parsed = Number(counterVal);
    if (isNaN(parsed) || parsed <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid counter-offer amount');
      return;
    }
    setActionLoading(true);
    try {
      const res = await api.put(`/tech/${context.refId}/offers/${activeOffer._id}`, {
        action: 'counter',
        counterAmount: parsed
      });
      setActiveOffer(res.data.offer);
      setCounterInputVisible(false);
      setCounterVal('');
      fetchMessages();
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to send counter-offer');
    } finally {
      setActionLoading(false);
    }
  };

  const handleWithdrawOffer = async () => {
    if (!activeOffer) return;
    setActionLoading(true);
    try {
      const res = await api.delete(`/tech/${context.refId}/offers/${activeOffer._id}`);
      setActiveOffer(res.data.offer);
      fetchMessages();
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to withdraw offer');
    } finally {
      setActionLoading(false);
    }
  };

  const getStatusBadgeStyle = (status) => {
    switch (status) {
      case 'accepted': return { backgroundColor: 'rgba(16, 185, 129, 0.15)' };
      case 'declined': return { backgroundColor: 'rgba(239, 68, 68, 0.15)' };
      case 'countered': return { backgroundColor: 'rgba(139, 92, 246, 0.15)' };
      case 'withdrawn': return { backgroundColor: 'rgba(107, 114, 128, 0.15)' };
      default: return { backgroundColor: 'rgba(245, 158, 11, 0.15)' };
    }
  };

  const getStatusBadgeTextStyle = (status) => {
    switch (status) {
      case 'accepted': return { color: '#10B981' };
      case 'declined': return { color: colors.danger };
      case 'countered': return { color: '#8B5CF6' };
      case 'withdrawn': return { color: colors.textSecondary };
      default: return { color: '#F59E0B' };
    }
  };

  const myId = (currentUser?._id || currentUser?.id)?.toString();
  const recipientMsgAvatar = messages.find(
    (m) => (m.sender?._id || m.sender)?.toString() !== myId && m.sender?.avatarUrl
  )?.sender?.avatarUrl;
  const resolvedRecipientAvatar = !headerAvatarError
    ? resolveMediaUrl(recipientAvatar || recipientMsgAvatar)
    : null;

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Feather name="arrow-left" size={24} color={colors.text} />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.headerProfileBtn}
          activeOpacity={recipientId ? 0.7 : 1}
          disabled={!recipientId}
          onPress={() => recipientId && navigation.navigate('UserProfile', { id: recipientId })}
        >
          <View style={styles.headerAvatar}>
            {resolvedRecipientAvatar ? (
              <ExpoImage
                source={{ uri: resolvedRecipientAvatar }}
                style={styles.headerAvatarImg}
                contentFit="cover"
                transition={150}
                onError={() => setHeaderAvatarError(true)}
              />
            ) : (
              <Text style={styles.headerAvatarText}>
                {(recipientName || 'S').trim().charAt(0).toUpperCase()}
              </Text>
            )}
          </View>
          <View style={styles.headerTitleContainer}>
            <Text style={styles.headerTitle} numberOfLines={1}>{recipientName || 'Student Chat'}</Text>
            {context?.subject && (
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
                {renderContextIcon(context.module)}
                <Text style={styles.headerSub} numberOfLines={1}>
                  {context.subject}
                </Text>
              </View>
            )}
          </View>
        </TouchableOpacity>
        <View style={{ width: 32 }} />
      </View>

      {/* Module Context Chip Banner */}
      {context?.module && (
        <View style={styles.contextBanner}>
          <View style={styles.contextBadge}>
            {renderContextIcon(context.module)}
            <Text style={styles.contextBadgeText}>
              {context.module.toUpperCase()} CONTEXT
            </Text>
          </View>
          {context.subject && (
            <Text style={styles.contextBannerSubject} numberOfLines={1}>
              {context.subject}
            </Text>
          )}
        </View>
      )}

      {/* Safe Meetup Banner for Tech Exchanges (Dismissible) */}
      {context?.module === 'tech' && !safetyTipDismissed && (
        <Animated.View entering={FadeInDown} style={styles.safetyTipBanner}>
          <View style={styles.safetyTipRow}>
            <Text style={styles.safetyTipIcon}>💡</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.safetyTipText}>
                For your safety, consider meeting at a public campus location like the library or cafeteria to exchange items.
              </Text>
            </View>
            <TouchableOpacity onPress={handleDismissSafetyTip} style={styles.dismissTipBtn}>
              <Text style={styles.dismissTipText}>Got it</Text>
            </TouchableOpacity>
          </View>
          
          {/* Quick campus locations pills */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.locationPillsScroll}>
            {CAMPUS_MEETUP_POINTS.map((loc) => (
              <TouchableOpacity 
                key={loc} 
                style={styles.locationPill}
                onPress={() => handleMeetupPointTap(loc)}
              >
                <Feather name="map-pin" size={10} color={colors.primary} />
                <Text style={styles.locationPillText}>{loc}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </Animated.View>
      )}

      {/* Inline Interactive Offer Card */}
      {context?.module === 'tech' && activeOffer && (
        <View style={styles.offerCardWrapper}>
          <GlassCard style={styles.offerCard}>
            <View style={styles.offerHeaderRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={{ fontSize: 16 }}>💰</Text>
                <Text style={styles.offerCardTitle}>Offer: PKR {activeOffer.amount?.toLocaleString()}</Text>
              </View>
              <View style={[styles.offerStatusBadge, getStatusBadgeStyle(activeOffer.status)]}>
                <Text style={[styles.offerStatusBadgeText, getStatusBadgeTextStyle(activeOffer.status)]}>
                  {activeOffer.status?.toUpperCase()}
                </Text>
              </View>
            </View>

            {/* Countered / Notes info */}
            {activeOffer.status === 'countered' && activeOffer.counterAmount ? (
              <View style={styles.counteredInfoRow}>
                <Feather name="repeat" size={14} color="#8B5CF6" />
                <Text style={styles.counteredText}>
                  Seller Counter: <Text style={styles.counterHighlight}>PKR {activeOffer.counterAmount.toLocaleString()}</Text>
                </Text>
              </View>
            ) : null}

            {activeOffer.message ? (
              <Text style={styles.offerNoteText}>"{activeOffer.message}"</Text>
            ) : null}

            {/* Actions for Seller on Pending Offer */}
            {activeOffer.status === 'pending' && isSeller && (
              <View style={styles.offerActionsRow}>
                <TouchableOpacity 
                  style={[styles.offerBtn, styles.acceptBtn]} 
                  onPress={handleAcceptOffer}
                  disabled={actionLoading}
                >
                  <Feather name="check" size={14} color="#fff" />
                  <Text style={styles.acceptBtnText}>Accept</Text>
                </TouchableOpacity>

                <TouchableOpacity 
                  style={[styles.offerBtn, styles.counterBtn]} 
                  onPress={() => setCounterInputVisible(!counterInputVisible)}
                  disabled={actionLoading}
                >
                  <Feather name="repeat" size={14} color="#8B5CF6" />
                  <Text style={styles.counterBtnText}>Counter</Text>
                </TouchableOpacity>

                <TouchableOpacity 
                  style={[styles.offerBtn, styles.declineBtn]} 
                  onPress={handleDeclineOffer}
                  disabled={actionLoading}
                >
                  <Feather name="x" size={14} color={colors.danger} />
                  <Text style={styles.declineBtnText}>Decline</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Counter input row for Seller */}
            {counterInputVisible && isSeller && (
              <View style={styles.counterInputContainer}>
                <TextInput
                  placeholder="Enter counter amount (PKR)..."
                  value={counterVal}
                  onChangeText={setCounterVal}
                  keyboardType="numeric"
                  placeholderTextColor={colors.textSecondary}
                  style={styles.counterTextInput}
                />
                <TouchableOpacity 
                  style={styles.sendCounterBtn}
                  onPress={handleCounterOffer}
                  disabled={actionLoading}
                >
                  <Text style={styles.sendCounterBtnText}>Send</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Actions for Buyer on Pending Offer */}
            {activeOffer.status === 'pending' && isBuyer && (
              <View style={styles.offerActionsRow}>
                <TouchableOpacity 
                  style={[styles.offerBtn, styles.withdrawBtn]} 
                  onPress={handleWithdrawOffer}
                  disabled={actionLoading}
                >
                  <Feather name="trash-2" size={14} color={colors.danger} />
                  <Text style={styles.withdrawBtnText}>Withdraw Offer</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Actions for Buyer on Countered Offer */}
            {activeOffer.status === 'countered' && isBuyer && (
              <View style={styles.offerActionsRow}>
                <TouchableOpacity 
                  style={[styles.offerBtn, styles.acceptBtn]} 
                  onPress={handleAcceptOffer}
                  disabled={actionLoading}
                >
                  <Feather name="check" size={14} color="#fff" />
                  <Text style={styles.acceptBtnText}>Accept Counter (PKR {activeOffer.counterAmount?.toLocaleString()})</Text>
                </TouchableOpacity>

                <TouchableOpacity 
                  style={[styles.offerBtn, styles.declineBtn]} 
                  onPress={handleDeclineOffer}
                  disabled={actionLoading}
                >
                  <Feather name="x" size={14} color={colors.danger} />
                  <Text style={styles.declineBtnText}>Decline</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Accepted state advice */}
            {activeOffer.status === 'accepted' && (
              <View style={styles.acceptedBanner}>
                <Feather name="check-circle" size={15} color="#10B981" />
                <Text style={styles.acceptedBannerText}>
                  Agreed on PKR {(activeOffer.counterAmount || activeOffer.amount)?.toLocaleString()}. Remember to mark the listing as sold once in-person exchange completes.
                </Text>
              </View>
            )}
          </GlassCard>
        </View>
      )}

      <KeyboardAvoidingView 
        style={{ flex: 1 }} 
        behavior={Platform.OS === 'ios' ? 'padding' : null}
      >
        {loading ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color={colors.primary} />
          </View>
        ) : (
          <FlatList
            ref={flatListRef}
            data={messages}
            keyExtractor={(item) => item._id}
            renderItem={renderMessageItem}
            contentContainerStyle={styles.messagesList}
            onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
            onLayout={() => flatListRef.current?.scrollToEnd({ animated: true })}
          />
        )}

        {/* Recipient Typing Indicator */}
        {isRecipientTyping && (
          <View style={styles.typingIndicator}>
            <Text style={styles.typingText}>{recipientName} is typing...</Text>
          </View>
        )}

        {/* Image Attachment Preview */}
        {attachedImage && (
          <View style={styles.attachmentPreview}>
            <Image source={{ uri: attachedImage }} style={styles.previewThumb} />
            <TouchableOpacity onPress={handleRemoveImage} style={styles.removePreviewBtn}>
              <Feather name="x" size={16} color="#fff" />
            </TouchableOpacity>
          </View>
        )}

        {/* Input Bar */}
        <View style={styles.inputBar}>
          <TouchableOpacity onPress={handleAttachImageMock} style={styles.attachBtn}>
            <Feather name="image" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
          
          <TextInput
            placeholder="Type a message..."
            value={inputText}
            onChangeText={handleTextChange}
            style={styles.chatInput}
            multiline
            maxHeight={80}
            placeholderTextColor={colors.textSecondary}
          />
          
          <TouchableOpacity 
            style={[styles.sendBtn, (!inputText.trim() && !attachedImage) && styles.sendBtnDisabled]} 
            onPress={handleSend}
            disabled={(!inputText.trim() && !attachedImage) || sending}
          >
            {sending ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Feather name="send" size={16} color="#fff" />
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'space-between', 
    padding: spacing.base, 
    borderBottomWidth: 1, 
    borderBottomColor: colors.border, 
    backgroundColor: colors.surface 
  },
  backBtn: { padding: spacing.xs },
  headerProfileBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', marginHorizontal: spacing.sm },
  headerAvatar: {
    width: 36,
    height: 36,
    borderRadius: radii.full,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginRight: spacing.sm,
  },
  headerAvatarImg: { width: '100%', height: '100%' },
  headerAvatarText: { ...typography.body, fontWeight: '700', color: colors.primary },
  headerTitleContainer: { flex: 1 },
  headerTitle: { ...typography.body, fontWeight: '700', color: colors.text },
  headerSub: { fontSize: 10, color: colors.textSecondary, marginTop: 2 },
  contextBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(99, 102, 241, 0.08)',
    paddingVertical: 6,
    paddingHorizontal: spacing.base,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(99, 102, 241, 0.15)',
    gap: spacing.xs,
  },
  contextBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(99, 102, 241, 0.15)',
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: radii.sm,
  },
  contextBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: colors.primary,
  },
  contextBannerSubject: {
    ...typography.caption,
    color: colors.text,
    fontWeight: '600',
    flex: 1,
  },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  
  messagesList: { padding: spacing.base, paddingBottom: 20 },
  messageRow: { flexDirection: 'row', width: '100%', marginTop: 8 },
  myRow: { justifyContent: 'flex-end' },
  otherRow: { justifyContent: 'flex-start' },
  
  bubble: { 
    borderRadius: radii.lg, 
    paddingHorizontal: spacing.md, 
    paddingVertical: spacing.sm, 
    ...shadows.card 
  },
  myBubble: { 
    backgroundColor: colors.primary, 
    borderBottomRightRadius: radii.xs 
  },
  otherBubble: { 
    backgroundColor: colors.surface, 
    borderWidth: 1, 
    borderColor: colors.border, 
    borderBottomLeftRadius: radii.xs 
  },
  myGroupedBubble: {
    borderBottomRightRadius: radii.lg,
    borderTopRightRadius: radii.xs
  },
  otherGroupedBubble: {
    borderBottomLeftRadius: radii.lg,
    borderTopLeftRadius: radii.xs
  },
  bubbleImage: { width: 180, height: 120, borderRadius: radii.md, marginBottom: spacing.xs },
  messageText: { ...typography.body, lineHeight: 20 },
  myMessageText: { color: '#fff' },
  otherMessageText: { color: colors.text },
  
  timeRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2, marginRight: spacing.xs },
  messageTime: { fontSize: 8, color: colors.textSecondary },

  typingIndicator: { paddingHorizontal: spacing.xl, paddingVertical: spacing.xs, backgroundColor: 'transparent' },
  typingText: { fontSize: 11, color: colors.textSecondary, fontStyle: 'italic' },

  attachmentPreview: { 
    flexDirection: 'row', 
    backgroundColor: colors.surface, 
    borderTopWidth: 1, 
    borderTopColor: colors.border, 
    padding: spacing.sm, 
    alignItems: 'center' 
  },
  previewThumb: { width: 60, height: 60, borderRadius: radii.md },
  removePreviewBtn: { 
    position: 'absolute', 
    top: 4, 
    left: 56, 
    backgroundColor: 'rgba(0,0,0,0.6)', 
    borderRadius: radii.full, 
    padding: 2 
  },

  inputBar: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: spacing.sm, 
    paddingHorizontal: spacing.base, 
    paddingVertical: spacing.sm, 
    backgroundColor: colors.surface, 
    borderTopWidth: 1, 
    borderTopColor: colors.border 
  },
  attachBtn: { padding: spacing.xs },
  chatInput: { 
    flex: 1, 
    backgroundColor: colors.background, 
    borderRadius: radii.full, 
    paddingHorizontal: spacing.base, 
    paddingVertical: 8, 
    ...typography.body, 
    color: colors.text,
    maxHeight: 80,
    textAlignVertical: 'center' 
  },
  sendBtn: { 
    width: 36, 
    height: 36, 
    borderRadius: radii.full, 
    backgroundColor: colors.primary, 
    alignItems: 'center', 
    justifyContent: 'center' 
  },
  sendBtnDisabled: { backgroundColor: colors.textSecondary },

  // Safe Meetup Tip Banner
  safetyTipBanner: {
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(16, 185, 129, 0.2)',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.sm
  },
  safetyTipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm
  },
  safetyTipIcon: { fontSize: 16 },
  safetyTipText: {
    ...typography.caption,
    color: colors.text,
    lineHeight: 16
  },
  dismissTipBtn: {
    paddingVertical: 4,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.full,
    backgroundColor: 'rgba(16, 185, 129, 0.15)'
  },
  dismissTipText: {
    ...typography.caption,
    color: '#10B981',
    fontWeight: '700'
  },
  locationPillsScroll: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: spacing.xs,
    paddingVertical: 2
  },
  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border
  },
  locationPillText: {
    fontSize: 10,
    fontWeight: '600',
    color: colors.textSecondary
  },

  // Inline Interactive Offer Card
  offerCardWrapper: {
    paddingHorizontal: spacing.base,
    paddingTop: spacing.sm
  },
  offerCard: {
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.primarySoft,
    backgroundColor: colors.surface
  },
  offerHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  offerCardTitle: {
    ...typography.body,
    fontWeight: '800',
    color: colors.text
  },
  offerStatusBadge: {
    paddingVertical: 3,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.full
  },
  offerStatusBadgeText: {
    fontSize: 10,
    fontWeight: '800'
  },
  counteredInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: spacing.xs
  },
  counteredText: {
    ...typography.caption,
    color: colors.textSecondary
  },
  counterHighlight: {
    fontWeight: '800',
    color: '#8B5CF6'
  },
  offerNoteText: {
    ...typography.caption,
    color: colors.textSecondary,
    fontStyle: 'italic',
    marginTop: 4
  },
  offerActionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm
  },
  offerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md
  },
  acceptBtn: {
    flex: 1,
    backgroundColor: '#10B981'
  },
  acceptBtnText: {
    ...typography.bodySmall,
    color: '#fff',
    fontWeight: '700'
  },
  counterBtn: {
    flex: 1,
    backgroundColor: 'rgba(139, 92, 246, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.3)'
  },
  counterBtnText: {
    ...typography.bodySmall,
    color: '#8B5CF6',
    fontWeight: '700'
  },
  declineBtn: {
    paddingHorizontal: spacing.md,
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.2)'
  },
  declineBtnText: {
    ...typography.bodySmall,
    color: colors.danger,
    fontWeight: '600'
  },
  withdrawBtn: {
    flex: 1,
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.2)'
  },
  withdrawBtnText: {
    ...typography.bodySmall,
    color: colors.danger,
    fontWeight: '700'
  },
  counterInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginTop: spacing.sm
  },
  counterTextInput: {
    flex: 1,
    backgroundColor: colors.backgroundAlt,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    ...typography.bodySmall,
    color: colors.text,
    borderWidth: 1,
    borderColor: colors.border
  },
  sendCounterBtn: {
    backgroundColor: '#8B5CF6',
    paddingVertical: 8,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md
  },
  sendCounterBtnText: {
    ...typography.caption,
    color: '#fff',
    fontWeight: '700'
  },
  acceptedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(16, 185, 129, 0.1)',
    borderRadius: radii.md,
    padding: spacing.sm,
    marginTop: spacing.sm
  },
  acceptedBannerText: {
    ...typography.caption,
    color: '#10B981',
    fontWeight: '600',
    flex: 1
  }
});
