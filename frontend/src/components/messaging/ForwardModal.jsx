import { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  TextInput,
  SectionList,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import api, { resolveMediaUrl } from '../../utils/api';
import { triggerHaptic } from '../../utils/haptics';

const toId = (val) => (val?._id || val)?.toString() || '';

const getForwardPreview = (msg) => {
  if (!msg) return '';
  if (msg.type === 'audio' || msg.audioUrl) return '🎤 Voice message';
  const hasImg = Boolean(msg.attachment || msg.imageUrl);
  const txt = typeof msg.text === 'string' ? msg.text.trim() : '';
  if (hasImg && !txt) return '📷 Photo';
  if (hasImg && txt) return `📷 ${txt}`;
  return txt;
};

export default function ForwardModal({
  visible,
  conversationId,
  message,
  myId = '',
  isDark: isDarkProp,
  colors: colorsProp,
  onClose,
  onForwarded,
}) {
  const { isDark: themeIsDark, colors: themeColors } = useTheme();
  const isDark = typeof isDarkProp === 'boolean' ? isDarkProp : themeIsDark;
  const colors = colorsProp || themeColors || {};
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [conversations, setConversations] = useState([]);
  const [friends, setFriends] = useState([]);
  const [selectedConvIds, setSelectedConvIds] = useState([]);
  const [selectedFriendIds, setSelectedFriendIds] = useState([]);

  useEffect(() => {
    if (!visible) {
      setSearchQuery('');
      setSelectedConvIds([]);
      setSelectedFriendIds([]);
      return;
    }

    let active = true;
    const loadTargets = async () => {
      setLoading(true);
      try {
        const [convRes, friendsRes] = await Promise.all([
          api.get('/conversations').catch(() => ({ data: { conversations: [] } })),
          api.get('/friends').catch(() => ({ data: { friends: [] } })),
        ]);
        if (!active) return;
        setConversations(Array.isArray(convRes.data?.conversations) ? convRes.data.conversations : []);
        setFriends(Array.isArray(friendsRes.data?.friends) ? friendsRes.data.friends : []);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadTargets();

    return () => {
      active = false;
    };
  }, [visible]);

  const directPeerIdsInConversations = useMemo(() => {
    const set = new Set();
    for (const c of conversations) {
      if (c.isGroup) continue;
      const other = (c.participants || []).find((p) => toId(p) !== myId);
      const oid = toId(other);
      if (oid) set.add(oid);
    }
    return set;
  }, [conversations, myId]);

  const sections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const chatRows = [];
    for (const c of conversations) {
      if (c.requestStatus === 'declined') continue;
      const isGroup = Boolean(c.isGroup);
      const groupAdmins = new Set([
        ...(c.admins || []).map(toId),
        ...(c.createdBy ? [toId(c.createdBy)] : []),
      ]);
      if (isGroup && c.groupSettings?.onlyAdminsCanMessage && !groupAdmins.has(myId)) {
        continue;
      }
      const other = !isGroup ? (c.participants || []).find((p) => toId(p) !== myId) : null;
      const title = isGroup ? (c.groupName || 'Campus Group') : (other?.name || 'Student');
      const subtitle = isGroup
        ? `${c.participants?.length || 0} members`
        : (other?.rollNumber || 'Direct chat');
      const avatar = isGroup ? resolveMediaUrl(c.groupAvatar) : resolveMediaUrl(other?.avatarUrl);

      if (q && !title.toLowerCase().includes(q) && !subtitle.toLowerCase().includes(q)) {
        continue;
      }

      chatRows.push({
        key: `conv-${c._id}`,
        kind: 'conversation',
        targetId: toId(c._id),
        title,
        subtitle,
        avatar,
        isGroup,
      });
    }

    const friendRows = [];
    for (const f of friends) {
      const fid = toId(f);
      if (!fid || fid === myId || directPeerIdsInConversations.has(fid)) continue;
      const title = f.name || 'Student';
      const subtitle = f.rollNumber || f.department || 'Friend';
      if (q && !title.toLowerCase().includes(q) && !subtitle.toLowerCase().includes(q)) {
        continue;
      }
      friendRows.push({
        key: `friend-${fid}`,
        kind: 'friend',
        targetId: fid,
        title,
        subtitle,
        avatar: resolveMediaUrl(f.avatarUrl),
        isGroup: false,
      });
    }

    const out = [];
    if (chatRows.length > 0) {
      out.push({ title: 'RECENT CHATS & GROUPS', data: chatRows });
    }
    if (friendRows.length > 0) {
      out.push({ title: 'FRIENDS', data: friendRows });
    }
    return out;
  }, [conversations, friends, directPeerIdsInConversations, myId, searchQuery]);

  const toggleRow = (row) => {
    triggerHaptic('selection');
    if (row.kind === 'conversation') {
      setSelectedConvIds((prev) =>
        prev.includes(row.targetId)
          ? prev.filter((id) => id !== row.targetId)
          : [...prev, row.targetId]
      );
    } else {
      setSelectedFriendIds((prev) =>
        prev.includes(row.targetId)
          ? prev.filter((id) => id !== row.targetId)
          : [...prev, row.targetId]
      );
    }
  };

  const totalSelected = selectedConvIds.length + selectedFriendIds.length;

  const handleConfirmForward = async () => {
    if (!message?._id || totalSelected === 0 || submitting) return;
    setSubmitting(true);
    try {
      const res = await api.post(
        `/conversations/${conversationId}/messages/${message._id}/forward`,
        {
          targetConversationIds: selectedConvIds,
          targetFriendIds: selectedFriendIds,
        }
      );
      triggerHaptic('success');
      onForwarded?.(res.data?.forwardedCount || totalSelected);
      onClose?.();
    } catch (err) {
      Alert.alert('Forward Failed', err.response?.data?.error || 'Could not forward message.');
    } finally {
      setSubmitting(false);
    }
  };

  const iosBlue = isDark ? '#0A84FF' : '#007AFF';
  const sheetBg = isDark ? '#0F172A' : '#F8FAFC';
  const cardBg = isDark ? '#1E293B' : '#FFFFFF';
  const textColor = colors.text || (isDark ? '#F8FAFC' : '#0F172A');
  const subTextColor = colors.textSecondary || (isDark ? '#94A3B8' : '#64748B');
  const borderColor = colors.border || (isDark ? '#334155' : '#E2E8F0');

  return (
    <Modal visible={visible} animationType="slide" transparent statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.sheet, { backgroundColor: sheetBg, paddingBottom: Math.max(insets.bottom, 12) }]}>
          <View style={[styles.header, { borderBottomColor: borderColor, backgroundColor: cardBg }]}>
            <TouchableOpacity onPress={onClose} style={styles.headerBtn}>
              <Text style={[styles.cancelText, { color: iosBlue }]}>Cancel</Text>
            </TouchableOpacity>
            <Text style={[styles.headerTitle, { color: textColor }]}>Forward to</Text>
            <View style={styles.headerBtn} />
          </View>

          {message ? (
            <View style={[styles.previewBanner, { backgroundColor: cardBg, borderBottomColor: borderColor }]}>
              <Ionicons name="arrow-redo" size={14} color={iosBlue} />
              <Text style={[styles.previewText, { color: subTextColor }]} numberOfLines={1}>
                {getForwardPreview(message)}
              </Text>
            </View>
          ) : null}

          <View style={[styles.searchWrap, { backgroundColor: cardBg, borderBottomColor: borderColor }]}>
            <View style={[styles.searchBox, { backgroundColor: isDark ? '#0F172A' : '#EEF2F6' }]}>
              <Ionicons name="search" size={17} color={subTextColor} />
              <TextInput
                value={searchQuery}
                onChangeText={setSearchQuery}
                placeholder="Search chats, groups, or friends"
                placeholderTextColor={subTextColor}
                style={[styles.searchInput, { color: textColor }]}
              />
              {searchQuery ? (
                <TouchableOpacity onPress={() => setSearchQuery('')}>
                  <Ionicons name="close-circle" size={17} color={subTextColor} />
                </TouchableOpacity>
              ) : null}
            </View>
          </View>

          {loading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color={iosBlue} />
            </View>
          ) : sections.length === 0 ? (
            <View style={styles.centerBox}>
              <Ionicons name="chatbubbles-outline" size={38} color={subTextColor} />
              <Text style={[styles.emptyText, { color: subTextColor }]}>
                No chats, groups, or friends match "{searchQuery.trim()}"
              </Text>
            </View>
          ) : (
            <SectionList
              sections={sections}
              keyExtractor={(item) => item.key}
              stickySectionHeadersEnabled={false}
              contentContainerStyle={styles.listContent}
              renderSectionHeader={({ section }) => (
                <Text style={[styles.sectionTitle, { color: subTextColor }]}>{section.title}</Text>
              )}
              renderItem={({ item }) => {
                const isSelected =
                  item.kind === 'conversation'
                    ? selectedConvIds.includes(item.targetId)
                    : selectedFriendIds.includes(item.targetId);

                return (
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() => toggleRow(item)}
                    style={[
                      styles.row,
                      { backgroundColor: cardBg, borderColor },
                    ]}
                  >
                    <View
                      style={[
                        styles.avatar,
                        { backgroundColor: item.isGroup ? '#ECFDF5' : isDark ? '#334155' : '#E0E7FF' },
                      ]}
                    >
                      {item.avatar ? (
                        <ExpoImage source={{ uri: item.avatar }} style={styles.avatarImg} contentFit="cover" />
                      ) : item.isGroup ? (
                        <Ionicons name="people-outline" size={20} color="#059669" />
                      ) : (
                        <Text style={[styles.avatarInitial, { color: iosBlue }]}>
                          {item.title.charAt(0).toUpperCase()}
                        </Text>
                      )}
                    </View>

                    <View style={styles.rowTextCol}>
                      <Text style={[styles.rowTitle, { color: textColor }]} numberOfLines={1}>
                        {item.title}
                      </Text>
                      <Text style={[styles.rowSub, { color: subTextColor }]} numberOfLines={1}>
                        {item.subtitle}
                      </Text>
                    </View>

                    <Ionicons
                      name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                      size={24}
                      color={isSelected ? iosBlue : subTextColor}
                    />
                  </TouchableOpacity>
                );
              }}
            />
          )}

          <View style={[styles.footer, { backgroundColor: cardBg, borderTopColor: borderColor }]}>
            <TouchableOpacity
              activeOpacity={0.85}
              disabled={totalSelected === 0 || submitting}
              onPress={handleConfirmForward}
              style={[
                styles.forwardBtn,
                { backgroundColor: totalSelected > 0 ? iosBlue : isDark ? '#334155' : '#CBD5E1' },
              ]}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="arrow-redo" size={18} color="#FFFFFF" />
                  <Text style={styles.forwardBtnText}>
                    {totalSelected > 0 ? `Forward (${totalSelected})` : 'Select recipients'}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    height: '86%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerBtn: {
    minWidth: 64,
  },
  cancelText: {
    fontSize: 16,
    fontWeight: '500',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  previewBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  previewText: {
    flex: 1,
    fontSize: 13,
  },
  searchWrap: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    height: 38,
    borderRadius: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    paddingVertical: 0,
  },
  listContent: {
    padding: 14,
    gap: 8,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginTop: 8,
    marginBottom: 6,
    marginLeft: 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
    gap: 12,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarInitial: {
    fontSize: 16,
    fontWeight: '700',
  },
  rowTextCol: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  rowSub: {
    fontSize: 12,
    marginTop: 2,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  emptyText: {
    fontSize: 14,
    textAlign: 'center',
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  forwardBtn: {
    height: 48,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  forwardBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});
