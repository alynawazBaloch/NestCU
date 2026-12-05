import { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  Alert,
  Image,
  Modal,
  ScrollView,
  Linking
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  useAudioRecorder,
  useAudioRecorderState,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
} from 'expo-audio';
import Animated, {
  FadeInRight,
  FadeInLeft,
  FadeInDown,
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  cancelAnimation,
} from 'react-native-reanimated';
import { Feather, Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { colors, spacing, typography, radii, shadows } from '../../theme';
import { useTheme } from '../../context/ThemeContext';
import api, { resolveMediaUrl } from '../../utils/api';
import { pickImageFromGallery, appendAssetToFormData, isLocalImageAsset } from '../../utils/imagePicker';
import { invalidateCache } from '../../utils/queryCache';
import { useAuthStore } from '../../store/authStore';
import { useSocket } from '../../context/SocketContext';
import GlassCard from '../../components/glass/GlassCard';
import VoiceMessageBubble, { stopAllVoicePlayback } from '../../components/messaging/VoiceMessageBubble';

const CAMPUS_MEETUP_POINTS = ['Library', 'Main Cafeteria', 'Admin Block Lobby', 'Student Center'];
const VOICE_RECORDING_OPTIONS = {
  ...RecordingPresets.HIGH_QUALITY,
  isMeteringEnabled: true,
};
const GROUP_SENDER_COLORS = ['#2563EB', '#059669', '#D97706', '#7C3AED', '#DB2777', '#0891B2'];
const toIdStr = (val) => (val?._id || val)?.toString() || '';
const getSenderColor = (idStr) => {
  if (!idStr) return GROUP_SENDER_COLORS[0];
  let hash = 0;
  for (let i = 0; i < idStr.length; i++) {
    hash = (hash * 31 + idStr.charCodeAt(i)) | 0;
  }
  return GROUP_SENDER_COLORS[Math.abs(hash) % GROUP_SENDER_COLORS.length];
};

export default function ChatScreen({ route, navigation }) {
  const { conversationId, recipientId, recipientName, recipientAvatar, context, conversation: initialConversation } = route.params || {};
  const insets = useSafeAreaInsets();
  const currentUser = useAuthStore(state => state.user);
  const { isDark, colors: activeColors } = useTheme();
  const { joinRoom, leaveRoom, on, off, emit, isConnected } = useSocket();

  const [loading, setLoading] = useState(true);
  const [conversation, setConversation] = useState(initialConversation || null);
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [sending, setSending] = useState(false);
  const [attachedImage, setAttachedImage] = useState(null);
  const [previewImageUrl, setPreviewImageUrl] = useState(null);
  const [headerAvatarError, setHeaderAvatarError] = useState(false);

  // Voice Note Recording State (SDK 58 expo-audio)
  const audioRecorder = useAudioRecorder(VOICE_RECORDING_OPTIONS);
  const recorderState = useAudioRecorderState(audioRecorder, 90);
  const audioRecorderRef = useRef(audioRecorder);
  audioRecorderRef.current = audioRecorder;

  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [meterBars, setMeterBars] = useState(() => new Array(22).fill(0.24));
  const [sendingVoice, setSendingVoice] = useState(false);
  const recordingTimerRef = useRef(null);
  const recordingStartMsRef = useRef(0);
  const waveformSamplesRef = useRef([]);
  const recordDotOpacity = useSharedValue(1);
  const recordDotAnimatedStyle = useAnimatedStyle(() => ({
    opacity: recordDotOpacity.value,
  }));

  // Android keyboard height tracking for reliable WhatsApp-style input lift
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const baseContainerHeightRef = useRef(0);
  const [currentContainerHeight, setCurrentContainerHeight] = useState(0);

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
  const myId = toIdStr(currentUser?._id || currentUser?.id);
  const otherId = toIdStr(recipientId);
  const isGroup = Boolean(conversation?.isGroup);
  const otherParticipantObj = !isGroup
    ? (conversation?.participants || []).find((p) => toIdStr(p) && toIdStr(p) !== myId)
    : null;
  const resolvedOtherId = toIdStr(otherParticipantObj) || otherId;
  const displayRecipientName = otherParticipantObj?.name || recipientName || 'Student';
  const [peerFriendshipStatus, setPeerFriendshipStatus] = useState(null);
  const [friendBannerDismissed, setFriendBannerDismissed] = useState(false);
  const [sendingFriendReq, setSendingFriendReq] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      const nextHeight = e?.endCoordinates?.height || 0;
      setKeyboardHeight(nextHeight);
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 80);
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) {
        clearInterval(recordingTimerRef.current);
        recordingTimerRef.current = null;
      }
      cancelAnimation(recordDotOpacity);
      try {
        if (audioRecorderRef.current?.isRecording) {
          audioRecorderRef.current.stop().catch(() => {});
        }
      } catch {
        // Ignore cleanup errors
      }
      stopAllVoicePlayback();
    };
  }, []);

  useEffect(() => {
    if (!isRecording) return;
    if (typeof recorderState?.metering === 'number') {
      const db = recorderState.metering;
      const normalized = Math.max(0.18, Math.min(1, (db + 55) / 50));
      waveformSamplesRef.current.push(Number(normalized.toFixed(3)));
      setMeterBars((prev) => [...prev.slice(1), normalized]);
    }
  }, [isRecording, recorderState?.metering, recorderState?.durationMillis]);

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
      const [msgRes, convRes] = await Promise.all([
        api.get(`/conversations/${conversationId}/messages`),
        api.get(`/conversations/${conversationId}`).catch(() => null),
      ]);
      setMessages(msgRes.data.messages || []);
      if (convRes?.data?.conversation) {
        setConversation(convRes.data.conversation);
      }

      // Mark as read on mount via REST and Socket
      await api.put(`/conversations/${conversationId}/read`).catch(() => {});
      emit('conversation:read', { conversationId });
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
  }, [conversationId]);

  useEffect(() => {
    // Join room & ensure read state syncs whenever socket connects
    joinRoom('conversation', conversationId);
    if (isConnected) {
      emit('conversation:read', { conversationId });
    }

    // Listen to incoming messages
    const handleNewMessage = (msg) => {
      if (toIdStr(msg?.conversation) !== toIdStr(conversationId)) return;

      const msgId = toIdStr(msg._id);
      const senderId = toIdStr(msg.sender);

      setMessages(prev => {
        if (msgId && prev.some(m => toIdStr(m._id) === msgId)) {
          return prev.map(m => (toIdStr(m._id) === msgId ? { ...m, ...msg } : m));
        }
        if (senderId === myId) {
          const tempIdx = prev.findIndex(
            m =>
              typeof m._id === 'string' &&
              m._id.startsWith('temp-') &&
              (m.type === 'audio'
                ? msg.type === 'audio'
                : (m.text || '') === (msg.text || '') && Boolean(m.attachment) === Boolean(msg.attachment))
          );
          if (tempIdx !== -1) {
            const copy = [...prev];
            copy[tempIdx] = msg;
            return copy;
          }
        }
        return [...prev, msg];
      });

      if (senderId && senderId !== myId) {
        emit('message:ack_delivered', { conversationId, messageIds: msgId ? [msgId] : [] });
        emit('conversation:read', { conversationId });
        api.put(`/conversations/${conversationId}/read`).catch(() => {});
      }

      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
    };

    const handleMessageDelivered = (data) => {
      if (toIdStr(data?.conversationId) !== toIdStr(conversationId)) return;
      const deliveredUserId = toIdStr(data?.userId);
      if (!deliveredUserId) return;
      const targetIds = Array.isArray(data?.messageIds) ? data.messageIds.map(toIdStr) : null;

      setMessages(prev =>
        prev.map(msg => {
          const mId = toIdStr(msg._id);
          if (targetIds && targetIds.length > 0 && !targetIds.includes(mId)) {
            return msg;
          }
          const existing = (msg.deliveredTo || []).map(toIdStr);
          if (existing.includes(deliveredUserId)) return msg;
          return { ...msg, deliveredTo: [...(msg.deliveredTo || []), deliveredUserId] };
        })
      );
    };

    const handleMessageRead = (data) => {
      if (toIdStr(data?.conversationId) !== toIdStr(conversationId)) return;
      const readerId = toIdStr(data?.readByUserId);
      if (!readerId) return;

      setMessages(prev =>
        prev.map(msg => {
          if (toIdStr(msg.sender) === readerId) return msg;
          const existingDelivered = (msg.deliveredTo || []).map(toIdStr);
          const existingRead = (msg.readBy || []).map(toIdStr);
          if (existingRead.includes(readerId) && existingDelivered.includes(readerId)) {
            return msg;
          }
          return {
            ...msg,
            deliveredTo: existingDelivered.includes(readerId)
              ? msg.deliveredTo
              : [...(msg.deliveredTo || []), readerId],
            readBy: existingRead.includes(readerId)
              ? msg.readBy
              : [...(msg.readBy || []), readerId],
          };
        })
      );
    };

    // Listen to typing status
    const handleTypingStart = (data) => {
      if (toIdStr(data?.conversationId) === toIdStr(conversationId) && toIdStr(data?.userId) !== myId) {
        setIsRecipientTyping(true);
      }
    };

    const handleTypingStop = (data) => {
      if (toIdStr(data?.conversationId) === toIdStr(conversationId) && toIdStr(data?.userId) !== myId) {
        setIsRecipientTyping(false);
      }
    };

    const handleGroupUpdated = (payload) => {
      if (toIdStr(payload?.conversation?._id) === toIdStr(conversationId)) {
        setConversation(payload.conversation);
      }
    };
    const handleGroupLeftOrDeleted = (payload) => {
      if (toIdStr(payload?.conversationId) === toIdStr(conversationId)) {
        navigation.goBack();
      }
    };

    const handleRequestAccepted = (payload) => {
      if (!payload?.conversationId || toIdStr(payload.conversationId) === toIdStr(conversationId)) {
        setConversation((prev) =>
          payload?.conversation || (prev ? { ...prev, requestStatus: 'active', requestedBy: null } : prev)
        );
      }
    };
    const handleRequestDeclined = (payload) => {
      if (toIdStr(payload?.conversationId) === toIdStr(conversationId)) {
        navigation.goBack();
      }
    };
    const handleFriendAccepted = (payload) => {
      if (toIdStr(payload?.user?._id) === resolvedOtherId) {
        setPeerFriendshipStatus('friends');
      }
    };
    const handleFriendRemoved = (payload) => {
      if (toIdStr(payload?.userId) === resolvedOtherId) {
        setPeerFriendshipStatus('none');
      }
    };

    on('message:new', handleNewMessage);
    on('message:delivered', handleMessageDelivered);
    on('message:read', handleMessageRead);
    on('typing:start', handleTypingStart);
    on('typing:stop', handleTypingStop);
    on('group:updated', handleGroupUpdated);
    on('group:removed', handleGroupLeftOrDeleted);
    on('group:deleted', handleGroupLeftOrDeleted);
    on('conversation:request_accepted', handleRequestAccepted);
    on('conversation:request_declined', handleRequestDeclined);
    on('friend:accepted', handleFriendAccepted);
    on('friend:removed', handleFriendRemoved);

    return () => {
      leaveRoom('conversation', conversationId);
      off('message:new', handleNewMessage);
      off('message:delivered', handleMessageDelivered);
      off('message:read', handleMessageRead);
      off('typing:start', handleTypingStart);
      off('typing:stop', handleTypingStop);
      off('group:updated', handleGroupUpdated);
      off('group:removed', handleGroupLeftOrDeleted);
      off('group:deleted', handleGroupLeftOrDeleted);
      off('conversation:request_accepted', handleRequestAccepted);
      off('conversation:request_declined', handleRequestDeclined);
      off('friend:accepted', handleFriendAccepted);
      off('friend:removed', handleFriendRemoved);
    };
  }, [conversationId, isConnected, myId, resolvedOtherId]);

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

    const selectedAsset = attachedImage;
    const messageText = inputText.trim();
    const previewUri = typeof selectedAsset === 'string' ? selectedAsset : selectedAsset?.uri || null;

    // Optimistic message
    const tempId = `temp-${Date.now()}`;
    const optimisticMsg = {
      _id: tempId,
      conversation: conversationId,
      sender: myId,
      text: messageText,
      attachment: previewUri,
      deliveredTo: [],
      readBy: [myId],
      createdAt: new Date().toISOString()
    };

    setMessages(prev => [...prev, optimisticMsg]);
    setInputText('');
    setAttachedImage(null);
    setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);

    try {
      let res;
      if (selectedAsset && isLocalImageAsset(selectedAsset)) {
        const formData = new FormData();
        formData.append('text', messageText);
        await appendAssetToFormData(formData, 'attachment', selectedAsset, 'chat', 0);
        res = await api.post(`/conversations/${conversationId}/messages`, formData, {
          timeout: 60000
        });
      } else {
        res = await api.post(`/conversations/${conversationId}/messages`, {
          text: messageText,
          attachment: previewUri || undefined
        });
      }
      const savedMsg = res.data?.message;
      if (savedMsg?._id) {
        const savedId = toIdStr(savedMsg._id);
        setMessages(prev => {
          const alreadyHasSaved = prev.some(m => toIdStr(m._id) === savedId);
          if (alreadyHasSaved) {
            return prev
              .filter(m => m._id !== tempId)
              .map(m => (toIdStr(m._id) === savedId ? { ...savedMsg, ...m, _id: savedMsg._id } : m));
          }
          return prev.map(m => (m._id === tempId ? savedMsg : m));
        });
      }
    } catch (err) {
      console.error('Failed to send message:', err);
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

  const handleRemoveImage = () => {
    setAttachedImage(null);
  };

  const formatTimer = (secs) => {
    const safe = Math.max(0, Math.floor(secs || 0));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const resampleWaveform = (samples, targetLen = 26) => {
    if (!Array.isArray(samples) || samples.length === 0) {
      return Array.from({ length: targetLen }, (_, idx) =>
        Number((0.3 + 0.5 * Math.abs(Math.sin(idx * 0.65))).toFixed(2))
      );
    }
    const out = [];
    for (let i = 0; i < targetLen; i++) {
      const idx = Math.min(samples.length - 1, Math.floor((i / targetLen) * samples.length));
      out.push(Math.max(0.18, Math.min(1, Number(samples[idx]) || 0.25)));
    }
    return out;
  };

  const cleanupRecordingSession = async ({ keepUri = false } = {}) => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    cancelAnimation(recordDotOpacity);
    recordDotOpacity.value = 1;

    setIsRecording(false);
    setRecordingSeconds(0);
    setMeterBars(new Array(22).fill(0.24));

    let uri = null;
    try {
      if (audioRecorder.isRecording) {
        await audioRecorder.stop();
      }
      if (keepUri) {
        uri = audioRecorder.uri || recorderState?.url || null;
      }
    } catch {
      if (keepUri) {
        try {
          uri = audioRecorder.uri || recorderState?.url || null;
        } catch {
          uri = null;
        }
      }
    }
    setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(() => {});
    return uri;
  };

  const handleStartRecording = async () => {
    if (isRecording || sendingVoice) return;
    try {
      await stopAllVoicePlayback();
      const permission = await requestRecordingPermissionsAsync();
      if (!permission?.granted) {
        Alert.alert(
          'Microphone Access Needed',
          'Enable microphone access in Settings so you can record and send iOS-style voice notes in NestCU.',
          [
            { text: 'Not Now', style: 'cancel' },
            { text: 'Open Settings', onPress: () => Linking.openSettings?.() },
          ]
        );
        return;
      }

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
        shouldPlayInBackground: false,
      });

      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();

      waveformSamplesRef.current = [];
      recordingStartMsRef.current = Date.now();
      setRecordingSeconds(0);
      setIsRecording(true);
      recordDotOpacity.value = withRepeat(withTiming(0.25, { duration: 550 }), -1, true);

      recordingTimerRef.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - recordingStartMsRef.current) / 1000);
        setRecordingSeconds(elapsed);
      }, 250);
    } catch (err) {
      console.warn('Start voice recording failed:', err?.message || err);
      await cleanupRecordingSession({ keepUri: false });
      Alert.alert('Recording Error', 'Could not start microphone recording. Please try again.');
    }
  };

  const handleCancelRecording = async () => {
    await cleanupRecordingSession({ keepUri: false });
  };

  const handleSendVoiceNote = async () => {
    if (!isRecording || sendingVoice) return;
    setSendingVoice(true);

    const elapsedSecs = Math.max(1, Math.round((Date.now() - recordingStartMsRef.current) / 1000));
    const sampledBars = resampleWaveform(waveformSamplesRef.current, 26);
    const localAudioUri = await cleanupRecordingSession({ keepUri: true });

    if (!localAudioUri) {
      setSendingVoice(false);
      Alert.alert('Recording Empty', 'Voice note could not be captured. Please try again.');
      return;
    }

    const tempId = `temp-voice-${Date.now()}`;
    const optimisticVoiceMsg = {
      _id: tempId,
      conversation: conversationId,
      sender: myId,
      type: 'audio',
      text: '',
      audioUrl: localAudioUri,
      audioDuration: elapsedSecs,
      waveform: sampledBars,
      isSending: true,
      deliveredTo: [],
      readBy: [myId],
      createdAt: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, optimisticVoiceMsg]);
    setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);

    try {
      const formData = new FormData();
      const fileUri =
        Platform.OS === 'android' && !localAudioUri.startsWith('file://') && !localAudioUri.startsWith('content://')
          ? `file://${localAudioUri}`
          : localAudioUri;
      formData.append('audio', {
        uri: fileUri,
        name: `voice_${Date.now()}.m4a`,
        type: 'audio/m4a',
      });
      formData.append('audioDuration', String(elapsedSecs));
      formData.append('waveform', JSON.stringify(sampledBars));

      const res = await api.post(`/conversations/${conversationId}/messages`, formData, {
        timeout: 60000,
      });
      const savedMsg = res.data?.message;
      if (savedMsg?._id) {
        const savedId = toIdStr(savedMsg._id);
        setMessages((prev) => {
          const alreadyHasSaved = prev.some((m) => toIdStr(m._id) === savedId);
          if (alreadyHasSaved) {
            return prev
              .filter((m) => m._id !== tempId)
              .map((m) => (toIdStr(m._id) === savedId ? { ...savedMsg, ...m, isSending: false, _id: savedMsg._id } : m));
          }
          return prev.map((m) => (m._id === tempId ? { ...savedMsg, isSending: false } : m));
        });
        invalidateCache('conversations:list');
      }
    } catch (err) {
      console.error('Failed to send voice note:', err);
      Alert.alert('Upload Failed', err.response?.data?.error || 'Voice note could not be sent.');
      setMessages((prev) => prev.filter((m) => m._id !== tempId));
    } finally {
      setSendingVoice(false);
    }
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

  useEffect(() => {
    if (isGroup || !resolvedOtherId) return;
    let active = true;
    api
      .get(`/profile/${resolvedOtherId}?limit=1`)
      .then((res) => {
        if (!active) return;
        const st = res.data?.friendshipStatus || res.data?.user?.friendshipStatus || null;
        if (st) setPeerFriendshipStatus(st);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isGroup, resolvedOtherId]);

  const handleQuickAddFriend = async () => {
    if (!resolvedOtherId || sendingFriendReq) return;
    setSendingFriendReq(true);
    try {
      const res = await api.post(`/friends/request/${resolvedOtherId}`);
      setPeerFriendshipStatus(res.data?.status || 'outgoing_pending');
      invalidateCache('friends:overview');
      invalidateCache('people:directory');
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Could not send friend request.');
    } finally {
      setSendingFriendReq(false);
    }
  };
  const groupAdminIds = new Set([
    ...(conversation?.admins || []).map(toIdStr),
    ...(conversation?.createdBy ? [toIdStr(conversation.createdBy)] : []),
  ]);
  const amIGroupAdmin = isGroup && groupAdminIds.has(myId);
  const isChatLockedForMe = Boolean(
    isGroup && conversation?.groupSettings?.onlyAdminsCanMessage && !amIGroupAdmin
  );
  const isPendingRequest = !isGroup && conversation?.requestStatus === 'pending';
  const requestedById = toIdStr(conversation?.requestedBy);
  const isIncomingMessageRequest = Boolean(isPendingRequest && requestedById && myId && requestedById !== myId);
  const isOutgoingMessageRequest = Boolean(isPendingRequest && requestedById && myId && requestedById === myId);

  const handleAcceptMessageRequest = async () => {
    setActionLoading(true);
    try {
      const res = await api.post(`/conversations/${conversationId}/accept-request`);
      if (res.data?.conversation) {
        setConversation(res.data.conversation);
      } else {
        setConversation((prev) => (prev ? { ...prev, requestStatus: 'active', requestedBy: null } : prev));
      }
      invalidateCache('conversations:list');
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to accept message request.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeclineMessageRequest = async () => {
    setActionLoading(true);
    try {
      await api.post(`/conversations/${conversationId}/decline-request`);
      invalidateCache('conversations:list');
      navigation.goBack();
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to decline message request.');
    } finally {
      setActionLoading(false);
    }
  };

  const renderMessageItem = ({ item, index }) => {
    if (item.type === 'system') {
      return (
        <View style={styles.systemEventRow}>
          <View style={styles.systemEventPill}>
            <Text style={styles.systemEventText}>{item.text}</Text>
          </View>
        </View>
      );
    }

    const senderObj = item.sender && typeof item.sender === 'object' ? item.sender : null;
    const senderIdStr = toIdStr(item.sender);
    const isMe = senderIdStr === myId;
    const isRead = (item.readBy || []).some(id => {
      const idStr = toIdStr(id);
      return isGroup ? idStr !== myId : (otherId ? idStr === otherId : idStr !== myId);
    });
    const isDelivered =
      !isRead &&
      (item.deliveredTo || []).some(id => {
        const idStr = toIdStr(id);
        return isGroup ? idStr !== myId : (otherId ? idStr === otherId : idStr !== myId);
      });

    // Grouping check: if same sender as previous message within 2 minutes
    const prevMsg = messages[index - 1];
    let isGrouped = false;
    if (prevMsg && prevMsg.type !== 'system') {
      const prevSender = toIdStr(prevMsg.sender);
      const timeDiff = (new Date(item.createdAt) - new Date(prevMsg.createdAt)) / 1000 / 60;
      if (prevSender === senderIdStr && timeDiff < 2) {
        isGrouped = true;
      }
    }

    const tickIconName = isRead || isDelivered ? 'checkmark-done' : 'checkmark';
    const tickColor = isRead ? '#38BDF8' : 'rgba(226, 232, 240, 0.78)';
    const imageUrl = resolveMediaUrl(item.attachment);
    const trimmedText = typeof item.text === 'string' ? item.text.trim() : '';
    const captionText =
      trimmedText !== '' &&
      trimmedText !== 'Sent an image' &&
      trimmedText !== 'Sent an image attachment'
        ? item.text
        : null;

    const senderDisplayName = senderObj?.name || 'Student';
    const senderRoll = senderObj?.rollNumber || '';
    const senderAvatarUri = resolveMediaUrl(senderObj?.avatarUrl);
    const senderColor = getSenderColor(senderIdStr);

    return (
      <Animated.View 
        entering={isMe ? FadeInRight.springify() : FadeInLeft.springify()}
        style={[
          styles.messageRow, 
          isMe ? styles.myRow : styles.otherRow,
          isGrouped && { marginTop: 2 }
        ]}
      >
        {isGroup && !isMe && (
          <View style={styles.groupMsgAvatarCol}>
            {!isGrouped ? (
              <View style={styles.groupMsgAvatar}>
                {senderAvatarUri ? (
                  <ExpoImage source={{ uri: senderAvatarUri }} style={styles.groupMsgAvatarImg} contentFit="cover" />
                ) : (
                  <Text style={styles.groupMsgAvatarText}>{senderDisplayName.charAt(0).toUpperCase()}</Text>
                )}
              </View>
            ) : (
              <View style={styles.groupMsgAvatarSpacer} />
            )}
          </View>
        )}

        <View style={{ maxWidth: isGroup && !isMe ? '76%' : '78%' }}>
          <View style={[
            styles.bubble, 
            isMe ? styles.myBubble : [
              styles.otherBubble,
              {
                backgroundColor: isDark ? activeColors.surfaceAlt : colors.surface,
                borderColor: activeColors.border,
              }
            ],
            isGrouped && (isMe ? styles.myGroupedBubble : styles.otherGroupedBubble)
          ]}>
            {isGroup && !isMe && !isGrouped && (
              <Text style={[styles.groupSenderLabel, { color: senderColor }]} numberOfLines={1}>
                {senderDisplayName}{senderRoll ? ` • ${senderRoll}` : ''}
              </Text>
            )}
            {item.type === 'audio' || item.audioUrl ? (
              <VoiceMessageBubble
                messageId={toIdStr(item._id)}
                audioUrl={item.audioUrl}
                duration={item.audioDuration}
                waveform={item.waveform}
                isMe={isMe}
                isDark={isDark}
                isSending={Boolean(item.isSending)}
                timestamp={new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                tickIconName={tickIconName}
                tickColor={tickColor}
              />
            ) : (
              <>
                {imageUrl ? (
                  <TouchableOpacity
                    activeOpacity={0.9}
                    onPress={() => setPreviewImageUrl(imageUrl)}
                  >
                    <Image
                      source={{ uri: imageUrl }}
                      style={[styles.bubbleImage, !captionText && styles.bubbleImageOnly]}
                      resizeMode="cover"
                    />
                  </TouchableOpacity>
                ) : null}
                {captionText ? (
                  <Text style={[styles.messageText, isMe ? styles.myMessageText : { color: activeColors.text }]}>
                    {captionText}
                  </Text>
                ) : null}
                <View style={styles.bubbleMetaRow}>
                  <Text
                    style={[
                      styles.messageTime,
                      isMe ? styles.myMessageTime : { color: activeColors.textSecondary },
                    ]}
                  >
                    {new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </Text>
                  {isMe && (
                    <Ionicons
                      name={tickIconName}
                      size={14}
                      color={tickColor}
                      style={styles.tickIcon}
                    />
                  )}
                </View>
              </>
            )}
          </View>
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

  const recipientMsgAvatar = messages.find(
    (m) => toIdStr(m.sender) !== myId && m.sender?.avatarUrl
  )?.sender?.avatarUrl;
  const resolvedRecipientAvatar = !headerAvatarError
    ? resolveMediaUrl(recipientAvatar || recipientMsgAvatar)
    : null;

  const resolvedGroupAvatar = isGroup && !headerAvatarError
    ? resolveMediaUrl(conversation?.groupAvatar)
    : null;
  const headerTitleText = isGroup
    ? (conversation?.groupName || 'Campus Group')
    : (recipientName || 'Student Chat');
  const groupMemberSummary = isGroup
    ? (conversation?.participants || [])
        .map((p) => (p?.name || '').split(' ')[0])
        .filter(Boolean)
        .slice(0, 4)
        .join(', ') + ((conversation?.participants?.length || 0) > 4 ? ` +${conversation.participants.length - 4}` : '')
    : null;

  const osShrink =
    keyboardHeight > 0 && baseContainerHeightRef.current > 0 && currentContainerHeight > 0
      ? Math.max(0, baseContainerHeightRef.current - currentContainerHeight)
      : 0;
  const androidBottomPadding =
    Platform.OS === 'android' && keyboardHeight > 0
      ? Math.max(0, keyboardHeight - osShrink - insets.bottom)
      : 0;

  return (
    <SafeAreaView
      edges={['top']}
      onLayout={(e) => {
        const h = e.nativeEvent.layout.height;
        if (keyboardHeight === 0 && h > baseContainerHeightRef.current) {
          baseContainerHeightRef.current = h;
        }
        setCurrentContainerHeight(h);
      }}
      style={[
        styles.container,
        { backgroundColor: activeColors.background, paddingBottom: androidBottomPadding }
      ]}
    >
      {/* Header */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: isDark ? activeColors.surfaceAlt : colors.surface,
            borderBottomColor: activeColors.border
          }
        ]}
      >
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Feather name="arrow-left" size={24} color={activeColors.text} />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.headerProfileBtn}
          activeOpacity={isGroup || resolvedOtherId ? 0.7 : 1}
          disabled={!isGroup && !resolvedOtherId}
          onPress={() => {
            if (isGroup) {
              navigation.navigate('GroupInfo', { conversationId, initialConversation: conversation });
            } else if (resolvedOtherId) {
              navigation.navigate('UserProfile', {
                id: resolvedOtherId,
                initialUser: otherParticipantObj || {
                  _id: resolvedOtherId,
                  name: displayRecipientName,
                  avatarUrl: recipientAvatar || '',
                },
              });
            }
          }}
        >
          <View style={[styles.headerAvatar, isGroup && { backgroundColor: '#ECFDF5' }]}>
            {isGroup ? (
              resolvedGroupAvatar ? (
                <ExpoImage
                  source={{ uri: resolvedGroupAvatar }}
                  style={styles.headerAvatarImg}
                  contentFit="cover"
                  transition={150}
                  onError={() => setHeaderAvatarError(true)}
                />
              ) : (
                <Ionicons name="people-outline" size={20} color="#059669" />
              )
            ) : resolvedRecipientAvatar ? (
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
            <Text style={[styles.headerTitle, { color: activeColors.text }]} numberOfLines={1}>
              {headerTitleText}
            </Text>
            {isGroup && groupMemberSummary ? (
              <Text style={[styles.headerSub, { color: activeColors.textSecondary }]} numberOfLines={1}>
                {groupMemberSummary} · Tap for group info
              </Text>
            ) : context?.subject ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2 }}>
                {renderContextIcon(context.module)}
                <Text style={[styles.headerSub, { color: activeColors.textSecondary }]} numberOfLines={1}>
                  {context.subject}
                </Text>
              </View>
            ) : null}
          </View>
        </TouchableOpacity>
        {isGroup ? (
          <TouchableOpacity
            style={styles.backBtn}
            onPress={() => navigation.navigate('GroupInfo', { conversationId, initialConversation: conversation })}
          >
            <Feather name="info" size={20} color={activeColors.textSecondary} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 32 }} />
        )}
      </View>

      {/* Module Context Chip Banner OR Outgoing Message Request Notice */}
      {isOutgoingMessageRequest ? (
        <View style={[styles.outgoingReqBanner, isDark && { backgroundColor: 'rgba(37, 99, 235, 0.16)', borderBottomColor: 'rgba(59, 130, 246, 0.35)' }]}>
          <Feather name="clock" size={14} color={isDark ? '#93C5FD' : '#1D4ED8'} />
          <Text style={[styles.outgoingReqText, isDark && { color: '#BFDBFE' }]}>
            Message request sent — waiting for {recipientName || 'student'} to accept.
          </Text>
        </View>
      ) : null}

      {/* Quick Add Friend Shortcut Banner for non-friends */}
      {!isGroup && peerFriendshipStatus === 'none' && !friendBannerDismissed && resolvedOtherId ? (
        <View style={[styles.quickFriendBanner, { backgroundColor: activeColors.surfaceAlt, borderBottomColor: activeColors.border }]}>
          <Ionicons name="person-add-outline" size={14} color={isDark ? '#60A5FA' : '#1D4ED8'} />
          <Text style={[styles.quickFriendBannerText, { color: activeColors.textSecondary }]} numberOfLines={2}>
            Not friends yet · Add {displayRecipientName.split(' ')[0]} as a friend to unlock group invites & direct inbox
          </Text>
          <TouchableOpacity
            style={[styles.quickFriendBtn, sendingFriendReq && { opacity: 0.65 }]}
            onPress={handleQuickAddFriend}
            disabled={sendingFriendReq}
            activeOpacity={0.85}
          >
            <Text style={styles.quickFriendBtnText}>{sendingFriendReq ? 'Sending...' : 'Add Friend'}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setFriendBannerDismissed(true)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Feather name="x" size={15} color={activeColors.textSecondary} />
          </TouchableOpacity>
        </View>
      ) : null}

      {context?.module && (
        <View style={styles.contextBanner}>
          <View style={styles.contextBadge}>
            {renderContextIcon(context.module)}
            <Text style={styles.contextBadgeText}>
              {context.module.toUpperCase()} CONTEXT
            </Text>
          </View>
          {context.subject && (
            <Text style={[styles.contextBannerSubject, { color: activeColors.text }]} numberOfLines={1}>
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
              <Text style={[styles.safetyTipText, { color: activeColors.text }]}>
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
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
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
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: true })}
            onLayout={() => flatListRef.current?.scrollToEnd({ animated: true })}
          />
        )}

        {/* Recipient Typing Indicator */}
        {isRecipientTyping && (
          <View style={styles.typingIndicator}>
            <Text style={[styles.typingText, { color: activeColors.textSecondary }]}>
              {recipientName} is typing...
            </Text>
          </View>
        )}

        {/* Image Attachment Preview */}
        {attachedImage && (
          <View
            style={[
              styles.attachmentPreview,
              {
                backgroundColor: isDark ? activeColors.surfaceAlt : colors.surface,
                borderTopColor: activeColors.border
              }
            ]}
          >
            <Image
              source={{ uri: typeof attachedImage === 'string' ? attachedImage : attachedImage.uri }}
              style={styles.previewThumb}
            />
            <TouchableOpacity onPress={handleRemoveImage} style={styles.removePreviewBtn}>
              <Feather name="x" size={16} color="#fff" />
            </TouchableOpacity>
          </View>
        )}

        {/* Input Bar OR Admin-Only Locked Banner OR Incoming Message Request Action Card */}
        {isIncomingMessageRequest ? (
          <View
            style={[
              styles.msgRequestCard,
              {
                backgroundColor: isDark ? activeColors.surfaceAlt : colors.surface,
                borderTopColor: activeColors.border,
                paddingBottom: Math.max(insets.bottom, 12) + 8,
              }
            ]}
          >
            <Text style={[styles.msgRequestTitle, { color: activeColors.text }]}>
              {recipientName || 'This student'} wants to send you a message.
            </Text>
            <Text style={[styles.msgRequestSub, { color: activeColors.textSecondary }]}>
              Accept to start chatting or add them as a friend from Profile.
            </Text>
            <View style={styles.msgRequestActions}>
              <TouchableOpacity
                style={[styles.msgReqDeclineBtn, actionLoading && { opacity: 0.6 }]}
                onPress={handleDeclineMessageRequest}
                disabled={actionLoading}
              >
                <Text style={styles.msgReqDeclineText}>Decline</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.msgReqAcceptBtn, actionLoading && { opacity: 0.6 }]}
                onPress={handleAcceptMessageRequest}
                disabled={actionLoading}
              >
                {actionLoading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.msgReqAcceptText}>Accept</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        ) : isChatLockedForMe ? (
          <View
            style={[
              styles.lockedChatBanner,
              {
                backgroundColor: isDark ? activeColors.surfaceAlt : '#F8FAFC',
                borderTopColor: activeColors.border,
                paddingBottom: Math.max(insets.bottom, 12) + 8,
              }
            ]}
          >
            <Feather name="lock" size={16} color={activeColors.textSecondary} />
            <Text style={[styles.lockedChatText, { color: activeColors.textSecondary }]}>
              Only admins can send messages in this group
            </Text>
          </View>
        ) : isRecording ? (
          <View
            style={[
              styles.inputBar,
              {
                backgroundColor: isDark ? activeColors.surfaceAlt : colors.surface,
                borderTopColor: activeColors.border,
                paddingBottom: Math.max(insets.bottom, 12) + 8,
              },
            ]}
          >
            <View
              style={[
                styles.iosRecordingCapsule,
                {
                  backgroundColor: isDark ? '#0F172A' : '#F2F2F7',
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.14)' : '#E5E5EA',
                },
              ]}
            >
              <TouchableOpacity
                onPress={handleCancelRecording}
                style={[
                  styles.iosTrashBtn,
                  { backgroundColor: isDark ? 'rgba(255, 59, 48, 0.18)' : 'rgba(255, 59, 48, 0.12)' },
                ]}
                activeOpacity={0.8}
              >
                <Ionicons name="trash-outline" size={19} color="#FF3B30" />
              </TouchableOpacity>

              <View style={styles.iosRecordingCenter}>
                <Animated.View style={[styles.recordingPulseDot, recordDotAnimatedStyle]} />
                <Text style={[styles.recordingTimerText, { color: activeColors.text }]}>
                  {formatTimer(recordingSeconds)}
                </Text>
                <View style={styles.liveWaveRow}>
                  {meterBars.map((amp, idx) => (
                    <View
                      key={idx}
                      style={[
                        styles.liveWaveBar,
                        {
                          height: Math.max(4, Math.round(amp * 22)),
                          backgroundColor: isDark ? '#0A84FF' : '#007AFF',
                        },
                      ]}
                    />
                  ))}
                </View>
              </View>

              <TouchableOpacity
                onPress={handleSendVoiceNote}
                disabled={sendingVoice}
                style={[
                  styles.iosSendVoiceBtn,
                  { backgroundColor: isDark ? '#0A84FF' : '#007AFF' },
                ]}
                activeOpacity={0.85}
              >
                {sendingVoice ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="arrow-up" size={20} color="#FFFFFF" />
                )}
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View
            style={[
              styles.inputBar,
              {
                backgroundColor: isDark ? activeColors.surfaceAlt : colors.surface,
                borderTopColor: activeColors.border,
                paddingBottom: Math.max(insets.bottom, 12) + 8,
              }
            ]}
          >
            <TouchableOpacity onPress={handleAttachImage} style={styles.attachBtn}>
              <Feather name="image" size={20} color={activeColors.textSecondary} />
            </TouchableOpacity>
            
            <TextInput
              placeholder="Message"
              value={inputText}
              onChangeText={handleTextChange}
              style={[
                styles.chatInput,
                {
                  backgroundColor: isDark ? '#0F172A' : '#F1F5F9',
                  color: activeColors.text,
                  borderColor: activeColors.border
                }
              ]}
              multiline
              maxHeight={110}
              placeholderTextColor={isDark ? '#94A3B8' : '#64748B'}
            />

            {!inputText.trim() && !attachedImage ? (
              <TouchableOpacity
                style={[
                  styles.iosMicBtn,
                  {
                    backgroundColor: isDark ? 'rgba(10, 132, 255, 0.18)' : 'rgba(0, 122, 255, 0.12)',
                    borderColor: isDark ? 'rgba(10, 132, 255, 0.35)' : 'rgba(0, 122, 255, 0.25)',
                  },
                ]}
                onPress={handleStartRecording}
                activeOpacity={0.8}
              >
                <Ionicons name="mic" size={21} color={isDark ? '#0A84FF' : '#007AFF'} />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[
                  styles.sendBtn,
                  { backgroundColor: isDark ? '#0A84FF' : '#007AFF' },
                ]}
                onPress={handleSend}
                disabled={sending}
              >
                {sending ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Ionicons name="arrow-up" size={20} color="#fff" />
                )}
              </TouchableOpacity>
            )}
          </View>
        )}
      </KeyboardAvoidingView>

      {/* Full-Screen Image Preview Modal */}
      <Modal
        visible={Boolean(previewImageUrl)}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewImageUrl(null)}
      >
        <TouchableOpacity
          activeOpacity={1}
          style={styles.previewModalBackdrop}
          onPress={() => setPreviewImageUrl(null)}
        >
          <TouchableOpacity
            style={styles.previewModalCloseBtn}
            onPress={() => setPreviewImageUrl(null)}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons name="close" size={26} color="#FFFFFF" />
          </TouchableOpacity>
          {previewImageUrl ? (
            <Image
              source={{ uri: previewImageUrl }}
              style={styles.previewModalImage}
              resizeMode="contain"
            />
          ) : null}
        </TouchableOpacity>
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
    paddingTop: spacing.sm,
    paddingBottom: 6,
    minWidth: 74,
    ...shadows.card 
  },
  myBubble: { 
    backgroundColor: colors.primaryDark, 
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
  bubbleImageOnly: { marginBottom: 4 },
  messageText: { ...typography.body, lineHeight: 20 },
  myMessageText: { color: '#fff' },
  otherMessageText: { color: colors.text },
  
  bubbleMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 3,
    gap: 3
  },
  messageTime: { fontSize: 10, color: colors.textSecondary },
  myMessageTime: { color: 'rgba(226, 232, 240, 0.85)' },
  tickIcon: { marginLeft: 1 },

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
    alignItems: 'flex-end', 
    gap: spacing.sm, 
    paddingHorizontal: 14, 
    paddingTop: 12,
    paddingBottom: 20,
    backgroundColor: colors.surface, 
    borderTopWidth: 1, 
    borderTopColor: colors.border 
  },
  attachBtn: { padding: spacing.xs, marginBottom: 6 },
  chatInput: { 
    flex: 1, 
    backgroundColor: colors.background, 
    borderRadius: radii.xl, 
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 16, 
    paddingVertical: 10, 
    ...typography.body, 
    color: colors.text,
    minHeight: 44,
    maxHeight: 110,
    textAlignVertical: 'center' 
  },
  sendBtn: { 
    width: 40, 
    height: 40, 
    borderRadius: radii.full, 
    backgroundColor: colors.primary, 
    alignItems: 'center', 
    justifyContent: 'center',
    marginBottom: 2
  },
  iosMicBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  iosRecordingCapsule: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    paddingHorizontal: 6,
    gap: 8,
  },
  iosTrashBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iosRecordingCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  recordingPulseDot: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: '#FF3B30',
  },
  recordingTimerText: {
    fontSize: 13,
    fontWeight: '700',
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontVariant: ['tabular-nums'],
    minWidth: 38,
  },
  liveWaveRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 24,
    paddingRight: 4,
  },
  liveWaveBar: {
    width: 2.5,
    borderRadius: 1.5,
  },
  iosSendVoiceBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.95)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewModalCloseBtn: {
    position: 'absolute',
    top: 48,
    right: 20,
    zIndex: 10,
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255,255,255,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewModalImage: {
    width: '100%',
    height: '82%',
  },
  systemEventRow: {
    alignItems: 'center',
    marginVertical: 10,
  },
  systemEventPill: {
    backgroundColor: 'rgba(148, 163, 184, 0.2)',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: radii.full,
    maxWidth: '88%',
  },
  systemEventText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
    textAlign: 'center',
  },
  groupMsgAvatarCol: {
    width: 30,
    marginRight: 6,
    justifyContent: 'flex-end',
  },
  groupMsgAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  groupMsgAvatarImg: { width: '100%', height: '100%' },
  groupMsgAvatarText: { fontSize: 12, fontWeight: '800', color: '#1D4ED8' },
  groupMsgAvatarSpacer: { width: 28, height: 1 },
  groupSenderLabel: {
    fontSize: 11,
    fontWeight: '800',
    marginBottom: 3,
  },
  lockedChatBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingTop: 14,
    paddingHorizontal: 16,
    borderTopWidth: 1,
  },
  lockedChatText: {
    fontSize: 13,
    fontWeight: '600',
  },
  outgoingReqBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EFF6FF',
    borderBottomWidth: 1,
    borderBottomColor: '#BFDBFE',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  outgoingReqText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#1E3A8A',
  },
  quickFriendBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  quickFriendBannerText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '600',
    color: '#334155',
    lineHeight: 16,
  },
  quickFriendBtn: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.full,
  },
  quickFriendBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  msgRequestCard: {
    borderTopWidth: 1,
    paddingTop: 14,
    paddingHorizontal: 16,
  },
  msgRequestTitle: {
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  msgRequestSub: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 12,
  },
  msgRequestActions: {
    flexDirection: 'row',
    gap: 10,
  },
  msgReqDeclineBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radii.full,
    borderWidth: 1.5,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  msgReqDeclineText: {
    color: '#EF4444',
    fontSize: 14,
    fontWeight: '700',
  },
  msgReqAcceptBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: radii.full,
    backgroundColor: '#10B981',
    alignItems: 'center',
    justifyContent: 'center',
  },
  msgReqAcceptText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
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
