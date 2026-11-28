import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Dimensions,
  Alert,
  RefreshControl,
  ScrollView
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { colors, spacing, typography, radii, shadows } from '../../theme';
import api from '../../utils/api';
import AnimatedTabUnderline from '../../components/animated/AnimatedTabUnderline';
import BottomSheet from '../../components/animated/BottomSheet';
import { useAuthStore } from '../../store/authStore';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export default function StudyGroupsScreen({ navigation }) {
  const currentUser = useAuthStore(state => state.user);

  const [activeTab, setActiveTab] = useState('my_groups'); // 'my_groups' or 'browse'
  const [loading, setLoading] = useState(true);
  const [myGroups, setMyGroups] = useState([]);
  const [browseGroups, setBrowseGroups] = useState([]);
  
  // Search / Filters
  const [search, setSearch] = useState('');
  
  // Create Group Form State
  const [groupName, setGroupName] = useState('');
  const [groupSubject, setGroupSubject] = useState('');
  const [groupCourseCode, setGroupCourseCode] = useState('');
  const [maxMembers, setMaxMembers] = useState(10);
  const [submittingGroup, setSubmittingGroup] = useState(false);

  const createSheetRef = useRef(null);
  const [refreshing, setRefreshing] = useState(false);

  const fetchMyGroups = async () => {
    try {
      const res = await api.get('/study-groups?member=me');
      setMyGroups(res.data.groups || []);
    } catch (err) {
      console.error('Error fetching my groups:', err);
    }
  };

  const fetchBrowseGroups = async () => {
    try {
      const res = await api.get('/study-groups');
      // Filter out groups where user is already a member
      const allGroups = res.data.groups || [];
      const nonJoined = allGroups.filter(g => 
        !g.members.some(m => m._id === currentUser?._id)
      );
      setBrowseGroups(nonJoined);
    } catch (err) {
      console.error('Error fetching browse groups:', err);
    }
  };

  const loadData = async () => {
    setLoading(true);
    if (activeTab === 'my_groups') {
      await fetchMyGroups();
    } else {
      await fetchBrowseGroups();
    }
    setLoading(false);
    setRefreshing(false);
  };

  useEffect(() => {
    loadData();
  }, [activeTab]);

  const onRefresh = () => {
    setRefreshing(true);
    if (activeTab === 'my_groups') {
      fetchMyGroups().then(() => setRefreshing(false));
    } else {
      fetchBrowseGroups().then(() => setRefreshing(false));
    }
  };

  const handleJoinGroup = async (groupId) => {
    try {
      await api.post(`/study-groups/${groupId}/join`);
      Alert.alert('Success', 'Successfully joined the study group!');
      
      // Refresh list
      fetchBrowseGroups();
      fetchMyGroups();
    } catch (err) {
      console.error('Failed to join group:', err);
      Alert.alert('Error', err.response?.data?.error || 'Failed to join group.');
    }
  };

  const handleCreateGroup = async () => {
    if (!groupName.trim() || !groupSubject.trim() || !groupCourseCode.trim()) {
      Alert.alert('Validation Error', 'Please fill in all fields.');
      return;
    }

    setSubmittingGroup(true);
    try {
      const res = await api.post('/study-groups', {
        name: groupName.trim(),
        subject: groupSubject.trim(),
        courseCode: groupCourseCode.trim().toUpperCase(),
        maxMembers
      });

      // Reset form & hide sheet
      setGroupName('');
      setGroupSubject('');
      setGroupCourseCode('');
      setMaxMembers(10);
      createSheetRef.current?.hide();

      Alert.alert('Success', 'Study Group created!');
      
      // Navigate to chat
      navigation.navigate('StudyGroupChat', { 
        id: res.data.group._id, 
        name: res.data.group.name 
      });
    } catch (err) {
      console.error('Failed to create group:', err);
      Alert.alert('Error', err.response?.data?.error || 'Failed to create group.');
    } finally {
      setSubmittingGroup(false);
    }
  };

  const filteredBrowseGroups = browseGroups.filter(g => 
    g.name.toLowerCase().includes(search.toLowerCase()) ||
    g.subject.toLowerCase().includes(search.toLowerCase()) ||
    g.courseCode.toLowerCase().includes(search.toLowerCase())
  );

  const renderMyGroupCard = ({ item }) => {
    return (
      <TouchableOpacity 
        style={styles.card}
        onPress={() => navigation.navigate('StudyGroupChat', { id: item._id, name: item.name })}
        activeOpacity={0.8}
      >
        <View style={styles.cardHeader}>
          <Text style={styles.groupName}>{item.name}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {item.unreadCount > 0 && (
              <View style={styles.unreadBadge}>
                <Text style={styles.unreadBadgeText}>
                  {item.unreadCount > 99 ? '99+' : item.unreadCount} new
                </Text>
              </View>
            )}
            <View style={styles.memberBadge}>
              <Feather name="users" size={12} color={colors.primary} />
              <Text style={styles.memberBadgeText}>{item.members?.length} members</Text>
            </View>
          </View>
        </View>
        
        <Text style={styles.groupSubject}>{item.subject} • {item.courseCode}</Text>

        <View style={styles.avatarRow}>
          {item.members?.slice(0, 5).map((m, idx) => (
            <View key={m._id || idx} style={[styles.overlapAvatar, { left: idx * -12 }]}>
              <Text style={styles.avatarLetter}>{m.name?.charAt(0)}</Text>
            </View>
          ))}
          {item.members?.length > 5 && (
            <View style={[styles.overlapAvatar, styles.overlapMore, { left: 5 * -12 }]}>
              <Text style={styles.avatarLetterMore}>+{item.members.length - 5}</Text>
            </View>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  const renderBrowseGroupCard = ({ item }) => {
    const isFull = item.isFull || (item.members?.length >= (item.maxMembers || 10));

    return (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.groupName}>{item.name}</Text>
            <Text style={styles.groupSubject}>{item.subject} • {item.courseCode}</Text>
          </View>
          {isFull ? (
            <View style={styles.fullBadge}>
              <Text style={styles.fullBadgeText}>Full</Text>
            </View>
          ) : (
            <TouchableOpacity 
              style={styles.joinBtn}
              onPress={() => handleJoinGroup(item._id)}
            >
              <Text style={styles.joinBtnText}>Join</Text>
            </TouchableOpacity>
          )}
        </View>

        <Text style={styles.capacityText}>
          Capacity: {item.members?.length || 0}/{item.maxMembers || 10} members
        </Text>
      </View>
    );
  };

  const tabWidth = SCREEN_WIDTH / 2;
  const underlinePosition = activeTab === 'my_groups' ? 0 : tabWidth;

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Feather name="arrow-left" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Study Groups</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Tabs */}
      <View style={styles.tabsContainer}>
        <TouchableOpacity style={styles.tabBtn} onPress={() => setActiveTab('my_groups')}>
          <Text style={[styles.tabBtnText, activeTab === 'my_groups' && styles.tabBtnTextActive]}>
            My Groups
          </Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.tabBtn} onPress={() => setActiveTab('browse')}>
          <Text style={[styles.tabBtnText, activeTab === 'browse' && styles.tabBtnTextActive]}>
            Browse Groups
          </Text>
        </TouchableOpacity>
        <AnimatedTabUnderline width={tabWidth} position={underlinePosition} />
      </View>

      {/* Browse Search Bar */}
      {activeTab === 'browse' && (
        <View style={styles.searchContainer}>
          <View style={styles.searchWrapper}>
            <Feather name="search" size={18} color={colors.textSecondary} />
            <TextInput
              placeholder="Search by subject name or code..."
              value={search}
              onChangeText={setSearch}
              style={styles.searchInput}
              placeholderTextColor={colors.textSecondary}
            />
          </View>
        </View>
      )}

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={activeTab === 'my_groups' ? myGroups : filteredBrowseGroups}
          keyExtractor={(item) => item._id}
          renderItem={activeTab === 'my_groups' ? renderMyGroupCard : renderBrowseGroupCard}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Feather name="users" size={48} color={colors.textTertiary} />
              <Text style={styles.emptyTitle}>
                {activeTab === 'browse' && search.length > 0 
                  ? 'No Matching Study Groups' 
                  : 'No Groups Found'}
              </Text>
              <Text style={styles.emptySubtitle}>
                {activeTab === 'my_groups' 
                  ? "You haven't joined any study groups yet. Create or browse one!" 
                  : search.length > 0 
                    ? 'No study groups match your search query.' 
                    : 'No public study groups available right now. Tap + to start one!'}
              </Text>
            </View>
          }
        />
      )}

      {/* Create Group FAB */}
      <TouchableOpacity 
        style={styles.fab} 
        onPress={() => createSheetRef.current?.show()}
        activeOpacity={0.8}
      >
        <Feather name="plus" size={24} color="#fff" />
      </TouchableOpacity>

      {/* Create Group Bottom Sheet */}
      <BottomSheet ref={createSheetRef} title="Create Study Group">
        <ScrollView style={styles.formContainer}>
          {/* Name */}
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>Group Name</Text>
            <TextInput
              value={groupName}
              onChangeText={setGroupName}
              placeholder="e.g. OOP Final Exam Prep"
              placeholderTextColor={colors.textSecondary}
              style={styles.textInput}
            />
          </View>

          {/* Subject */}
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>Subject Name</Text>
            <TextInput
              value={groupSubject}
              onChangeText={setGroupSubject}
              placeholder="e.g. Object Oriented Programming"
              placeholderTextColor={colors.textSecondary}
              style={styles.textInput}
            />
          </View>

          {/* Course Code */}
          <View style={styles.inputContainer}>
            <Text style={styles.inputLabel}>Course Code</Text>
            <TextInput
              value={groupCourseCode}
              onChangeText={setGroupCourseCode}
              placeholder="e.g. CSC241"
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="characters"
              style={styles.textInput}
            />
          </View>

          {/* Max Members Stepper */}
          <View style={styles.stepperRow}>
            <Text style={styles.stepperLabel}>Max Members Limit</Text>
            <View style={styles.stepper}>
              <TouchableOpacity 
                style={styles.stepperBtn} 
                onPress={() => maxMembers > 3 && setMaxMembers(maxMembers - 1)}
              >
                <Feather name="minus" size={16} color={colors.text} />
              </TouchableOpacity>
              <Text style={styles.stepperVal}>{maxMembers}</Text>
              <TouchableOpacity 
                style={styles.stepperBtn} 
                onPress={() => maxMembers < 30 && setMaxMembers(maxMembers + 1)}
              >
                <Feather name="plus" size={16} color={colors.text} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Submit */}
          <TouchableOpacity 
            style={[styles.submitBtn, submittingGroup && { opacity: 0.7 }]}
            onPress={handleCreateGroup}
            disabled={submittingGroup}
          >
            {submittingGroup ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={styles.submitBtnText}>Create & Join Chat</Text>
            )}
          </TouchableOpacity>
        </ScrollView>
      </BottomSheet>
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
  headerTitle: { ...typography.h3, color: colors.text, fontWeight: '700' },
  tabsContainer: { 
    flexDirection: 'row', 
    backgroundColor: colors.surface, 
    borderBottomWidth: 1, 
    borderBottomColor: colors.border,
    position: 'relative' 
  },
  tabBtn: { flex: 1, paddingVertical: spacing.md, alignItems: 'center' },
  tabBtnText: { ...typography.body, color: colors.textSecondary, fontWeight: '600' },
  tabBtnTextActive: { color: colors.primary, fontWeight: '700' },
  
  searchContainer: { paddingHorizontal: spacing.base, paddingTop: spacing.base },
  searchWrapper: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: spacing.sm, 
    backgroundColor: colors.surface, 
    borderRadius: radii.md, 
    paddingHorizontal: spacing.base, 
    paddingVertical: spacing.sm, 
    borderWidth: 1, 
    borderColor: colors.border 
  },
  searchInput: { flex: 1, ...typography.body, color: colors.text },
  
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  listContent: { padding: spacing.base, paddingBottom: 100 },
  card: { 
    backgroundColor: colors.surface, 
    borderRadius: radii.lg, 
    padding: spacing.base, 
    marginBottom: spacing.base, 
    borderWidth: 1, 
    borderColor: colors.border,
    ...shadows.card 
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  groupName: { ...typography.h4, color: colors.text, fontWeight: '700', flex: 1 },
  groupSubject: { ...typography.bodySmall, color: colors.textSecondary, marginTop: 4, marginBottom: spacing.sm },
  memberBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.primaryLight, paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radii.sm },
  memberBadgeText: { fontSize: 10, fontWeight: '700', color: colors.primary },
  unreadBadge: {
    backgroundColor: '#EF4444',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.full
  },
  unreadBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#fff'
  },
  fullBadge: {
    backgroundColor: colors.backgroundAlt,
    borderRadius: radii.md,
    paddingHorizontal: spacing.base,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: colors.border
  },
  fullBadgeText: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    fontWeight: '700'
  },
  
  avatarRow: { flexDirection: 'row', paddingLeft: 12, height: 32, alignItems: 'center', marginTop: spacing.sm },
  overlapAvatar: { 
    width: 28, 
    height: 28, 
    borderRadius: radii.full, 
    backgroundColor: colors.primaryLight, 
    borderWidth: 1.5, 
    borderColor: '#fff', 
    alignItems: 'center', 
    justifyContent: 'center',
    position: 'absolute' 
  },
  avatarLetter: { fontSize: 10, color: colors.primary, fontWeight: '700' },
  overlapMore: { backgroundColor: colors.backgroundAlt },
  avatarLetterMore: { fontSize: 9, color: colors.textSecondary, fontWeight: '700' },
  
  joinBtn: { backgroundColor: colors.primary, borderRadius: radii.md, paddingHorizontal: spacing.base, paddingVertical: 6 },
  joinBtnText: { ...typography.bodySmall, color: '#fff', fontWeight: '700' },
  capacityText: { fontSize: 11, color: colors.textSecondary, marginTop: spacing.xs },
  
  emptyContainer: { padding: spacing.xxl, alignItems: 'center', justifyContent: 'center', marginTop: 40 },
  emptyTitle: { ...typography.h3, color: colors.text, fontWeight: '700', marginTop: spacing.base },
  emptySubtitle: { ...typography.body, color: colors.textSecondary, textAlign: 'center', marginTop: spacing.sm },
  
  fab: { 
    position: 'absolute', 
    bottom: spacing.xxl, 
    right: spacing.xl, 
    width: 56, 
    height: 56, 
    borderRadius: radii.full, 
    backgroundColor: colors.primary, 
    alignItems: 'center', 
    justifyContent: 'center',
    ...shadows.elevated 
  },

  formContainer: { gap: spacing.base },
  inputContainer: { marginBottom: spacing.md },
  inputLabel: { ...typography.bodySmall, fontWeight: '600', color: colors.text, marginBottom: spacing.xs },
  textInput: { 
    backgroundColor: colors.background, 
    borderRadius: radii.md, 
    borderWidth: 1, 
    borderColor: colors.border, 
    paddingHorizontal: spacing.base, 
    paddingVertical: spacing.sm, 
    ...typography.body, 
    color: colors.text 
  },
  stepperRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: spacing.md },
  stepperLabel: { ...typography.bodySmall, fontWeight: '600', color: colors.text },
  stepper: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.background, borderRadius: radii.md, borderWidth: 1, borderColor: colors.border },
  stepperBtn: { padding: spacing.sm },
  stepperVal: { paddingHorizontal: spacing.md, ...typography.body, fontWeight: '700', color: colors.text },
  submitBtn: { 
    backgroundColor: colors.primary, 
    borderRadius: radii.md, 
    paddingVertical: spacing.md, 
    alignItems: 'center', 
    justifyContent: 'center', 
    marginTop: spacing.md,
    ...shadows.card 
  },
  submitBtnText: { ...typography.body, fontWeight: '700', color: '#fff' }
});
