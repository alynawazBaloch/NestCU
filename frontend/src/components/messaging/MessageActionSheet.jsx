import { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Pressable,
  Platform,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { triggerHaptic } from '../../utils/haptics';

const QUICK_EMOJIS = ['❤️', '👍', '😂', '😮', '😢', '🙏'];
const EDIT_WINDOW_MS = 15 * 60 * 1000;

const toId = (val) => (val?._id || val)?.toString() || '';

const getMessagePreviewLabel = (msg) => {
  if (!msg) return '';
  if (msg.deletedForEveryone) return 'This message was deleted';
  if (msg.type === 'audio' || msg.audioUrl) {
    const secs = Math.max(0, Math.round(Number(msg.audioDuration) || 0));
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `🎤 Voice message (${m}:${s < 10 ? '0' : ''}${s})`;
  }
  const hasImage = Boolean(msg.attachment || msg.imageUrl);
  const text = typeof msg.text === 'string' ? msg.text.trim() : '';
  if (hasImage && !text) return '📷 Photo';
  if (hasImage && text) return `📷 ${text}`;
  return text;
};

export default function MessageActionSheet({
  visible,
  message,
  isMe = false,
  isGroup = false,
  myId = '',
  isDark: isDarkProp,
  onClose,
  onSelectReaction,
  onReply,
  onCopy,
  onEdit,
  onForward,
  onInfo,
  onDeleteForMe,
  onDeleteForEveryone,
}) {
  const { isDark: themeIsDark } = useTheme();
  const isDark = typeof isDarkProp === 'boolean' ? isDarkProp : themeIsDark;
  const insets = useSafeAreaInsets();
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  useEffect(() => {
    if (!visible) {
      setConfirmDeleteOpen(false);
    }
  }, [visible, message?._id]);

  if (!message) return null;

  const isDeleted = Boolean(message.deletedForEveryone);
  const isAudio = message.type === 'audio' || Boolean(message.audioUrl);
  const hasImage = Boolean(message.attachment || message.imageUrl);
  const trimmedText = typeof message.text === 'string' ? message.text.trim() : '';
  const isPureText = message.type === 'text' && !isAudio && !hasImage && trimmedText.length > 0;
  const withinEditWindow =
    message.createdAt && Date.now() - new Date(message.createdAt).getTime() <= EDIT_WINDOW_MS;

  const canCopy = !isDeleted && isPureText;
  const canEdit = isMe && !isDeleted && isPureText && withinEditWindow;
  const canForward = !isDeleted && message.type !== 'system';
  const canInfo = isMe && !isDeleted && isGroup;

  const myReactionEmoji =
    (message.reactions || []).find((r) => toId(r.user) === myId)?.emoji || null;

  const iosBlue = isDark ? '#0A84FF' : '#007AFF';
  const iosRed = isDark ? '#FF453A' : '#FF3B30';
  const cardBg = isDark ? 'rgba(28, 28, 30, 0.96)' : 'rgba(255, 255, 255, 0.97)';
  const separatorColor = isDark ? 'rgba(255, 255, 255, 0.11)' : 'rgba(60, 60, 67, 0.14)';
  const primaryText = isDark ? '#FFFFFF' : '#0F172A';
  const secondaryText = isDark ? '#94A3B8' : '#64748B';
  const activeEmojiBg = isDark ? 'rgba(10, 132, 255, 0.28)' : 'rgba(0, 122, 255, 0.14)';

  const actions = [];
  if (!isDeleted) {
    actions.push({
      key: 'reply',
      label: 'Reply',
      icon: 'arrow-undo-outline',
      color: primaryText,
      onPress: () => {
        onClose?.();
        onReply?.(message);
      },
    });
    if (canCopy) {
      actions.push({
        key: 'copy',
        label: 'Copy',
        icon: 'copy-outline',
        color: primaryText,
        onPress: () => {
          onClose?.();
          onCopy?.(message);
        },
      });
    }
    if (canEdit) {
      actions.push({
        key: 'edit',
        label: 'Edit',
        icon: 'create-outline',
        color: primaryText,
        onPress: () => {
          onClose?.();
          onEdit?.(message);
        },
      });
    }
    if (canForward) {
      actions.push({
        key: 'forward',
        label: 'Forward',
        icon: 'arrow-redo-outline',
        color: primaryText,
        onPress: () => {
          onClose?.();
          onForward?.(message);
        },
      });
    }
    if (canInfo) {
      actions.push({
        key: 'info',
        label: 'Info',
        icon: 'information-circle-outline',
        color: primaryText,
        onPress: () => {
          onClose?.();
          onInfo?.(message);
        },
      });
    }
  }
  actions.push({
    key: 'delete',
    label: 'Delete',
    icon: 'trash-outline',
    color: iosRed,
    onPress: () => {
      triggerHaptic('warning');
      setConfirmDeleteOpen(true);
    },
  });

  const senderTitle = isMe ? 'You' : (message.sender?.name || 'Student');

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        {Platform.OS === 'ios' ? (
          <BlurView
            intensity={isDark ? 45 : 35}
            tint={isDark ? 'dark' : 'light'}
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        <Pressable
          style={[
            styles.backdropTint,
            { backgroundColor: isDark ? 'rgba(0, 0, 0, 0.62)' : 'rgba(15, 23, 42, 0.42)' },
          ]}
          onPress={onClose}
        />

        {!confirmDeleteOpen ? (
          <View style={[styles.menuContainer, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
            {!isDeleted ? (
              <View style={[styles.emojiPill, { backgroundColor: cardBg }]}>
                {QUICK_EMOJIS.map((emoji) => {
                  const isActive = myReactionEmoji === emoji;
                  return (
                    <TouchableOpacity
                      key={emoji}
                      activeOpacity={0.7}
                      onPress={() => {
                        triggerHaptic('selection');
                        onClose?.();
                        onSelectReaction?.(message, emoji);
                      }}
                      style={[
                        styles.emojiBtn,
                        isActive && { backgroundColor: activeEmojiBg },
                      ]}
                    >
                      <Text style={styles.emojiChar}>{emoji}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : null}

            <View style={[styles.previewCard, { backgroundColor: cardBg }]}>
              <Text style={[styles.previewSender, { color: iosBlue }]} numberOfLines={1}>
                {senderTitle}
              </Text>
              <Text
                style={[styles.previewSnippet, { color: isDeleted ? secondaryText : primaryText }]}
                numberOfLines={2}
              >
                {getMessagePreviewLabel(message)}
              </Text>
            </View>

            <View style={[styles.actionGroup, { backgroundColor: cardBg }]}>
              {actions.map((act, idx) => (
                <View key={act.key}>
                  {idx > 0 ? (
                    <View style={[styles.hairline, { backgroundColor: separatorColor }]} />
                  ) : null}
                  <TouchableOpacity
                    activeOpacity={0.65}
                    onPress={act.onPress}
                    style={styles.actionRow}
                  >
                    <Text style={[styles.actionLabel, { color: act.color }]}>{act.label}</Text>
                    <Ionicons name={act.icon} size={20} color={act.color} />
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          </View>
        ) : (
          <View
            style={[
              styles.confirmWrapper,
              { paddingBottom: Math.max(insets.bottom, 14) + 8 },
            ]}
          >
            <View style={[styles.confirmGroup, { backgroundColor: cardBg }]}>
              <View style={styles.confirmHeader}>
                <Text style={[styles.confirmTitle, { color: secondaryText }]}>Delete Message?</Text>
                <Text style={[styles.confirmSub, { color: secondaryText }]}>
                  {isMe && !isDeleted
                    ? 'Choose whether to remove this message just for you or for everyone in the chat.'
                    : 'This message will be hidden only on your account.'}
                </Text>
              </View>

              {isMe && !isDeleted ? (
                <>
                  <View style={[styles.hairline, { backgroundColor: separatorColor }]} />
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => {
                      onClose?.();
                      onDeleteForEveryone?.(message);
                    }}
                    style={styles.confirmOptionBtn}
                  >
                    <Text style={[styles.confirmDestructiveBold, { color: iosRed }]}>
                      Delete for Everyone
                    </Text>
                  </TouchableOpacity>
                </>
              ) : null}

              <View style={[styles.hairline, { backgroundColor: separatorColor }]} />
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => {
                  onClose?.();
                  onDeleteForMe?.(message);
                }}
                style={styles.confirmOptionBtn}
              >
                <Text style={[styles.confirmDestructive, { color: iosRed }]}>Delete for Me</Text>
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={onClose}
              style={[styles.cancelBtn, { backgroundColor: cardBg }]}
            >
              <Text style={[styles.cancelText, { color: iosBlue }]}>Cancel</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdropTint: {
    ...StyleSheet.absoluteFillObject,
  },
  menuContainer: {
    paddingHorizontal: 18,
    alignItems: 'stretch',
    gap: 10,
  },
  emojiPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    alignSelf: 'center',
    gap: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 14,
    elevation: 10,
  },
  emojiBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emojiChar: {
    fontSize: 23,
  },
  previewCard: {
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
    elevation: 6,
  },
  previewSender: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 2,
  },
  previewSnippet: {
    fontSize: 14,
    lineHeight: 19,
  },
  actionGroup: {
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 16,
    elevation: 10,
  },
  hairline: {
    height: StyleSheet.hairlineWidth,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  actionLabel: {
    fontSize: 16,
    fontWeight: '500',
  },
  confirmWrapper: {
    paddingHorizontal: 12,
    gap: 8,
  },
  confirmGroup: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  confirmHeader: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    alignItems: 'center',
  },
  confirmTitle: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 4,
  },
  confirmSub: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },
  confirmOptionBtn: {
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmDestructiveBold: {
    fontSize: 17,
    fontWeight: '600',
  },
  confirmDestructive: {
    fontSize: 17,
    fontWeight: '500',
  },
  cancelBtn: {
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 17,
    fontWeight: '700',
  },
});
