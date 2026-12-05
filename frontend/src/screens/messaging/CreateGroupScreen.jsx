import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  ScrollView,
  Switch,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import { Feather, Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { colors, radii } from '../../theme';
import { useTheme } from '../../context/ThemeContext';
import api, { resolveMediaUrl } from '../../utils/api';
import { pickImageFromGallery, appendAssetToFormData, isLocalImageAsset } from '../../utils/imagePicker';
import { invalidateCache } from '../../utils/queryCache';

export default function CreateGroupScreen({ navigation }) {
  const isFocused = useIsFocused();
  const { isDark, colors: activeColors } = useTheme();

  const [step, setStep] = useState(1); // 1: Select Accepted Friends, 2: Group Name/Icon/Settings
  const [search, setSearch] = useState('');
  const [allFriends, setAllFriends] = useState([]);
  const [selectedMembers, setSelectedMembers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [groupName, setGroupName] = useState('');
  const [groupDescription, setGroupDescription] = useState('');
  const [groupIcon, setGroupIcon] = useState(null);
  const [onlyAdminsCanMessage, setOnlyAdminsCanMessage] = useState(false);
  const [onlyAdminsCanEditInfo, setOnlyAdminsCanEditInfo] = useState(true);
  const [onlyAdminsCanAddMembers, setOnlyAdminsCanAddMembers] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadFriends = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/friends');
      const friendsList = Array.isArray(res.data?.friends) ? res.data.friends : [];
      friendsList.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      setAllFriends(friendsList);
    } catch (err) {
      console.warn('Load accepted friends error:', err?.message || err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFriends();
  }, [loadFriends]);

  const candidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allFriends;
    return allFriends.filter(
      (f) =>
        (f.name || '').toLowerCase().includes(q) ||
        (f.rollNumber || '').toLowerCase().includes(q) ||
        (f.department || '').toLowerCase().includes(q)
    );
  }, [allFriends, search]);

  const handleSearchChange = (text) => {
    setSearch(text);
  };

  const toggleMember = (user) => {
    setSelectedMembers((prev) => {
      const exists = prev.some((m) => String(m._id) === String(user._id));
      if (exists) return prev.filter((m) => String(m._id) !== String(user._id));
      return [...prev, user];
    });
  };

  const handlePickIcon = async () => {
    const assets = await pickImageFromGallery({ allowsEditing: true, aspect: [1, 1] });
    if (assets && assets[0]) {
      setGroupIcon(assets[0]);
    }
  };

  const handleCreateGroup = async () => {
    const cleanName = groupName.trim();
    if (!cleanName) {
      Alert.alert('Group Name Required', 'Please enter a name for this group.');
      return;
    }
    if (selectedMembers.length === 0) {
      Alert.alert('Friends Required', 'Select at least 1 accepted friend to invite to the group.');
      return;
    }

    setSubmitting(true);
    try {
      const memberIds = selectedMembers.map((m) => m._id);
      let res;

      if (groupIcon && isLocalImageAsset(groupIcon)) {
        const formData = new FormData();
        formData.append('groupName', cleanName);
        formData.append('groupDescription', groupDescription.trim());
        formData.append('memberIds', JSON.stringify(memberIds));
        formData.append('onlyAdminsCanMessage', String(onlyAdminsCanMessage));
        formData.append('onlyAdminsCanEditInfo', String(onlyAdminsCanEditInfo));
        formData.append('onlyAdminsCanAddMembers', String(onlyAdminsCanAddMembers));
        await appendAssetToFormData(formData, 'groupAvatar', groupIcon, 'group', 0);
        res = await api.post('/conversations/groups', formData, { timeout: 60000 });
      } else {
        res = await api.post('/conversations/groups', {
          groupName: cleanName,
          groupDescription: groupDescription.trim(),
          memberIds,
          onlyAdminsCanMessage,
          onlyAdminsCanEditInfo,
          onlyAdminsCanAddMembers,
        });
      }

      const conv = res.data?.conversation;
      invalidateCache('conversations:list');
      const count = selectedMembers.length;
      Alert.alert(
        'Group Created',
        `Group created! Invitations sent to ${count} friend${count === 1 ? '' : 's'}.`
      );
      if (conv?._id) {
        navigation.replace('Chat', {
          conversationId: conv._id,
          conversation: conv,
        });
      } else {
        navigation.goBack();
      }
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to create group.');
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (isFocused) {
      loadFriends();
    }
  }, [isFocused, loadFriends]);

  const pageBg = activeColors.background;
  const cardBg = activeColors.card;
  const cardBorder = activeColors.border;
  const selectedIds = new Set(selectedMembers.map((m) => String(m._id)));

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: pageBg }]} edges={['top', 'bottom']}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: cardBg, borderBottomColor: cardBorder }]}>
        <TouchableOpacity
          onPress={() => (step === 2 ? setStep(1) : navigation.goBack())}
          style={styles.headerBtn}
        >
          <Feather name="arrow-left" size={22} color={activeColors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 8 }}>
          <Text style={[styles.headerTitle, { color: activeColors.text }]}>
            {step === 1 ? 'New Group' : 'Group Details'}
          </Text>
          <Text style={[styles.headerSub, { color: activeColors.textSecondary }]}>
            {step === 1
              ? `${selectedMembers.length} friend${selectedMembers.length === 1 ? '' : 's'} to invite`
              : `You + ${selectedMembers.length} invited friend${selectedMembers.length === 1 ? '' : 's'}`}
          </Text>
        </View>
      </View>

      {step === 1 ? (
        <>
          {/* Privacy Notice */}
          <View style={[styles.privacyBanner, { backgroundColor: isDark ? 'rgba(37, 99, 235, 0.16)' : '#EFF6FF', borderBottomColor: isDark ? 'rgba(59, 130, 246, 0.35)' : '#BFDBFE' }]}>
            <Feather name="shield" size={15} color={isDark ? '#93C5FD' : '#1D4ED8'} />
            <Text style={[styles.privacyBannerText, { color: isDark ? '#BFDBFE' : '#1E40AF' }]}>
              Only your accepted friends can be invited to groups. They must accept your invite before joining.
            </Text>
          </View>
          {/* Selected Chips */}
          {selectedMembers.length > 0 && (
            <View style={[styles.selectedChipsWrap, { backgroundColor: cardBg, borderBottomColor: cardBorder }]}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.selectedScroll}>
                {selectedMembers.map((m) => (
                  <TouchableOpacity
                    key={m._id}
                    style={[styles.selectedChip, { backgroundColor: isDark ? 'rgba(37, 99, 235, 0.25)' : '#DBEAFE' }]}
                    onPress={() => toggleMember(m)}
                  >
                    <View style={styles.chipAvatar}>
                      <Text style={styles.chipAvatarText}>{(m.name || 'S').charAt(0).toUpperCase()}</Text>
                    </View>
                    <Text style={[styles.chipName, { color: isDark ? '#E0F2FE' : '#1E3A8A' }]} numberOfLines={1}>
                      {(m.name || '').split(' ')[0]}
                    </Text>
                    <Feather name="x" size={14} color={isDark ? '#93C5FD' : '#1D4ED8'} />
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {/* Search */}
          <View style={[styles.searchWrap, { backgroundColor: cardBg, borderBottomColor: cardBorder }]}>
            <View style={[styles.searchPill, { backgroundColor: isDark ? '#0F172A' : '#F1F5F9', borderColor: cardBorder }]}>
              <Feather name="search" size={17} color={activeColors.textSecondary} />
              <TextInput
                style={[styles.searchInput, { color: activeColors.text }]}
                placeholder="Search accepted friends by name or Roll No..."
                placeholderTextColor={colors.textTertiary}
                value={search}
                onChangeText={handleSearchChange}
                autoCapitalize="none"
              />
              {search.length > 0 && (
                <TouchableOpacity onPress={() => handleSearchChange('')}>
                  <Feather name="x" size={16} color={activeColors.textSecondary} />
                </TouchableOpacity>
              )}
            </View>
          </View>

          {loading ? (
            <View style={styles.centerLoader}>
              <ActivityIndicator size="large" color={colors.primary} />
            </View>
          ) : (
            <FlatList
              data={candidates}
              keyExtractor={(item) => item._id}
              contentContainerStyle={styles.listContent}
              renderItem={({ item }) => {
                const isSelected = selectedIds.has(String(item._id));
                const avatarUri = resolveMediaUrl(item.avatarUrl);
                return (
                  <TouchableOpacity
                    style={[
                      styles.memberRow,
                      { backgroundColor: cardBg, borderColor: isSelected ? colors.primary : cardBorder },
                    ]}
                    onPress={() => toggleMember(item)}
                    activeOpacity={0.8}
                  >
                    <View style={styles.avatarWrap}>
                      {avatarUri ? (
                        <ExpoImage source={{ uri: avatarUri }} style={styles.avatarImg} contentFit="cover" />
                      ) : (
                        <Text style={styles.avatarLetter}>{(item.name || 'S').charAt(0).toUpperCase()}</Text>
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={[styles.memberName, { color: activeColors.text }]} numberOfLines={1}>
                          {item.name}
                        </Text>
                        {item.rollNumber ? (
                          <View style={styles.rollPill}>
                            <Text style={styles.rollPillText}>{item.rollNumber}</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={[styles.memberSub, { color: activeColors.textSecondary }]}>
                        {[item.department, item.yearOfStudy || item.year].filter(Boolean).join(' · ') || 'COMSATS Student'}
                      </Text>
                    </View>
                    <View style={[styles.checkCircle, isSelected && styles.checkCircleActive]}>
                      {isSelected && <Feather name="check" size={14} color="#FFFFFF" />}
                    </View>
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={
                allFriends.length === 0 ? (
                  <View style={styles.emptyBox}>
                    <Ionicons name="people-outline" size={44} color="#94A3B8" />
                    <Text style={[styles.emptyTitle, { color: activeColors.text }]}>No Friends Yet</Text>
                    <Text style={[styles.emptySub, { color: activeColors.textSecondary }]}>
                      Add friends from Campus Directory first before inviting them to a group
                    </Text>
                    <TouchableOpacity
                      style={styles.findFriendsBtn}
                      onPress={() => navigation.navigate('PeopleDirectory', { initialTab: 'find' })}
                      activeOpacity={0.85}
                    >
                      <Ionicons name="person-add-outline" size={16} color="#FFFFFF" />
                      <Text style={styles.findFriendsBtnText}>Find Friends</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <View style={styles.emptyBox}>
                    <Text style={[styles.emptySub, { color: activeColors.textSecondary }]}>
                      No accepted friends matched your search.
                    </Text>
                  </View>
                )
              }
            />
          )}

          {/* Footer Next Button */}
          <View style={[styles.footerBar, { backgroundColor: cardBg, borderTopColor: cardBorder }]}>
            <TouchableOpacity
              style={[styles.primaryBtn, selectedMembers.length === 0 && { opacity: 0.5 }]}
              disabled={selectedMembers.length === 0}
              onPress={() => setStep(2)}
            >
              <Text style={styles.primaryBtnText}>
                Next ({selectedMembers.length} Selected)
              </Text>
              <Feather name="arrow-right" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </>
      ) : (
        <ScrollView contentContainerStyle={styles.step2Content} keyboardShouldPersistTaps="handled">
          {/* Icon + Name Card */}
          <View style={[styles.card, { backgroundColor: cardBg, borderColor: cardBorder }]}>
            <View style={styles.iconAndNameRow}>
              <TouchableOpacity style={styles.groupIconPicker} onPress={handlePickIcon} activeOpacity={0.85}>
                {groupIcon?.uri ? (
                  <ExpoImage source={{ uri: groupIcon.uri }} style={styles.groupIconImg} contentFit="cover" />
                ) : (
                  <Ionicons name="people-outline" size={30} color={colors.primary} />
                )}
                <View style={styles.cameraBadge}>
                  <Feather name="camera" size={11} color="#FFFFFF" />
                </View>
              </TouchableOpacity>

              <TextInput
                style={[styles.groupNameInput, { color: activeColors.text, borderBottomColor: cardBorder }]}
                placeholder="Group Name (e.g. FYP Squad)"
                placeholderTextColor={colors.textTertiary}
                value={groupName}
                onChangeText={setGroupName}
                maxLength={80}
              />
            </View>

            <TextInput
              style={[
                styles.groupDescInput,
                { backgroundColor: isDark ? '#0F172A' : '#F8FAFC', borderColor: cardBorder, color: activeColors.text },
              ]}
              placeholder="Optional group description or rules..."
              placeholderTextColor={colors.textTertiary}
              value={groupDescription}
              onChangeText={setGroupDescription}
              maxLength={300}
              multiline
              numberOfLines={3}
            />
          </View>

          {/* Group Rules */}
          <Text style={[styles.sectionTitle, { color: activeColors.text }]}>Group Permissions</Text>
          <View style={[styles.card, { backgroundColor: cardBg, borderColor: cardBorder, paddingVertical: 6 }]}>
            <View style={[styles.settingRow, { borderBottomColor: cardBorder }]}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={[styles.settingTitle, { color: activeColors.text }]}>Only Admins Can Send Messages</Text>
                <Text style={[styles.settingSub, { color: activeColors.textSecondary }]}>
                  Announcement mode: only admins can post in chat
                </Text>
              </View>
              <Switch value={onlyAdminsCanMessage} onValueChange={setOnlyAdminsCanMessage} />
            </View>

            <View style={[styles.settingRow, { borderBottomColor: cardBorder }]}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={[styles.settingTitle, { color: activeColors.text }]}>Only Admins Can Edit Group Info</Text>
                <Text style={[styles.settingSub, { color: activeColors.textSecondary }]}>
                  Lock name, icon & description editing to admins
                </Text>
              </View>
              <Switch value={onlyAdminsCanEditInfo} onValueChange={setOnlyAdminsCanEditInfo} />
            </View>

            <View style={[styles.settingRow, { borderBottomWidth: 0 }]}>
              <View style={{ flex: 1, paddingRight: 12 }}>
                <Text style={[styles.settingTitle, { color: activeColors.text }]}>Only Admins Can Add Members</Text>
                <Text style={[styles.settingSub, { color: activeColors.textSecondary }]}>
                  Restrict adding new students to group admins
                </Text>
              </View>
              <Switch value={onlyAdminsCanAddMembers} onValueChange={setOnlyAdminsCanAddMembers} />
            </View>
          </View>

          {/* Selected Friends Summary */}
          <Text style={[styles.sectionTitle, { color: activeColors.text }]}>
            Friends to Invite ({selectedMembers.length})
          </Text>
          <View style={styles.participantsGrid}>
            {selectedMembers.map((m) => (
              <View key={m._id} style={[styles.participantMiniChip, { backgroundColor: cardBg, borderColor: cardBorder }]}>
                <Text style={[styles.participantMiniText, { color: activeColors.text }]} numberOfLines={1}>
                  {m.name} {m.rollNumber ? `(${m.rollNumber})` : ''}
                </Text>
              </View>
            ))}
          </View>

          <TouchableOpacity
            style={[styles.primaryBtn, { marginTop: 22 }, (!groupName.trim() || submitting) && { opacity: 0.65 }]}
            onPress={handleCreateGroup}
            disabled={!groupName.trim() || submitting}
          >
            {submitting ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Feather name="send" size={17} color="#FFFFFF" />
                <Text style={styles.primaryBtnText}>Create & Send Invites</Text>
              </>
            )}
          </TouchableOpacity>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  headerBtn: { padding: 6 },
  headerTitle: { fontSize: 18, fontWeight: '800' },
  headerSub: { fontSize: 12, marginTop: 1 },
  selectedChipsWrap: { paddingVertical: 10, borderBottomWidth: 1 },
  selectedScroll: { paddingHorizontal: 16, gap: 8 },
  selectedChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#DBEAFE',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: radii.full,
  },
  chipAvatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#1D4ED8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipAvatarText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  chipName: { color: '#1E3A8A', fontSize: 12, fontWeight: '700', maxWidth: 80 },
  searchWrap: { paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1 },
  searchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  searchInput: { flex: 1, fontSize: 14, paddingVertical: 0 },
  centerLoader: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  listContent: { padding: 16, gap: 10, paddingBottom: 100 },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1.5,
  },
  avatarWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarImg: { width: '100%', height: '100%' },
  avatarLetter: { fontSize: 16, fontWeight: '800', color: '#1D4ED8' },
  memberName: { fontSize: 15, fontWeight: '700', flexShrink: 1 },
  rollPill: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radii.full,
  },
  rollPillText: { fontSize: 10, fontWeight: '800', color: '#1D4ED8' },
  memberSub: { fontSize: 12, marginTop: 2 },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkCircleActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  footerBar: { padding: 16, borderTopWidth: 1 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    paddingVertical: 14,
    borderRadius: radii.full,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  step2Content: { padding: 16, paddingBottom: 40 },
  card: { borderRadius: 18, padding: 16, borderWidth: 1, marginBottom: 16 },
  iconAndNameRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  groupIconPicker: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  groupIconImg: { width: 68, height: 68, borderRadius: 34 },
  cameraBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#181A1F',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupNameInput: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    borderBottomWidth: 1.5,
    paddingVertical: 8,
  },
  groupDescInput: {
    marginTop: 14,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    fontSize: 13,
    minHeight: 74,
    textAlignVertical: 'top',
  },
  sectionTitle: { fontSize: 14, fontWeight: '800', marginBottom: 8 },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  settingTitle: { fontSize: 14, fontWeight: '700' },
  settingSub: { fontSize: 12, marginTop: 2 },
  participantsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  participantMiniChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.full,
    borderWidth: 1,
  },
  participantMiniText: { fontSize: 12, fontWeight: '600' },
  emptyBox: { alignItems: 'center', paddingVertical: 40, paddingHorizontal: 20 },
  emptyTitle: { fontSize: 17, fontWeight: '800', marginTop: 12 },
  emptySub: { fontSize: 13, textAlign: 'center', marginTop: 6, lineHeight: 19 },
  findFriendsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: radii.full,
    marginTop: 16,
  },
  findFriendsBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  privacyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EFF6FF',
    borderBottomWidth: 1,
    borderBottomColor: '#BFDBFE',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  privacyBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#1E40AF',
    lineHeight: 17,
  },
});
