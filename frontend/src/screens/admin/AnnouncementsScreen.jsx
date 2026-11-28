import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  TextInput,
  ActivityIndicator,
  Alert,
  Modal,
  RefreshControl,
  ScrollView
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { colors, spacing, typography, radii, shadows, getTheme } from '../../theme';
import api from '../../utils/api';
import { useAuthStore } from '../../store/authStore';
import AdminEmptyState from '../../components/admin/AdminEmptyState';

const AUDIENCES = [
  { id: 'all', label: 'All Students' },
  { id: 'department', label: 'By Department' },
  { id: 'year', label: 'By Year of Study' }
];

const DEPARTMENTS = ['BCS', 'BSE', 'BEE', 'CVE', 'BBA', 'PHY', 'MAT', 'ENG'];
const YEARS = ['1st Year', '2nd Year', '3rd Year', '4th Year', 'Graduate'];

export default function AnnouncementsScreen({ navigation }) {
  const { isDark } = useAuthStore();
  const theme = getTheme(isDark);
  const activeColors = theme.colors;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [announcements, setAnnouncements] = useState([]);

  // Create Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState('all');
  const [department, setDepartment] = useState('BCS');
  const [yearOfStudy, setYearOfStudy] = useState('1st Year');
  const [sending, setSending] = useState(false);

  const fetchAnnouncements = async () => {
    try {
      const res = await api.get('/admin/announcements');
      setAnnouncements(res.data.announcements || []);
    } catch (err) {
      console.error('Error fetching announcements:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchAnnouncements();
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    fetchAnnouncements();
  };

  const handleSend = async () => {
    if (!title.trim() || title.trim().length < 3) {
      Alert.alert('Validation Error', 'Title must be at least 3 characters.');
      return;
    }
    if (!body.trim() || body.trim().length < 5) {
      Alert.alert('Validation Error', 'Message body must be at least 5 characters.');
      return;
    }

    setSending(true);
    try {
      const payload = {
        title: title.trim(),
        body: body.trim(),
        audience,
        department: audience === 'department' ? department : undefined,
        yearOfStudy: audience === 'year' ? yearOfStudy : undefined
      };

      const res = await api.post('/admin/announcements', payload);
      Alert.alert('Dispatched!', `Announcement sent to ${res.data.recipientCount} students.`);
      setShowCreateModal(false);
      setTitle('');
      setBody('');
      setAudience('all');
      fetchAnnouncements();
    } catch (err) {
      console.error('Error dispatching announcement:', err);
      Alert.alert('Error', err.response?.data?.error || 'Failed to dispatch announcement.');
    } finally {
      setSending(false);
    }
  };

  const renderAnnouncementCard = ({ item }) => {
    const dateStr = new Date(item.createdAt).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    let audienceBadge = 'ALL STUDENTS';
    if (item.audience === 'department') audienceBadge = `DEPT: ${item.targetDepartment}`;
    if (item.audience === 'year') audienceBadge = `YEAR: ${item.targetYear}`;

    return (
      <View style={[styles.card, { backgroundColor: activeColors.surface, borderColor: activeColors.border }]}>
        <View style={styles.cardHeader}>
          <View style={styles.badgeWrapper}>
            <Text style={styles.badgeText}>{audienceBadge}</Text>
          </View>
          <Text style={styles.dateText}>{dateStr}</Text>
        </View>

        <Text style={styles.cardTitle}>{item.title}</Text>
        <Text style={styles.cardBody}>{item.body}</Text>

        <View style={styles.cardFooter}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Feather name="users" size={13} color={colors.textTertiary} />
            <Text style={styles.footerText}>{item.recipientCount} Recipients</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Feather name="user-check" size={13} color={colors.textTertiary} />
            <Text style={styles.footerText}>By: {item.sender?.name || 'Admin'}</Text>
          </View>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: activeColors.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: activeColors.surface, borderBottomColor: activeColors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Feather name="arrow-left" size={24} color={activeColors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: activeColors.text }]}>Platform Announcements</Text>
        <TouchableOpacity
          onPress={() => setShowCreateModal(true)}
          style={[styles.composeBtn, { backgroundColor: activeColors.primary }]}
        >
          <Feather name="plus" size={18} color="#FFFFFF" />
          <Text style={styles.composeBtnText}>New</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={announcements}
          keyExtractor={(item) => item._id}
          renderItem={renderAnnouncementCard}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            <AdminEmptyState
              icon="radio"
              title="No Announcements Sent"
              subtitle="Send targeted or campus-wide push and in-app notifications."
            />
          }
        />
      )}

      {/* Compose Announcement Modal */}
      <Modal visible={showCreateModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <Feather name="send" size={20} color={colors.primary} />
                <Text style={styles.modalTitle}>New Announcement</Text>
              </View>
              <TouchableOpacity onPress={() => setShowCreateModal(false)}>
                <Feather name="x" size={22} color={colors.textTertiary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              {/* Audience Selector */}
              <Text style={styles.label}>Select Target Audience</Text>
              <View style={styles.audienceRow}>
                {AUDIENCES.map(a => {
                  const isSel = audience === a.id;
                  return (
                    <TouchableOpacity
                      key={a.id}
                      onPress={() => setAudience(a.id)}
                      style={[styles.audienceChip, isSel && styles.audienceChipActive]}
                    >
                      <Text style={[styles.audienceChipText, isSel && styles.audienceChipTextActive]}>
                        {a.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {audience === 'department' && (
                <View style={styles.subSelectWrapper}>
                  <Text style={styles.label}>Choose Department</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexDirection: 'row', gap: 6 }}>
                    {DEPARTMENTS.map(d => (
                      <TouchableOpacity
                        key={d}
                        onPress={() => setDepartment(d)}
                        style={[styles.pill, department === d && styles.pillActive]}
                      >
                        <Text style={[styles.pillText, department === d && styles.pillTextActive]}>{d}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              )}

              {audience === 'year' && (
                <View style={styles.subSelectWrapper}>
                  <Text style={styles.label}>Choose Year of Study</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexDirection: 'row', gap: 6 }}>
                    {YEARS.map(y => (
                      <TouchableOpacity
                        key={y}
                        onPress={() => setYearOfStudy(y)}
                        style={[styles.pill, yearOfStudy === y && styles.pillActive]}
                      >
                        <Text style={[styles.pillText, yearOfStudy === y && styles.pillTextActive]}>{y}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              )}

              {/* Title input */}
              <Text style={styles.label}>Announcement Title</Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="e.g. Library Hours During Midterms"
                placeholderTextColor={colors.textTertiary}
                style={styles.input}
              />

              {/* Message body input */}
              <Text style={styles.label}>Message Body</Text>
              <TextInput
                value={body}
                onChangeText={setBody}
                placeholder="Write message content to be pushed to students..."
                placeholderTextColor={colors.textTertiary}
                multiline
                numberOfLines={4}
                style={[styles.input, { height: 100, textAlignVertical: 'top' }]}
              />

              <View style={styles.noteBox}>
                <Feather name="info" size={14} color={colors.primary} />
                <Text style={styles.noteText}>
                  Respects student preferences (Platform Announcements toggle). Pushes sent in chunks of 100 via Expo API.
                </Text>
              </View>

              <TouchableOpacity
                onPress={handleSend}
                disabled={sending}
                style={[styles.sendBtn, { backgroundColor: colors.primary }]}
              >
                {sending ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <>
                    <Feather name="send" size={16} color="#FFFFFF" />
                    <Text style={styles.sendBtnText}>Send Announcement</Text>
                  </>
                )}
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
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.base,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backBtn: { padding: spacing.xs },
  headerTitle: { ...typography.h3, fontWeight: '700' },
  composeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
  },
  composeBtnText: {
    ...typography.caption,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  listContent: { padding: spacing.base },
  card: {
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.base,
    marginBottom: spacing.base,
    ...shadows.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  badgeWrapper: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.sm,
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.primary,
    letterSpacing: 0.5,
  },
  dateText: {
    fontSize: 11,
    color: colors.textTertiary,
  },
  cardTitle: {
    ...typography.body,
    fontWeight: '700',
    color: colors.text,
    marginVertical: 4,
  },
  cardBody: {
    ...typography.body,
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
    marginBottom: spacing.sm,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: spacing.xs,
  },
  footerText: {
    fontSize: 11,
    color: colors.textTertiary,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.65)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: radii.xl,
    borderTopRightRadius: radii.xl,
    padding: spacing.lg,
    maxHeight: '90%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.base,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    paddingBottom: spacing.sm,
  },
  modalTitle: { ...typography.h3, fontWeight: '700', color: colors.text },
  label: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: spacing.xs,
    marginTop: spacing.sm,
  },
  audienceRow: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  audienceChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
  },
  audienceChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  audienceChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  audienceChipTextActive: {
    color: '#FFFFFF',
  },
  subSelectWrapper: {
    marginVertical: spacing.xs,
  },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#F8FAFC',
    marginRight: 6,
  },
  pillActive: {
    backgroundColor: '#EFF6FF',
    borderColor: colors.primary,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  pillTextActive: {
    color: colors.primary,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    padding: spacing.sm,
    ...typography.body,
    fontSize: 13,
    color: colors.text,
    backgroundColor: '#F8FAFC',
  },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    padding: spacing.sm,
    borderRadius: radii.md,
    marginVertical: spacing.base,
  },
  noteText: {
    fontSize: 11,
    color: colors.primary,
    flex: 1,
    lineHeight: 15,
  },
  sendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.base,
    borderRadius: radii.md,
    marginTop: spacing.xs,
    marginBottom: spacing.xl,
  },
  sendBtnText: {
    ...typography.body,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
