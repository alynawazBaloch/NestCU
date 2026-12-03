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
  Modal,
  Image,
  ScrollView
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { colors, spacing, typography, radii, shadows } from '../../theme';
import api from '../../utils/api';
import { pickImageFromGallery, uploadSingleImage, isLocalImageAsset } from '../../utils/imagePicker';
import { useAuthStore } from '../../store/authStore';
import { useSocket } from '../../context/SocketContext';

export default function StudyGroupChatScreen({ route, navigation }) {
  const { id, name } = route.params;
  const currentUser = useAuthStore(state => state.user);
  const { joinRoom, leaveRoom, on, off } = useSocket();

  const [loading, setLoading] = useState(true);
  const [group, setGroup] = useState(null);
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [attachedImage, setAttachedImage] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);

  // Group Info Modal
  const [showInfoModal, setShowInfoModal] = useState(false);

  const flatListRef = useRef(null);

  const fetchGroupDetails = async () => {
    try {
      const res = await api.get(`/study-groups/${id}`);
      setGroup(res.data.group);

      // Fetch messages with pagination
      const msgsRes = await api.get(`/study-groups/${id}/messages?limit=30`);
      const fetched = msgsRes.data.messages || [];
      // Messages returned newest-first from server, reverse for chronological chat view
      setMessages(fetched.slice().reverse());
      setHasMore(Boolean(msgsRes.data.hasMore));

      // Mark as read
      api.put(`/study-groups/${id}/read`).catch(() => {});
    } catch (err) {
      console.error('Error loading study group chat:', err);
      Alert.alert('Error', 'Failed to load chat details.');
      navigation.goBack();
    } finally {
      setLoading(false);
    }
  };

  const loadEarlierMessages = async () => {
    if (!hasMore || loadingEarlier || messages.length === 0) return;
    setLoadingEarlier(true);
    try {
      const earliestId = messages[0]._id;
      const res = await api.get(`/study-groups/${id}/messages?before=${earliestId}&limit=30`);
      const earlier = res.data.messages || [];
      if (earlier.length > 0) {
        setMessages(prev => [...earlier.slice().reverse(), ...prev]);
      }
      setHasMore(Boolean(res.data.hasMore));
    } catch (err) {
      console.error('Failed to load earlier messages:', err);
    } finally {
      setLoadingEarlier(false);
    }
  };

  useEffect(() => {
    fetchGroupDetails();

    // Join Socket Room
    joinRoom('studyGroup', id);

    // Listen for new messages
    const handleNewMessage = (message) => {
      if (message.group === id) {
        setMessages(prev => [...prev, message]);
        // Scroll to bottom
        setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
      }
    };

    on('studyGroup:message', handleNewMessage);

    return () => {
      leaveRoom('studyGroup', id);
      off('studyGroup:message', handleNewMessage);
    };
  }, [id]);

  const handleSend = async () => {
    if (!inputText.trim() && !attachedImage) return;
    setSending(true);

    const selectedAsset = attachedImage;
    const messageText = inputText.trim() || 'Sent an image';
    const previewUri = typeof selectedAsset === 'string' ? selectedAsset : selectedAsset?.uri || null;

    // Optimistic message
    const tempId = `temp-${Date.now()}`;
    const optimisticMsg = {
      _id: tempId,
      group: id,
      sender: {
        _id: currentUser._id,
        name: currentUser.name,
        avatarUrl: currentUser.avatarUrl
      },
      text: messageText,
      attachment: previewUri,
      createdAt: new Date().toISOString()
    };

    setMessages(prev => [...prev, optimisticMsg]);
    setInputText('');
    setAttachedImage(null);
    setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);

    try {
      let attachmentUrl = previewUri || undefined;
      if (selectedAsset && isLocalImageAsset(selectedAsset)) {
        attachmentUrl = await uploadSingleImage(selectedAsset, 'study-groups');
      }
      await api.post(`/study-groups/${id}/messages`, {
        text: messageText,
        attachment: attachmentUrl
      });
    } catch (err) {
      console.error('Failed to send group message:', err);
      Alert.alert('Error', err.response?.data?.error || 'Message failed to send.');
      // Remove optimistic message on error
      setMessages(prev => prev.filter(m => m._id !== tempId));
    } finally {
      setSending(false);
    }
  };

  const handleAttachImage = async () => {
    const assets = await pickImageFromGallery({ allowsMultiple: false });
    if (assets && assets[0]) {
      setAttachedImage(assets[0]);
    }
  };

  const handleLeaveGroup = () => {
    setShowInfoModal(false);
    Alert.alert(
      'Leave Group',
      'Are you sure you want to leave this study group?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Leave',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.post(`/study-groups/${id}/leave`);
              Alert.alert('Left Group', 'You have left the study group.');
              navigation.goBack();
            } catch (err) {
              console.error('Failed to leave:', err);
              Alert.alert('Error', err.response?.data?.error || 'Failed to leave study group.');
            }
          }
        }
      ]
    );
  };

  const renderMessageItem = ({ item }) => {
    const isMe = item.sender?._id === currentUser?._id;
    return (
      <View style={[styles.messageRow, isMe ? styles.myRow : styles.otherRow]}>
        {!isMe && (
          <View style={styles.avatarMini}>
            <Text style={styles.avatarLetter}>{item.sender?.name?.charAt(0)}</Text>
          </View>
        )}
        <View style={{ maxWidth: '75%' }}>
          {!isMe && <Text style={styles.senderName}>{item.sender?.name}</Text>}
          <View style={[styles.bubble, isMe ? styles.myBubble : styles.otherBubble]}>
            {item.attachment ? (
              <Image source={{ uri: item.attachment }} style={styles.bubbleImage} />
            ) : null}
            <Text style={[styles.messageText, isMe ? styles.myMessageText : styles.otherMessageText]}>
              {item.text}
            </Text>
          </View>
          <Text style={[styles.messageTime, isMe && { textAlign: 'right' }]}>
            {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </Text>
        </View>
      </View>
    );
  };

  if (loading || !group) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Feather name="arrow-left" size={24} color={colors.text} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.headerTitleContainer} onPress={() => setShowInfoModal(true)}>
          <Text style={styles.headerTitle} numberOfLines={1}>{group.name}</Text>
          <Text style={styles.headerSub}>{group.members?.length} members</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => setShowInfoModal(true)} style={styles.infoBtn}>
          <Feather name="info" size={24} color={colors.text} />
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView 
        style={{ flex: 1 }} 
        behavior={Platform.OS === 'ios' ? 'padding' : null}
      >
        {/* Messages List */}
        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={(item) => item._id}
          renderItem={renderMessageItem}
          contentContainerStyle={styles.messagesList}
          ListHeaderComponent={
            hasMore ? (
              <TouchableOpacity 
                style={styles.loadEarlierBtn} 
                onPress={loadEarlierMessages}
                disabled={loadingEarlier}
              >
                {loadingEarlier ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Text style={styles.loadEarlierText}>Load earlier messages</Text>
                )}
              </TouchableOpacity>
            ) : null
          }
          onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
          onLayout={() => flatListRef.current?.scrollToEnd({ animated: true })}
        />

        {/* Image Attachment Preview */}
        {attachedImage && (
          <View style={styles.attachmentPreview}>
            <Image
              source={{ uri: typeof attachedImage === 'string' ? attachedImage : attachedImage.uri }}
              style={styles.previewThumb}
            />
            <TouchableOpacity onPress={handleRemoveFile} style={styles.removePreviewBtn}>
              <Feather name="x" size={16} color="#fff" />
            </TouchableOpacity>
          </View>
        )}

        {/* Input Bar */}
        <View style={styles.inputBar}>
          <TouchableOpacity onPress={handleAttachImage} style={styles.attachBtn}>
            <Feather name="image" size={20} color={colors.textSecondary} />
          </TouchableOpacity>
          
          <TextInput
            placeholder="Type a group message..."
            value={inputText}
            onChangeText={setInputText}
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

      {/* Group Info Modal */}
      <Modal
        visible={showInfoModal}
        transparent
        animationType="slide"
        onRequestClose={() => setShowInfoModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Group Details</Text>
              <TouchableOpacity onPress={() => setShowInfoModal(false)}>
                <Feather name="x" size={24} color={colors.text} />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalScroll}>
              <Text style={styles.detailsTitle}>{group.name}</Text>
              <Text style={styles.detailsMeta}>{group.subject} ({group.courseCode})</Text>
              
              <Text style={styles.memberListTitle}>Members ({group.members?.length})</Text>
              {group.members?.map((m) => (
                <View key={m._id} style={styles.memberRowItem}>
                  <View style={styles.avatarMini}>
                    <Text style={styles.avatarLetter}>{m.name?.charAt(0)}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={styles.memberNameText}>{m.name}</Text>
                      {m._id === group.createdBy?._id && (
                        <View style={styles.adminBadge}>
                          <Text style={styles.adminBadgeText}>Admin</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.memberMetaText}>{m.department} • {m.yearOfStudy}</Text>
                  </View>
                </View>
              ))}

              <TouchableOpacity style={styles.leaveBtn} onPress={handleLeaveGroup}>
                <Feather name="log-out" size={16} color="#fff" />
                <Text style={styles.leaveBtnText}>Leave Study Group</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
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
  headerTitleContainer: { flex: 1, marginHorizontal: spacing.base },
  headerTitle: { ...typography.body, fontWeight: '700', color: colors.text },
  headerSub: { fontSize: 11, color: colors.textSecondary, marginTop: 2 },
  infoBtn: { padding: spacing.xs },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  
  messagesList: { padding: spacing.base, gap: spacing.md, paddingBottom: 20 },
  messageRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-end', marginBottom: spacing.xs },
  myRow: { justifyContent: 'flex-end' },
  otherRow: { justifyContent: 'flex-start' },
  
  avatarMini: { 
    width: 28, 
    height: 28, 
    borderRadius: radii.full, 
    backgroundColor: colors.primaryLight, 
    alignItems: 'center', 
    justifyContent: 'center' 
  },
  avatarLetter: { fontSize: 11, color: colors.primary, fontWeight: '700' },
  senderName: { fontSize: 10, color: colors.textSecondary, marginBottom: 2, marginLeft: spacing.xs },
  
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
  bubbleImage: { width: 180, height: 120, borderRadius: radii.md, marginBottom: spacing.xs },
  messageText: { ...typography.body, lineHeight: 20 },
  myMessageText: { color: '#fff' },
  otherMessageText: { color: colors.text },
  messageTime: { fontSize: 9, color: colors.textSecondary, marginTop: 2, marginRight: spacing.xs },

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

  modalOverlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  modalContent: { 
    backgroundColor: colors.surface, 
    borderTopLeftRadius: radii.xl, 
    borderTopRightRadius: radii.xl, 
    padding: spacing.xl,
    maxHeight: '80%' 
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.lg },
  modalTitle: { ...typography.h3, fontWeight: '700', color: colors.text },
  modalScroll: { gap: spacing.base },
  detailsTitle: { ...typography.h2, color: colors.text, fontWeight: '700' },
  detailsMeta: { ...typography.body, color: colors.textSecondary, marginBottom: spacing.lg },
  memberListTitle: { ...typography.body, fontWeight: '700', color: colors.text, marginBottom: spacing.md },
  memberRowItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.base, marginBottom: spacing.sm },
  memberNameText: { fontSize: 13, fontWeight: '600', color: colors.text },
  memberMetaText: { fontSize: 11, color: colors.textSecondary },
  adminBadge: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radii.sm,
  },
  adminBadgeText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '700',
  },
  leaveBtn: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'center', 
    gap: spacing.sm, 
    backgroundColor: colors.danger, 
    borderRadius: radii.md, 
    paddingVertical: spacing.md, 
    marginTop: spacing.xl,
    marginBottom: spacing.base 
  },
  leaveBtnText: { ...typography.body, fontWeight: '700', color: '#fff' },
  loadEarlierBtn: {
    alignSelf: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.base,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    marginVertical: spacing.sm
  },
  loadEarlierText: {
    ...typography.caption,
    color: colors.primary,
    fontWeight: '700'
  }
});
