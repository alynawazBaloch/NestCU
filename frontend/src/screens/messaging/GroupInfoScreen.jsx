import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Switch,
  Modal,
  TextInput,
  FlatList,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather, Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { colors, radii, getTheme } from '../../theme';
import api, { resolveMediaUrl } from '../../utils/api';
import { pickImageFromGallery, appendAssetToFormData, isLocalImageAsset } from '../../utils/imagePicker';
import { invalidateCache } from '../../utils/queryCache';
import { useAuthStore } from '../../store/authStore';
import { useSocket } from '../../context/SocketContext';

const toIdStr = (v) => (v?._id || v)?.toString() || '';

export default function GroupInfoScreen({ route, navigation }) {
  const { conversationId, initialConversation } = route.params || {};
  const { user: currentUser, isDark } = useAuthStore();
  const activeColors = getTheme(isDark).colors;
  const { on, off, joinRoom } = useSocket();

  const myId = toIdStr(currentUser?._id || currentUser?.id);
  const [group, setGroup] = useState(initialConversation || null);
  const [loading, setLoading] = useState(!initialConversation);
  const [busy, setBusy] = useState(false);

  // Edit Info Modal
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');

  // Member Action Sheet Modal
  const [selectedMember, setSelectedMember] = useState(null);

  // Invite Friends Modal
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [allFriends, setAllFriends] = useState([]);
  const [selectedToAdd, setSelectedToAdd] = useState([]);
  const [loadingCandidates, setLoadingCandidates] = useState(false);

  const fetchGroup = useCallback(async () => {
    if (!conversationId) return;
    try {
      const res = await api.get(`/conversations/${conversationId}`);
      if (res.data?.conversation) {
        setGroup(res.data.conversation);
      }
    } catch (err) {
      if (err?.response?.status === 404 || err?.response?.status === 403) {
        navigation.goBack();
      }
    } finally {
      setLoading(false);
    }
  }, [conversationId, navigation]);

  useEffect(() => {
    fetchGroup();
    if (conversationId) joinRoom('conversation', conversationId);
  }, [fetchGroup, conversationId, joinRoom]);

  useEffect(() => {
    const handleUpdated = (payload) => {
      if (toIdStr(payload?.conversation?._id) === toIdStr(conversationId)) {
        setGroup(payload.conversation);
      }
    };
    const handleRemovedOrDeleted = (payload) => {
      if (toIdStr(payload?.conversationId) === toIdStr(conversationId)) {
        invalidateCache('conversations:list');
        navigation.navigate('MainTab', { screen: 'Messages' });
      }
    };
    const handleInviteEvent = (payload) => {
      if (toIdStr(payload?.conversationId) === toIdStr(conversationId)) {
        if (payload?.conversation) {
          setGroup(payload.conversation);
        } else {
          fetchGroup();
        }
      }
    };
    on('group:updated', handleUpdated);
    on('group:invite_accepted', handleInviteEvent);
    on('group:invite_rejected', handleInviteEvent);
    on('group:removed', handleRemovedOrDeleted);
    on('group:deleted', handleRemovedOrDeleted);
    return () => {
      off('group:updated', handleUpdated);
      off('group:invite_accepted', handleInviteEvent);
      off('group:invite_rejected', handleInviteEvent);
      off('group:removed', handleRemovedOrDeleted);
      off('group:deleted', handleRemovedOrDeleted);
    };
  }, [on, off, conversationId, navigation, fetchGroup]);

  const participants = Array.isArray(group?.participants) ? group.participants : [];
  const pendingInvites = Array.isArray(group?.pendingInvites) ? group.pendingInvites : [];
  const adminIds = new Set([
    ...(group?.admins || []).map(toIdStr),
    ...(group?.createdBy ? [toIdStr(group.createdBy)] : []),
  ]);
  const creatorId = toIdStr(group?.createdBy);
  const isCreator = Boolean(myId && creatorId && myId === creatorId);
  const isAdmin = Boolean(myId && adminIds.has(myId));
  const settings = group?.groupSettings || {};
  const canEditInfo = isAdmin || settings.onlyAdminsCanEditInfo === false;
  const canAddMembers = isAdmin || !settings.onlyAdminsCanAddMembers;

  const handleChangeGroupIcon = async () => {
    if (!canEditInfo || busy) return;
    const assets = await pickImageFromGallery({ allowsEditing: true, aspect: [1, 1] });
    if (!assets || !assets[0] || !isLocalImageAsset(assets[0])) return;

    setBusy(true);
    try {
      const formData = new FormData();
      await appendAssetToFormData(formData, 'groupAvatar', assets[0], 'group', 0);
      const res = await api.patch(`/conversations/${conversationId}/group`, formData, { timeout: 60000 });
      if (res.data?.conversation) setGroup(res.data.conversation);
      invalidateCache('conversations:list');
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Could not update group icon.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenEditModal = () => {
    setEditName(group?.groupName || '');
    setEditDesc(group?.groupDescription || '');
    setEditModalOpen(true);
  };

  const handleSaveEditInfo = async () => {
    if (!editName.trim()) {
      Alert.alert('Invalid Name', 'Group name cannot be empty.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.patch(`/conversations/${conversationId}/group`, {
        groupName: editName.trim(),
        groupDescription: editDesc.trim(),
      });
      if (res.data?.conversation) setGroup(res.data.conversation);
      invalidateCache('conversations:list');
      setEditModalOpen(false);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to update group info.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleSetting = async (field, nextVal) => {
    if (!isAdmin || busy) return;
    setGroup((prev) =>
      prev ? { ...prev, groupSettings: { ...(prev.groupSettings || {}), [field]: nextVal } } : prev
    );
    try {
      const res = await api.patch(`/conversations/${conversationId}/group`, { [field]: nextVal });
      if (res.data?.conversation) setGroup(res.data.conversation);
      invalidateCache('conversations:list');
    } catch (err) {
      fetchGroup();
      Alert.alert('Error', err.response?.data?.error || 'Failed to update group setting.');
    }
  };

  const loadFriendCandidates = useCallback(async () => {
    setLoadingCandidates(true);
    try {
      const res = await api.get('/friends');
      const friendsList = Array.isArray(res.data?.friends) ? res.data.friends : [];
      friendsList.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
      setAllFriends(friendsList);
    } catch (err) {
      console.warn('Load accepted friends error:', err?.message || err);
    } finally {
      setLoadingCandidates(false);
    }
  }, []);

  const candidates = useMemo(() => {
    const existingSet = new Set(participants.map(toIdStr));
    const pendingSet = new Set(pendingInvites.map((inv) => toIdStr(inv.invitedUser)));
    const eligible = allFriends.filter((u) => {
      const id = toIdStr(u._id);
      return id && !existingSet.has(id) && !pendingSet.has(id);
    });
    const q = memberSearch.trim().toLowerCase();
    if (!q) return eligible;
    return eligible.filter(
      (u) =>
        (u.name || '').toLowerCase().includes(q) ||
        (u.rollNumber || '').toLowerCase().includes(q) ||
        (u.department || '').toLowerCase().includes(q)
    );
  }, [allFriends, participants, pendingInvites, memberSearch]);

  const handleOpenAddModal = () => {
    setSelectedToAdd([]);
    setMemberSearch('');
    setAddModalOpen(true);
    loadFriendCandidates();
  };

  const handleMemberSearchChange = (text) => {
    setMemberSearch(text);
  };

  const handleConfirmAddMembers = async () => {
    if (selectedToAdd.length === 0) return;
    setBusy(true);
    try {
      const res = await api.post(`/conversations/${conversationId}/members`, {
        memberIds: selectedToAdd,
      });
      if (res.data?.conversation) setGroup(res.data.conversation);
      invalidateCache('conversations:list');
      const count = selectedToAdd.length;
      setAddModalOpen(false);
      Alert.alert(
        'Invitations Sent',
        `Invited ${count} friend${count === 1 ? '' : 's'} to join this group.`
      );
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Could not send group invitations.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelPendingInvite = (invite) => {
    const targetName = invite?.invitedUser?.name || 'this friend';
    Alert.alert('Cancel Invitation', `Cancel pending group invitation for ${targetName}?`, [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Cancel Invite',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            const res = await api.delete(`/conversations/${conversationId}/group-invites/${invite._id}`);
            if (res.data?.conversation) {
              setGroup(res.data.conversation);
            } else {
              fetchGroup();
            }
          } catch (err) {
            Alert.alert('Error', err.response?.data?.error || 'Could not cancel invitation.');
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const handleMessageMember = async (member) => {
    const memberId = toIdStr(member);
    setSelectedMember(null);
    try {
      const res = await api.post('/conversations', { recipientId: memberId, contextType: 'general' });
      const conv = res.data?.conversation;
      if (conv?._id) {
        navigation.navigate('Chat', {
          conversationId: conv._id,
          conversation: conv,
          recipientId: memberId,
          recipientName: member.name,
          recipientAvatar: member.avatarUrl,
        });
      }
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Could not open direct chat.');
    }
  };

  const handleToggleAdmin = async (member, makeAdmin) => {
    const memberId = toIdStr(member);
    setSelectedMember(null);
    setBusy(true);
    try {
      const res = makeAdmin
        ? await api.post(`/conversations/${conversationId}/admins/${memberId}`)
        : await api.delete(`/conversations/${conversationId}/admins/${memberId}`);
      if (res.data?.conversation) setGroup(res.data.conversation);
    } catch (err) {
      Alert.alert('Error', err.response?.data?.error || 'Failed to update admin status.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = (member) => {
    const memberId = toIdStr(member);
    setSelectedMember(null);
    Alert.alert('Remove Member', `Remove ${member.name} from this group?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            const res = await api.delete(`/conversations/${conversationId}/members/${memberId}`);
            if (res.data?.conversation) setGroup(res.data.conversation);
            invalidateCache('conversations:list');
          } catch (err) {
            Alert.alert('Error', err.response?.data?.error || 'Failed to remove member.');
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const handleExitGroup = () => {
    Alert.alert('Exit Group', 'Are you sure you want to leave this group?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Exit Group',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            await api.delete(`/conversations/${conversationId}/members/${myId}`);
            invalidateCache('conversations:list');
            navigation.navigate('MainTab', { screen: 'Messages' });
          } catch (err) {
            Alert.alert('Error', err.response?.data?.error || 'Could not leave group.');
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const handleDeleteGroup = () => {
    Alert.alert(
      'Delete Group',
      'Are you sure you want to permanently delete this group and all its messages for everyone?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Group',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              await api.delete(`/conversations/${conversationId}`);
              invalidateCache('conversations:list');
              navigation.navigate('MainTab', { screen: 'Messages' });
            } catch (err) {
              Alert.alert('Error', err.response?.data?.error || 'Could not delete group.');
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  const pageBg = isDark ? activeColors.background : '#F8FAFC';
  const cardBg = isDark ? activeColors.surfaceAlt : '#FFFFFF';
  const cardBorder = isDark ? activeColors.border : '#E2E8F0';
  const groupAvatarUri = resolveMediaUrl(group?.groupAvatar);

  if (loading) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: pageBg }]} edges={['top']}>
        <View style={[styles.header, { backgroundColor: cardBg, borderBottomColor: cardBorder }]}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn}>
            <Feather name="arrow-left" size={22} color={activeColors.text} />
          </TouchableOpacity>
          <Text style={[styles.headerTitle, { color: activeColors.text }]}>Group Info</Text>
        </View>
        <View style={styles.centerLoader}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: pageBg }]} edges={['top', 'bottom']}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: cardBg, borderBottomColor: cardBorder }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.headerBtn}>
          <Feather name="arrow-left" size={22} color={activeColors.text} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: activeColors.text }]}>Group Info</Text>
        {canEditInfo && (
          <TouchableOpacity onPress={handleOpenEditModal} style={styles.headerBtn}>
            <Feather name="edit-2" size={18} color={colors.primary} />
          </TouchableOpacity>
        )}
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Group Hero Card */}
        <View style={[styles.heroCard, { backgroundColor: cardBg, borderColor: cardBorder }]}>
          <TouchableOpacity
            style={styles.heroIconWrap}
            onPress={handleChangeGroupIcon}
            disabled={!canEditInfo || busy}
            activeOpacity={canEditInfo ? 0.85 : 1}
          >
            {groupAvatarUri ? (
              <ExpoImage source={{ uri: groupAvatarUri }} style={styles.heroIconImg} contentFit="cover" />
            ) : (
              <Ionicons name="people-outline" size={38} color={colors.primary} />
            )}
            {canEditInfo && (
              <View style={styles.cameraBadge}>
                <Feather name="camera" size={12} color="#FFFFFF" />
              </View>
            )}
          </TouchableOpacity>

          <Text style={[styles.groupTitle, { color: activeColors.text }]}>
            {group?.groupName || 'Campus Group'}
          </Text>
          <Text style={[styles.memberCountText, { color: activeColors.textSecondary }]}>
            Group · {participants.length} member{participants.length === 1 ? '' : 's'}
          </Text>
          {group?.groupDescription ? (
            <Text style={[styles.groupDesc, { color: activeColors.textSecondary }]}>
              {group.groupDescription}
            </Text>
          ) : null}

          {canAddMembers && (
            <TouchableOpacity style={styles.addMemberActionBtn} onPress={handleOpenAddModal}>
              <Ionicons name="person-add-outline" size={16} color="#FFFFFF" />
              <Text style={styles.addMemberActionText}>Invite Friends</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Group Settings Card */}
        <Text style={[styles.sectionTitle, { color: activeColors.text }]}>Group Settings</Text>
        <View style={[styles.card, { backgroundColor: cardBg, borderColor: cardBorder }]}>
          <View style={[styles.settingRow, { borderBottomColor: cardBorder }]}>
            <View style={styles.settingIconBox}>
              <Feather name="lock" size={15} color={colors.primary} />
            </View>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={[styles.settingLabel, { color: activeColors.text }]}>Only Admins Can Send Messages</Text>
              <Text style={[styles.settingSub, { color: activeColors.textSecondary }]}>
                {settings.onlyAdminsCanMessage ? 'Locked: Only admins can chat' : 'Open: All members can chat'}
              </Text>
            </View>
            <Switch
              value={Boolean(settings.onlyAdminsCanMessage)}
              disabled={!isAdmin}
              onValueChange={(val) => handleToggleSetting('onlyAdminsCanMessage', val)}
            />
          </View>

          <View style={[styles.settingRow, { borderBottomColor: cardBorder }]}>
            <View style={styles.settingIconBox}>
              <Feather name="edit-2" size={15} color={colors.primary} />
            </View>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={[styles.settingLabel, { color: activeColors.text }]}>Only Admins Can Edit Group Info</Text>
              <Text style={[styles.settingSub, { color: activeColors.textSecondary }]}>
                {settings.onlyAdminsCanEditInfo !== false ? 'Only admins can edit' : 'All members can edit'}
              </Text>
            </View>
            <Switch
              value={settings.onlyAdminsCanEditInfo !== false}
              disabled={!isAdmin}
              onValueChange={(val) => handleToggleSetting('onlyAdminsCanEditInfo', val)}
            />
          </View>

          <View style={[styles.settingRow, { borderBottomWidth: 0 }]}>
            <View style={styles.settingIconBox}>
              <Feather name="user-plus" size={15} color={colors.primary} />
            </View>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={[styles.settingLabel, { color: activeColors.text }]}>Only Admins Can Add Members</Text>
              <Text style={[styles.settingSub, { color: activeColors.textSecondary }]}>
                {settings.onlyAdminsCanAddMembers ? 'Only admins can add members' : 'All members can add members'}
              </Text>
            </View>
            <Switch
              value={Boolean(settings.onlyAdminsCanAddMembers)}
              disabled={!isAdmin}
              onValueChange={(val) => handleToggleSetting('onlyAdminsCanAddMembers', val)}
            />
          </View>
        </View>

        {/* Members List */}
        <Text style={[styles.sectionTitle, { color: activeColors.text }]}>
          Members ({participants.length})
        </Text>
        <View style={[styles.card, { backgroundColor: cardBg, borderColor: cardBorder }]}>
          {participants.map((m, idx) => {
            const mId = toIdStr(m);
            const mIsMe = mId === myId;
            const mIsAdmin = adminIds.has(mId);
            const avatarUri = resolveMediaUrl(m.avatarUrl);

            return (
              <TouchableOpacity
                key={mId || idx}
                style={[
                  styles.memberRow,
                  idx < participants.length - 1 && { borderBottomWidth: 1, borderBottomColor: cardBorder },
                ]}
                disabled={mIsMe}
                onPress={() => setSelectedMember(m)}
                activeOpacity={0.75}
              >
                <View style={styles.memberAvatar}>
                  {avatarUri ? (
                    <ExpoImage source={{ uri: avatarUri }} style={styles.memberAvatarImg} contentFit="cover" />
                  ) : (
                    <Text style={styles.memberAvatarText}>{(m.name || 'S').charAt(0).toUpperCase()}</Text>
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <Text style={[styles.memberName, { color: activeColors.text }]}>
                      {mIsMe ? `${m.name} (You)` : m.name}
                    </Text>
                    {m.rollNumber ? (
                      <View style={styles.rollBadge}>
                        <Text style={styles.rollBadgeText}>{m.rollNumber}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={[styles.memberDept, { color: activeColors.textSecondary }]}>
                    {[m.department, m.yearOfStudy].filter(Boolean).join(' · ') || 'COMSATS Student'}
                  </Text>
                </View>

                {mIsAdmin && (
                  <View style={styles.adminBadge}>
                    <Text style={styles.adminBadgeText}>Admin</Text>
                  </View>
                )}
                {!mIsMe && <Feather name="chevron-right" size={16} color={colors.textTertiary} />}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Pending Invitations Section */}
        {pendingInvites.length > 0 && (
          <>
            <Text style={[styles.sectionTitle, { color: activeColors.text }]}>
              Pending Invites ({pendingInvites.length})
            </Text>
            <View style={[styles.card, { backgroundColor: cardBg, borderColor: cardBorder }]}>
              {pendingInvites.map((inv, idx) => {
                const invitedUser = inv.invitedUser || {};
                const invAvatarUri = resolveMediaUrl(invitedUser.avatarUrl);
                const canCancel = isAdmin || toIdStr(inv.invitedBy) === myId;
                return (
                  <View
                    key={inv._id || idx}
                    style={[
                      styles.memberRow,
                      idx < pendingInvites.length - 1 && { borderBottomWidth: 1, borderBottomColor: cardBorder },
                    ]}
                  >
                    <View style={styles.memberAvatar}>
                      {invAvatarUri ? (
                        <ExpoImage source={{ uri: invAvatarUri }} style={styles.memberAvatarImg} contentFit="cover" />
                      ) : (
                        <Text style={styles.memberAvatarText}>
                          {(invitedUser.name || 'S').charAt(0).toUpperCase()}
                        </Text>
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <Text style={[styles.memberName, { color: activeColors.text }]}>{invitedUser.name}</Text>
                        {invitedUser.rollNumber ? (
                          <View style={styles.rollBadge}>
                            <Text style={styles.rollBadgeText}>{invitedUser.rollNumber}</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={[styles.memberDept, { color: activeColors.textSecondary }]}>
                        {inv.invitedBy?.name ? `Invited by ${inv.invitedBy.name}` : 'Awaiting response'}
                      </Text>
                    </View>

                    <View style={styles.invitedPill}>
                      <Text style={styles.invitedPillText}>Invited (Pending)</Text>
                    </View>

                    {canCancel && (
                      <TouchableOpacity
                        style={styles.cancelInviteBtn}
                        onPress={() => handleCancelPendingInvite(inv)}
                        disabled={busy}
                      >
                        <Feather name="x" size={15} color="#EF4444" />
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })}
            </View>
          </>
        )}

        {/* Danger Zone */}
        <TouchableOpacity style={styles.exitGroupBtn} onPress={handleExitGroup} disabled={busy}>
          <Feather name="log-out" size={17} color="#EF4444" />
          <Text style={styles.exitGroupText}>Exit Group</Text>
        </TouchableOpacity>

        {isCreator && (
          <TouchableOpacity style={styles.deleteGroupBtn} onPress={handleDeleteGroup} disabled={busy}>
            <Ionicons name="trash-outline" size={18} color="#FFFFFF" />
            <Text style={styles.deleteGroupText}>Delete Group</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      {/* Edit Group Info Modal */}
      <Modal visible={editModalOpen} transparent animationType="fade" onRequestClose={() => setEditModalOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: cardBg }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: activeColors.text }]}>Edit Group Info</Text>
              <TouchableOpacity onPress={() => setEditModalOpen(false)}>
                <Feather name="x" size={20} color={activeColors.textSecondary} />
              </TouchableOpacity>
            </View>
            <TextInput
              style={[styles.modalInput, { color: activeColors.text, borderColor: cardBorder }]}
              placeholder="Group Name"
              placeholderTextColor={colors.textTertiary}
              value={editName}
              onChangeText={setEditName}
              maxLength={80}
            />
            <TextInput
              style={[styles.modalInput, styles.modalTextArea, { color: activeColors.text, borderColor: cardBorder }]}
              placeholder="Group Description"
              placeholderTextColor={colors.textTertiary}
              value={editDesc}
              onChangeText={setEditDesc}
              maxLength={300}
              multiline
            />
            <TouchableOpacity style={styles.saveModalBtn} onPress={handleSaveEditInfo} disabled={busy}>
              <Text style={styles.saveModalBtnText}>{busy ? 'Saving...' : 'Save Changes'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Member Actions Modal */}
      <Modal
        visible={Boolean(selectedMember)}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedMember(null)}
      >
        <TouchableOpacity
          activeOpacity={1}
          style={styles.modalBackdrop}
          onPress={() => setSelectedMember(null)}
        >
          <View style={[styles.actionSheetCard, { backgroundColor: cardBg }]}>
            {selectedMember && (
              <>
                <Text style={[styles.sheetHeader, { color: activeColors.text }]}>
                  {selectedMember.name} {selectedMember.rollNumber ? `(${selectedMember.rollNumber})` : ''}
                </Text>

                <TouchableOpacity
                  style={styles.sheetActionRow}
                  onPress={() => handleMessageMember(selectedMember)}
                >
                  <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.primary} />
                  <Text style={[styles.sheetActionText, { color: activeColors.text }]}>
                    Message {selectedMember.name}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.sheetActionRow}
                  onPress={() => {
                    const id = toIdStr(selectedMember);
                    const picked = selectedMember;
                    setSelectedMember(null);
                    navigation.navigate('UserProfile', { id, initialUser: picked });
                  }}
                >
                  <Feather name="user" size={18} color={activeColors.textSecondary} />
                  <Text style={[styles.sheetActionText, { color: activeColors.text }]}>View Profile</Text>
                </TouchableOpacity>

                {isAdmin && (
                  <>
                    {adminIds.has(toIdStr(selectedMember)) ? (
                      toIdStr(selectedMember) !== creatorId && (
                        <TouchableOpacity
                          style={styles.sheetActionRow}
                          onPress={() => handleToggleAdmin(selectedMember, false)}
                        >
                          <Feather name="shield" size={18} color="#D97706" />
                          <Text style={[styles.sheetActionText, { color: '#D97706' }]}>Dismiss as Admin</Text>
                        </TouchableOpacity>
                      )
                    ) : (
                      <TouchableOpacity
                        style={styles.sheetActionRow}
                        onPress={() => handleToggleAdmin(selectedMember, true)}
                      >
                        <Feather name="shield" size={18} color="#059669" />
                        <Text style={[styles.sheetActionText, { color: '#059669' }]}>Make Group Admin</Text>
                      </TouchableOpacity>
                    )}

                    {toIdStr(selectedMember) !== creatorId && (
                      <TouchableOpacity
                        style={styles.sheetActionRow}
                        onPress={() => handleRemoveMember(selectedMember)}
                      >
                        <Ionicons name="trash-outline" size={18} color="#EF4444" />
                        <Text style={[styles.sheetActionText, { color: '#EF4444' }]}>Remove from Group</Text>
                      </TouchableOpacity>
                    )}
                  </>
                )}
              </>
            )}
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Invite Friends Modal */}
      <Modal visible={addModalOpen} transparent animationType="slide" onRequestClose={() => setAddModalOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.addMembersSheet, { backgroundColor: cardBg }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: activeColors.text }]}>Invite Friends</Text>
              <TouchableOpacity onPress={() => setAddModalOpen(false)}>
                <Feather name="x" size={22} color={activeColors.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={styles.privacyBanner}>
              <Feather name="shield" size={14} color="#1D4ED8" />
              <Text style={styles.privacyBannerText}>
                Only your accepted friends can be invited to groups. They must accept your invite before joining.
              </Text>
            </View>

            <TextInput
              style={[styles.modalInput, { color: activeColors.text, borderColor: cardBorder, marginBottom: 10 }]}
              placeholder="Search accepted friends or Roll No..."
              placeholderTextColor={colors.textTertiary}
              value={memberSearch}
              onChangeText={handleMemberSearchChange}
              autoCapitalize="none"
            />

            {loadingCandidates ? (
              <ActivityIndicator size="large" color={colors.primary} style={{ marginVertical: 24 }} />
            ) : (
              <FlatList
                data={candidates}
                keyExtractor={(item) => item._id}
                style={{ maxHeight: 300 }}
                renderItem={({ item }) => {
                  const picked = selectedToAdd.includes(item._id);
                  return (
                    <TouchableOpacity
                      style={[styles.candidateRow, { borderBottomColor: cardBorder }]}
                      onPress={() =>
                        setSelectedToAdd((prev) =>
                          prev.includes(item._id) ? prev.filter((x) => x !== item._id) : [...prev, item._id]
                        )
                      }
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.memberName, { color: activeColors.text }]}>{item.name}</Text>
                        <Text style={[styles.memberDept, { color: activeColors.textSecondary }]}>
                          {item.rollNumber || item.department}
                        </Text>
                      </View>
                      <View style={[styles.pickCircle, picked && styles.pickCircleActive]}>
                        {picked && <Feather name="check" size={13} color="#FFFFFF" />}
                      </View>
                    </TouchableOpacity>
                  );
                }}
                ListEmptyComponent={
                  allFriends.length === 0 ? (
                    <View style={styles.modalEmptyWrap}>
                      <Text style={{ textAlign: 'center', fontWeight: '700', color: activeColors.text, fontSize: 15 }}>
                        No Friends Yet
                      </Text>
                      <Text style={{ textAlign: 'center', color: activeColors.textSecondary, marginTop: 6, fontSize: 13 }}>
                        Add friends from Campus Directory first before inviting them to a group
                      </Text>
                      <TouchableOpacity
                        style={styles.findFriendsModalBtn}
                        onPress={() => {
                          setAddModalOpen(false);
                          navigation.navigate('PeopleDirectory', { initialTab: 'find' });
                        }}
                      >
                        <Text style={styles.findFriendsModalBtnText}>Find Friends</Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <Text style={{ textAlign: 'center', color: activeColors.textSecondary, paddingVertical: 24 }}>
                      {memberSearch.trim()
                        ? 'No matching friends found.'
                        : 'All accepted friends are already in this group or invited.'}
                    </Text>
                  )
                }
              />
            )}

            <TouchableOpacity
              style={[styles.saveModalBtn, { marginTop: 12 }, selectedToAdd.length === 0 && { opacity: 0.5 }]}
              disabled={selectedToAdd.length === 0 || busy}
              onPress={handleConfirmAddMembers}
            >
              <Text style={styles.saveModalBtnText}>
                Send Invites ({selectedToAdd.length})
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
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
  headerTitle: { flex: 1, fontSize: 18, fontWeight: '800', marginLeft: 8 },
  centerLoader: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { padding: 16, paddingBottom: 48 },
  heroCard: {
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    alignItems: 'center',
    marginBottom: 18,
  },
  heroIconWrap: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    marginBottom: 12,
  },
  heroIconImg: { width: 88, height: 88, borderRadius: 44 },
  cameraBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#181A1F',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupTitle: { fontSize: 20, fontWeight: '800', textAlign: 'center' },
  memberCountText: { fontSize: 13, fontWeight: '600', marginTop: 4 },
  groupDesc: { fontSize: 13, textAlign: 'center', marginTop: 8, lineHeight: 19 },
  addMemberActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: radii.full,
    marginTop: 14,
  },
  addMemberActionText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  sectionTitle: { fontSize: 14, fontWeight: '800', marginBottom: 8, marginLeft: 2 },
  card: { borderRadius: 18, paddingHorizontal: 14, borderWidth: 1, marginBottom: 18 },
  settingRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 13, borderBottomWidth: 1 },
  settingIconBox: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  settingLabel: { fontSize: 14, fontWeight: '700' },
  settingSub: { fontSize: 11, marginTop: 2 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  memberAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  memberAvatarImg: { width: '100%', height: '100%' },
  memberAvatarText: { fontSize: 16, fontWeight: '800', color: '#1D4ED8' },
  memberName: { fontSize: 14, fontWeight: '700' },
  rollBadge: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: radii.full,
  },
  rollBadgeText: { fontSize: 10, fontWeight: '800', color: '#1D4ED8' },
  memberDept: { fontSize: 12, marginTop: 2 },
  adminBadge: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.full,
    marginRight: 4,
  },
  adminBadgeText: { fontSize: 10, fontWeight: '800', color: '#059669' },
  exitGroupBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1.5,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
    paddingVertical: 13,
    borderRadius: radii.full,
    marginBottom: 10,
  },
  exitGroupText: { color: '#EF4444', fontSize: 15, fontWeight: '700' },
  deleteGroupBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#EF4444',
    paddingVertical: 14,
    borderRadius: radii.full,
  },
  deleteGroupText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { borderRadius: 20, padding: 18 },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  modalTitle: { fontSize: 17, fontWeight: '800' },
  modalInput: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14, marginBottom: 10 },
  modalTextArea: { minHeight: 80, textAlignVertical: 'top' },
  saveModalBtn: { backgroundColor: colors.primary, paddingVertical: 13, borderRadius: radii.full, alignItems: 'center' },
  saveModalBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  actionSheetCard: { borderRadius: 20, padding: 16 },
  sheetHeader: { fontSize: 15, fontWeight: '800', marginBottom: 10 },
  sheetActionRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13 },
  sheetActionText: { fontSize: 15, fontWeight: '600' },
  addMembersSheet: { borderRadius: 22, padding: 18, maxHeight: '80%' },
  candidateRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderBottomWidth: 1 },
  pickCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickCircleActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  invitedPill: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FCD34D',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.full,
    marginRight: 6,
  },
  invitedPillText: { fontSize: 10, fontWeight: '800', color: '#B45309' },
  cancelInviteBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  privacyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 8,
    marginBottom: 10,
  },
  privacyBannerText: { flex: 1, fontSize: 12, fontWeight: '600', color: '#1E40AF', lineHeight: 16 },
  modalEmptyWrap: { alignItems: 'center', paddingVertical: 22, paddingHorizontal: 12 },
  findFriendsModalBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: radii.full,
    marginTop: 12,
  },
  findFriendsModalBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});
