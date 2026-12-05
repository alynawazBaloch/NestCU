import { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import api, { resolveMediaUrl } from '../../utils/api';

const formatInfoTimestamp = (dateVal) => {
  if (!dateVal) return '';
  const date = new Date(dateVal);
  if (Number.isNaN(date.getTime())) return '';

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const msgDayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const dayDiff = Math.round((todayStart - msgDayStart) / 86400000);
  const timeStr = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  if (dayDiff === 0) return `Today, ${timeStr}`;
  if (dayDiff === 1) return `Yesterday, ${timeStr}`;
  return `${date.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${timeStr}`;
};

export default function MessageInfoModal({
  visible,
  conversationId,
  message,
  refreshTrigger = 0,
  isDark: isDarkProp,
  colors: colorsProp,
  onClose,
}) {
  const { isDark: themeIsDark, colors: themeColors } = useTheme();
  const isDark = typeof isDarkProp === 'boolean' ? isDarkProp : themeIsDark;
  const colors = colorsProp || themeColors || {};
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(false);
  const [readByList, setReadByList] = useState([]);
  const [deliveredToList, setDeliveredToList] = useState([]);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!visible || !message?._id || !conversationId) return;

    let active = true;
    const fetchInfo = async () => {
      setLoading(true);
      setErrorMsg('');
      try {
        const res = await api.get(`/conversations/${conversationId}/messages/${message._id}/info`);
        if (!active) return;
        setReadByList(Array.isArray(res.data?.readBy) ? res.data.readBy : []);
        setDeliveredToList(Array.isArray(res.data?.deliveredTo) ? res.data.deliveredTo : []);
      } catch (err) {
        if (active) {
          setErrorMsg(err.response?.data?.error || 'Could not load delivery details.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    fetchInfo();

    return () => {
      active = false;
    };
  }, [visible, conversationId, message?._id, refreshTrigger]);

  if (!message) return null;

  const iosBlue = isDark ? '#0A84FF' : '#007AFF';
  const sheetBg = isDark ? '#0F172A' : '#F2F2F7';
  const cardBg = isDark ? '#1E293B' : '#FFFFFF';
  const textColor = colors.text || (isDark ? '#F8FAFC' : '#0F172A');
  const subTextColor = colors.textSecondary || (isDark ? '#94A3B8' : '#64748B');
  const borderColor = colors.border || (isDark ? '#334155' : '#E2E8F0');
  const previewImg = resolveMediaUrl(message.attachment || message.imageUrl);
  const isAudio = message.type === 'audio' || Boolean(message.audioUrl);

  return (
    <Modal visible={visible} animationType="slide" transparent statusBarTranslucent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.sheet, { backgroundColor: sheetBg, paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={[styles.header, { backgroundColor: cardBg, borderBottomColor: borderColor }]}>
            <View style={styles.headerSpacer} />
            <Text style={[styles.headerTitle, { color: textColor }]}>Message Info</Text>
            <TouchableOpacity onPress={onClose} style={styles.doneBtn}>
              <Text style={[styles.doneText, { color: iosBlue }]}>Done</Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.scrollContent}>
            <View style={styles.previewSection}>
              <View style={[styles.sentBubblePreview, { backgroundColor: iosBlue }]}>
                {previewImg ? (
                  <Image source={{ uri: previewImg }} style={styles.previewImage} resizeMode="cover" />
                ) : null}
                {isAudio ? (
                  <View style={styles.previewAudioRow}>
                    <Ionicons name="mic" size={16} color="#FFFFFF" />
                    <Text style={styles.sentPreviewText}>
                      Voice message · {Math.max(0, Math.round(Number(message.audioDuration) || 0))}s
                    </Text>
                  </View>
                ) : message.text ? (
                  <Text style={styles.sentPreviewText} numberOfLines={4}>
                    {message.text}
                  </Text>
                ) : null}
                <Text style={styles.sentPreviewTime}>
                  {formatInfoTimestamp(message.createdAt)}
                </Text>
              </View>
            </View>

            {loading ? (
              <View style={styles.loadingBox}>
                <ActivityIndicator size="large" color={iosBlue} />
              </View>
            ) : errorMsg ? (
              <View style={[styles.groupCard, { backgroundColor: cardBg }]}>
                <Text style={[styles.emptyRowText, { color: subTextColor }]}>{errorMsg}</Text>
              </View>
            ) : (
              <>
                <Text style={[styles.sectionHeader, { color: subTextColor }]}>
                  READ BY ({readByList.length})
                </Text>
                <View style={[styles.groupCard, { backgroundColor: cardBg, borderColor }]}>
                  {readByList.length === 0 ? (
                    <Text style={[styles.emptyRowText, { color: subTextColor }]}>
                      No members have read this yet
                    </Text>
                  ) : (
                    readByList.map((member, idx) => {
                      const avatarUri = resolveMediaUrl(member.avatarUrl);
                      return (
                        <View key={member._id}>
                          {idx > 0 ? <View style={[styles.hairline, { backgroundColor: borderColor }]} /> : null}
                          <View style={styles.memberRow}>
                            <View style={[styles.avatar, { backgroundColor: isDark ? '#334155' : '#E0E7FF' }]}>
                              {avatarUri ? (
                                <ExpoImage source={{ uri: avatarUri }} style={styles.avatarImg} contentFit="cover" />
                              ) : (
                                <Text style={[styles.avatarInitial, { color: iosBlue }]}>
                                  {(member.name || 'S').charAt(0).toUpperCase()}
                                </Text>
                              )}
                            </View>
                            <View style={styles.memberMeta}>
                              <Text style={[styles.memberName, { color: textColor }]} numberOfLines={1}>
                                {member.name}
                              </Text>
                              {member.rollNumber ? (
                                <Text style={[styles.memberRoll, { color: subTextColor }]} numberOfLines={1}>
                                  {member.rollNumber}
                                </Text>
                              ) : null}
                            </View>
                            <View style={styles.statusCol}>
                              <View style={styles.statusTop}>
                                <Ionicons name="checkmark-done" size={16} color="#38BDF8" />
                                <Text style={[styles.statusTime, { color: subTextColor }]}>
                                  {formatInfoTimestamp(member.readAt)}
                                </Text>
                              </View>
                            </View>
                          </View>
                        </View>
                      );
                    })
                  )}
                </View>

                <Text style={[styles.sectionHeader, { color: subTextColor, marginTop: 18 }]}>
                  DELIVERED TO ({deliveredToList.length})
                </Text>
                <View style={[styles.groupCard, { backgroundColor: cardBg, borderColor }]}>
                  {deliveredToList.length === 0 ? (
                    <Text style={[styles.emptyRowText, { color: subTextColor }]}>
                      Read by everyone in the group
                    </Text>
                  ) : (
                    deliveredToList.map((member, idx) => {
                      const avatarUri = resolveMediaUrl(member.avatarUrl);
                      return (
                        <View key={member._id}>
                          {idx > 0 ? <View style={[styles.hairline, { backgroundColor: borderColor }]} /> : null}
                          <View style={styles.memberRow}>
                            <View style={[styles.avatar, { backgroundColor: isDark ? '#334155' : '#E0E7FF' }]}>
                              {avatarUri ? (
                                <ExpoImage source={{ uri: avatarUri }} style={styles.avatarImg} contentFit="cover" />
                              ) : (
                                <Text style={[styles.avatarInitial, { color: iosBlue }]}>
                                  {(member.name || 'S').charAt(0).toUpperCase()}
                                </Text>
                              )}
                            </View>
                            <View style={styles.memberMeta}>
                              <Text style={[styles.memberName, { color: textColor }]} numberOfLines={1}>
                                {member.name}
                              </Text>
                              {member.rollNumber ? (
                                <Text style={[styles.memberRoll, { color: subTextColor }]} numberOfLines={1}>
                                  {member.rollNumber}
                                </Text>
                              ) : null}
                            </View>
                            <View style={styles.statusCol}>
                              <View style={styles.statusTop}>
                                <Ionicons
                                  name={member.isDelivered ? 'checkmark-done' : 'checkmark'}
                                  size={16}
                                  color={subTextColor}
                                />
                                <Text style={[styles.statusTime, { color: subTextColor }]}>
                                  {member.isDelivered
                                    ? (formatInfoTimestamp(member.deliveredAt) || 'Delivered')
                                    : 'Sent'}
                                </Text>
                              </View>
                            </View>
                          </View>
                        </View>
                      );
                    })
                  )}
                </View>
              </>
            )}
          </ScrollView>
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
    height: '82%',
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
  headerSpacer: {
    minWidth: 52,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  doneBtn: {
    minWidth: 52,
    alignItems: 'flex-end',
  },
  doneText: {
    fontSize: 16,
    fontWeight: '600',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 28,
  },
  previewSection: {
    alignItems: 'flex-end',
    marginBottom: 20,
  },
  sentBubblePreview: {
    maxWidth: '85%',
    borderRadius: 16,
    borderBottomRightRadius: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  previewImage: {
    width: 180,
    height: 120,
    borderRadius: 10,
    marginBottom: 6,
  },
  previewAudioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sentPreviewText: {
    color: '#FFFFFF',
    fontSize: 14,
    lineHeight: 20,
  },
  sentPreviewTime: {
    color: 'rgba(255, 255, 255, 0.78)',
    fontSize: 11,
    marginTop: 4,
    textAlign: 'right',
  },
  loadingBox: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: 8,
    marginLeft: 6,
  },
  groupCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  hairline: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 62,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 12,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  avatarInitial: {
    fontSize: 15,
    fontWeight: '700',
  },
  memberMeta: {
    flex: 1,
  },
  memberName: {
    fontSize: 15,
    fontWeight: '600',
  },
  memberRoll: {
    fontSize: 12,
    marginTop: 1,
  },
  statusCol: {
    alignItems: 'flex-end',
  },
  statusTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statusTime: {
    fontSize: 12,
  },
  emptyRowText: {
    fontSize: 14,
    padding: 16,
    textAlign: 'center',
  },
});
