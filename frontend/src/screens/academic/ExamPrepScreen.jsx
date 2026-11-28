import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  RefreshControl
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { colors, spacing, typography, radii, shadows } from '../../theme';
import api from '../../utils/api';

const SEMESTERS = ['1', '2', '3', '4', '5', '6', '7', '8'];
const TYPES = ['Past Paper', 'Notes', 'Summary', 'Slides', 'Other'];

export default function ExamPrepScreen({ navigation }) {
  const [loading, setLoading] = useState(true);
  const [resources, setResources] = useState([]);
  const [pinnedResources, setPinnedResources] = useState([]);
  const [studyGroups, setStudyGroups] = useState([]);
  const [search, setSearch] = useState('');
  const [selectedSemesters, setSelectedSemesters] = useState([]);
  const [selectedType, setSelectedType] = useState(null);
  const [sortBy, setSortBy] = useState('newest'); // 'newest' | 'rating' | 'downloads'
  
  const [showExamWeekBanner, setShowExamWeekBanner] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchResources = async () => {
    try {
      let url = `/resources?q=${encodeURIComponent(search)}&sort=${sortBy}`;
      if (selectedSemesters.length > 0) {
        url += `&semester=${encodeURIComponent(selectedSemesters.join(','))}`;
      }
      if (selectedType) {
        url += `&type=${encodeURIComponent(selectedType)}`;
      }
      const res = await api.get(url);
      setResources(res.data.resources || []);
    } catch (err) {
      console.error('Error fetching resources:', err);
    }
  };

  const fetchPinnedAndGroups = async () => {
    try {
      // Pinned exam resources
      const pinnedRes = await api.get('/academic/exam-week');
      setPinnedResources(pinnedRes.data.resources || []);

      // Study groups horizontal scroll
      const groupsRes = await api.get('/study-groups');
      setStudyGroups(groupsRes.data.groups || []);
    } catch (err) {
      console.error('Error fetching pinned/groups:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const loadAllData = async () => {
    await fetchResources();
    await fetchPinnedAndGroups();
  };

  useEffect(() => {
    loadAllData();
  }, [selectedSemesters, selectedType, sortBy]);

  const handleSearchSubmit = () => {
    setLoading(true);
    fetchResources().then(() => setLoading(false));
  };

  const onRefresh = () => {
    setRefreshing(true);
    loadAllData();
  };

  const toggleSemester = (sem) => {
    if (selectedSemesters.includes(sem)) {
      setSelectedSemesters(selectedSemesters.filter(s => s !== sem));
    } else {
      setSelectedSemesters([...selectedSemesters, sem]);
    }
  };

  const getFileIcon = (fileType = '') => {
    const type = fileType.toLowerCase();
    if (type.includes('pdf')) return 'file-text';
    if (type.includes('doc')) return 'file';
    if (type.includes('ppt') || type.includes('presentation')) return 'tv';
    return 'download';
  };

  const renderResourceCard = ({ item }) => {
    const avgRating = item.avgRating || 0;

    return (
      <TouchableOpacity 
        style={styles.card} 
        onPress={() => navigation.navigate('ResourceDetail', { id: item._id })}
        activeOpacity={0.8}
      >
        <View style={styles.cardMain}>
          <View style={styles.fileIconBg}>
            <Feather name={getFileIcon(item.fileType)} size={24} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={[styles.resourceTitle, { flex: 1 }]} numberOfLines={2}>{item.title}</Text>
              {item.isNew && (
                <View style={styles.newBadge}>
                  <Text style={styles.newText}>NEW</Text>
                </View>
              )}
            </View>
            
            {/* Chips Row */}
            <View style={styles.chipsRow}>
              <View style={styles.courseChip}>
                <Text style={styles.courseText}>{item.courseCode}</Text>
              </View>
              <View style={styles.semChip}>
                <Text style={styles.semText}>Semester {item.semester}</Text>
              </View>
              <View style={styles.typeChip}>
                <Text style={styles.typeText}>{item.type}</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Admin Recommendation Badge */}
        {item.isRecommended && (
          <View style={styles.recommendedBadge}>
            <Feather name="award" size={13} color="#fff" style={{ marginRight: 4 }} />
            <Text style={styles.recommendedText}>Recommended</Text>
          </View>
        )}

        {/* Card Footer Info */}
        <View style={styles.cardFooter}>
          <Text style={styles.uploaderText}>By {item.uploader?.name}</Text>
          <View style={styles.statsRow}>
            <View style={styles.statItem}>
              <Feather name="star" size={12} color={colors.warning} />
              <Text style={styles.statValue}>{avgRating.toFixed(1)}</Text>
            </View>
            <View style={styles.statItem}>
              <Feather name="download" size={12} color={colors.textSecondary} />
              <Text style={styles.statValue}>{item.downloadCount || 0}</Text>
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Feather name="arrow-left" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Exam Prep</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Search Input */}
      <View style={styles.searchContainer}>
        <View style={styles.searchWrapper}>
          <Feather name="search" size={20} color={colors.textSecondary} />
          <TextInput
            placeholder="Search by course code or titles..."
            value={search}
            onChangeText={setSearch}
            onSubmitEditing={handleSearchSubmit}
            style={styles.searchInput}
            placeholderTextColor={colors.textSecondary}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => { setSearch(''); setLoading(true); fetchResources().then(() => setLoading(false)); }}>
              <Feather name="x" size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Filters (Horizontal list of Semesters and Types) */}
      <View style={styles.filtersWrapper}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filtersScroll}>
          {/* Semester Toggle Buttons */}
          {SEMESTERS.map((sem) => {
            const isSelected = selectedSemesters.includes(sem);
            return (
              <TouchableOpacity
                key={sem}
                onPress={() => toggleSemester(sem)}
                style={[styles.filterChip, isSelected && styles.filterChipSelected]}
              >
                <Text style={[styles.filterChipText, isSelected && styles.filterChipTextSelected]}>
                  Sem {sem}
                </Text>
              </TouchableOpacity>
            );
          })}

          <View style={styles.filterDivider} />

          {/* Types Toggle Buttons */}
          {TYPES.map((type) => {
            const isSelected = selectedType === type;
            return (
              <TouchableOpacity
                key={type}
                onPress={() => setSelectedType(isSelected ? null : type)}
                style={[styles.filterChip, isSelected && styles.filterChipSelected]}
              >
                <Text style={[styles.filterChipText, isSelected && styles.filterChipTextSelected]}>
                  {type}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Sort Chips */}
        <View style={styles.sortRow}>
          <Text style={styles.sortLabel}>Sort:</Text>
          <TouchableOpacity 
            style={[styles.sortChip, sortBy === 'newest' && styles.sortChipActive]}
            onPress={() => setSortBy('newest')}
          >
            <Text style={[styles.sortChipText, sortBy === 'newest' && styles.sortChipTextActive]}>Newest</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.sortChip, sortBy === 'rating' && styles.sortChipActive]}
            onPress={() => setSortBy('rating')}
          >
            <Text style={[styles.sortChipText, sortBy === 'rating' && styles.sortChipTextActive]}>Top Rated</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.sortChip, sortBy === 'downloads' && styles.sortChipActive]}
            onPress={() => setSortBy('downloads')}
          >
            <Text style={[styles.sortChipText, sortBy === 'downloads' && styles.sortChipTextActive]}>Most Downloaded</Text>
          </TouchableOpacity>
        </View>
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <ScrollView 
          contentContainerStyle={styles.scrollContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          {/* Exam Week Collapsible Banner */}
          {pinnedResources.length > 0 && (
            <View style={styles.examBannerContainer}>
              <TouchableOpacity 
                style={styles.examBannerHeader}
                onPress={() => setShowExamWeekBanner(!showExamWeekBanner)}
                activeOpacity={0.8}
              >
                <View style={styles.examBannerTitleRow}>
                  <Feather name="zap" size={18} color="#FEF08A" style={{ marginRight: 8 }} />
                  <Text style={styles.examBannerTitle}>Exam Week Pinned Resources</Text>
                </View>
                <Feather name={showExamWeekBanner ? 'chevron-up' : 'chevron-down'} size={20} color="#fff" />
              </TouchableOpacity>
              
              {showExamWeekBanner && (
                <View style={styles.examBannerContent}>
                  {pinnedResources.map((item) => (
                    <TouchableOpacity 
                      key={item._id} 
                      style={styles.pinnedItemRow}
                      onPress={() => navigation.navigate('ResourceDetail', { id: item._id })}
                    >
                      <Feather name="pin" size={14} color={colors.warning} />
                      <Text style={styles.pinnedItemText} numberOfLines={1}>{item.title}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>
          )}

          {/* Study Groups Preview Horizontal Row */}
          {studyGroups.length > 0 && (
            <View style={styles.groupsSection}>
              <View style={styles.groupsHeader}>
                <Text style={styles.sectionHeader}>Study Groups</Text>
                <TouchableOpacity onPress={() => navigation.navigate('StudyGroups')}>
                  <Text style={styles.seeAllText}>See All</Text>
                </TouchableOpacity>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.groupsScroll}>
                {studyGroups.slice(0, 5).map((group) => (
                  <TouchableOpacity 
                    key={group._id} 
                    style={styles.groupChip}
                    onPress={() => navigation.navigate('StudyGroups')}
                  >
                    <Text style={styles.groupChipName}>{group.name}</Text>
                    <Text style={styles.groupChipCourse}>{group.courseCode}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {/* Resources List Title */}
          <Text style={styles.sectionHeader}>Study Files</Text>
          {resources.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Feather name="file" size={48} color={colors.textTertiary} />
              <Text style={styles.emptyText}>
                {search.length > 0 || selectedCourse || selectedSemester || selectedType
                  ? 'No resources match your active filters.'
                  : 'No study resources uploaded yet. Be the first to contribute!'}
              </Text>
            </View>
          ) : (
            <FlatList
              data={resources}
              keyExtractor={(item) => item._id}
              renderItem={renderResourceCard}
              scrollEnabled={false}
              contentContainerStyle={styles.resourcesList}
            />
          )}
        </ScrollView>
      )}

      {/* Upload Resource FAB */}
      <TouchableOpacity 
        style={styles.fab} 
        onPress={() => navigation.navigate('UploadResource')}
        activeOpacity={0.8}
      >
        <Feather name="upload" size={24} color="#fff" />
      </TouchableOpacity>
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
  searchContainer: { paddingHorizontal: spacing.base, paddingTop: spacing.base, marginBottom: spacing.xs },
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
  filtersWrapper: { maxHeight: 50, marginBottom: spacing.sm },
  filtersScroll: { paddingHorizontal: spacing.base, gap: spacing.sm, height: 40, alignItems: 'center' },
  filterChip: { 
    paddingHorizontal: spacing.md, 
    height: 36,
    borderRadius: radii.full, 
    backgroundColor: colors.surface, 
    justifyContent: 'center', 
    alignItems: 'center', 
    borderWidth: 1, 
    borderColor: colors.border 
  },
  filterChipSelected: { backgroundColor: colors.primary, borderColor: colors.primary },
  filterChipText: { ...typography.bodySmall, color: colors.textSecondary, fontWeight: '600' },
  filterChipTextSelected: { color: '#fff' },
  filterDivider: { width: 1, height: 20, backgroundColor: colors.border, marginHorizontal: spacing.xs },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { padding: spacing.base, paddingBottom: 100 },
  
  examBannerContainer: { 
    backgroundColor: '#F59E0B', 
    borderRadius: radii.lg, 
    marginBottom: spacing.lg,
    overflow: 'hidden',
    ...shadows.card 
  },
  examBannerHeader: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'space-between', 
    padding: spacing.base 
  },
  examBannerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  examBannerEmoji: { fontSize: 20 },
  examBannerTitle: { ...typography.body, fontWeight: '700', color: '#fff' },
  examBannerContent: { backgroundColor: colors.surface, padding: spacing.base },
  pinnedItemRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm },
  pinnedItemText: { ...typography.bodySmall, color: colors.text, fontWeight: '600', flex: 1 },

  groupsSection: { marginBottom: spacing.lg },
  groupsHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.base },
  sectionHeader: { ...typography.h3, color: colors.text, fontWeight: '700', marginBottom: spacing.sm },
  seeAllText: { ...typography.bodySmall, color: colors.primary, fontWeight: '700' },
  groupsScroll: { gap: spacing.sm, paddingBottom: spacing.xs },
  groupChip: { 
    backgroundColor: colors.surface, 
    borderWidth: 1, 
    borderColor: colors.border, 
    borderRadius: radii.md, 
    paddingHorizontal: spacing.base, 
    paddingVertical: spacing.sm, 
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 100,
    ...shadows.card 
  },
  groupChipName: { ...typography.bodySmall, fontWeight: '700', color: colors.text },
  groupChipCourse: { fontSize: 10, color: colors.textSecondary, marginTop: 2 },
  
  resourcesList: { gap: spacing.base },
  card: { 
    backgroundColor: colors.surface, 
    borderRadius: radii.lg, 
    padding: spacing.base, 
    borderWidth: 1, 
    borderColor: colors.border,
    marginBottom: spacing.base,
    ...shadows.card 
  },
  cardMain: { flexDirection: 'row', gap: spacing.base, alignItems: 'center', marginBottom: spacing.sm },
  fileIconBg: { 
    width: 48, 
    height: 48, 
    borderRadius: radii.md, 
    backgroundColor: colors.primaryLight, 
    alignItems: 'center', 
    justifyContent: 'center' 
  },
  resourceTitle: { ...typography.body, fontWeight: '700', color: colors.text },
  chipsRow: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.xs, flexWrap: 'wrap' },
  courseChip: { backgroundColor: colors.backgroundAlt, paddingHorizontal: 6, paddingVertical: 2, borderRadius: radii.sm },
  courseText: { fontSize: 10, fontWeight: '700', color: colors.textSecondary },
  semChip: { backgroundColor: colors.primaryLight, paddingHorizontal: 6, paddingVertical: 2, borderRadius: radii.sm },
  semText: { fontSize: 10, fontWeight: '600', color: colors.primary },
  typeChip: { backgroundColor: colors.warningLight, paddingHorizontal: 6, paddingVertical: 2, borderRadius: radii.sm },
  typeText: { fontSize: 10, fontWeight: '700', color: colors.warning },
  
  recommendedBadge: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: spacing.xs, 
    backgroundColor: colors.accent, 
    paddingHorizontal: spacing.sm, 
    paddingVertical: 4, 
    borderRadius: radii.sm, 
    alignSelf: 'flex-start',
    marginBottom: spacing.sm 
  },
  recommendedText: { fontSize: 10, fontWeight: '700', color: '#fff' },
  newBadge: {
    backgroundColor: '#10B981',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.sm,
    marginLeft: spacing.xs
  },
  newText: { fontSize: 9, fontWeight: '800', color: '#fff' },
  sortRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.base,
    paddingVertical: spacing.xs,
    gap: spacing.xs
  },
  sortLabel: { fontSize: 11, fontWeight: '700', color: colors.textSecondary },
  sortChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radii.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border
  },
  sortChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary
  },
  sortChipText: { fontSize: 10, fontWeight: '600', color: colors.textSecondary },
  sortChipTextActive: { color: '#fff', fontWeight: '700' },
  
  cardFooter: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center',
    borderTopWidth: 1, 
    borderTopColor: colors.border, 
    paddingTop: spacing.sm 
  },
  uploaderText: { fontSize: 11, color: colors.textSecondary },
  statsRow: { flexDirection: 'row', gap: spacing.md },
  statItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  statValue: { fontSize: 11, color: colors.textSecondary, fontWeight: '600' },
  emptyContainer: { padding: spacing.xxl, alignItems: 'center', justifyContent: 'center' },
  emptyText: { ...typography.body, color: colors.textSecondary },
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
  }
});
