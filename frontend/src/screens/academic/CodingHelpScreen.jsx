import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Dimensions,
  RefreshControl,
  ScrollView
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { colors, spacing, typography, radii, shadows } from '../../theme';
import api from '../../utils/api';
import AnimatedTabUnderline from '../../components/animated/AnimatedTabUnderline';
import LeaderboardScreen from './LeaderboardScreen';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const LANGUAGES = ['Python', 'C++', 'Java', 'C', 'Flutter', 'JavaScript', 'SQL', 'Other'];
const COURSES = ['DSA', 'OOP', 'OS', 'DB', 'CN', 'SE', 'AI', 'Other'];
const STATUSES = ['All', 'Open', 'Solved'];

const LANG_COLORS = {
  Python: '#3572A5',
  'C++': '#F34B7D',
  Java: '#B07219',
  C: '#555555',
  Flutter: '#02569B',
  JavaScript: '#F1E05A',
  SQL: '#E38C00',
  Other: '#10B981'
};

export default function CodingHelpScreen({ navigation }) {
  const [activeTab, setActiveTab] = useState('questions'); // 'questions' or 'leaderboard'
  const [loading, setLoading] = useState(true);
  const [questions, setQuestions] = useState([]);
  const [search, setSearch] = useState('');
  const [selectedLang, setSelectedLang] = useState(null);
  const [selectedCourse, setSelectedCourse] = useState(null);
  const [selectedStatus, setSelectedStatus] = useState('All');
  const [refreshing, setRefreshing] = useState(false);

  const fetchQuestions = async () => {
    try {
      let url = `/coding?q=${encodeURIComponent(search)}`;
      if (selectedLang) url += `&language=${encodeURIComponent(selectedLang)}`;
      if (selectedCourse) url += `&course=${encodeURIComponent(selectedCourse)}`;
      if (selectedStatus !== 'All') url += `&status=${selectedStatus.toLowerCase()}`;

      const res = await api.get(url);
      setQuestions(res.data.questions || []);
    } catch (err) {
      console.error('Error fetching questions:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'questions') {
      fetchQuestions();
    }
  }, [activeTab, selectedLang, selectedCourse, selectedStatus]);

  const handleSearchSubmit = () => {
    setLoading(true);
    fetchQuestions();
  };

  const onRefresh = () => {
    setRefreshing(true);
    fetchQuestions();
  };

  const renderQuestionCard = ({ item }) => {
    const isSolved = item.status === 'solved';
    const langColor = LANG_COLORS[item.language] || LANG_COLORS.Other;

    return (
      <TouchableOpacity 
        style={[styles.card, isSolved && styles.cardSolved]} 
        onPress={() => navigation.navigate('QuestionDetail', { id: item._id })}
        activeOpacity={0.8}
      >
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle} numberOfLines={1}>{item.title}</Text>
          <View style={[styles.statusBadge, isSolved ? styles.solvedBadge : styles.openBadge]}>
            {isSolved ? (
              <Feather name="check-circle" size={12} color="#10B981" style={{ marginRight: 4 }} />
            ) : (
              <Feather name="help-circle" size={12} color={colors.primary} style={{ marginRight: 4 }} />
            )}
            <Text style={[styles.statusBadgeText, isSolved ? styles.solvedBadgeText : styles.openBadgeText]}>
              {isSolved ? 'Solved' : 'Open'}
            </Text>
          </View>
        </View>

        {/* Chips Row */}
        <View style={styles.chipsRow}>
          <View style={[styles.langChip, { backgroundColor: langColor + '20' }]}>
            <View style={[styles.langDot, { backgroundColor: langColor }]} />
            <Text style={[styles.langText, { color: langColor }]}>{item.language}</Text>
          </View>
          <View style={styles.courseChip}>
            <Text style={styles.courseText}>{item.course}</Text>
          </View>
        </View>

        {/* Monospace Code Preview */}
        {item.codeSnippet ? (
          <View style={styles.codePreviewContainer}>
            <Text style={styles.codePreview} numberOfLines={1}>
              {item.codeSnippet}
            </Text>
          </View>
        ) : null}

        {/* Footer Meta */}
        <View style={styles.cardFooter}>
          <Text style={styles.authorMeta}>
            By {item.author?.name || 'Anonymous'} • {item.answersCount || 0} answers
          </Text>
          <View style={styles.upvotesContainer}>
            <Feather name="thumbs-up" size={14} color={colors.textSecondary} />
            <Text style={styles.upvotesCount}>{item.upvotesCount || 0}</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const tabWidth = SCREEN_WIDTH / 2;
  const underlinePosition = activeTab === 'questions' ? 0 : tabWidth;

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Feather name="arrow-left" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Coding Help</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Tabs */}
      <View style={styles.tabsContainer}>
        <TouchableOpacity 
          style={styles.tabBtn} 
          onPress={() => setActiveTab('questions')}
        >
          <Text style={[styles.tabBtnText, activeTab === 'questions' && styles.tabBtnTextActive]}>
            Questions
          </Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={styles.tabBtn} 
          onPress={() => setActiveTab('leaderboard')}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Feather name="award" size={16} color={activeTab === 'leaderboard' ? colors.primary : colors.textSecondary} />
            <Text style={[styles.tabBtnText, activeTab === 'leaderboard' && styles.tabBtnTextActive]}>
              Leaderboard
            </Text>
          </View>
        </TouchableOpacity>
        <AnimatedTabUnderline width={tabWidth} position={underlinePosition} />
      </View>

      {activeTab === 'questions' ? (
        <View style={{ flex: 1 }}>
          {/* Search */}
          <View style={styles.searchContainer}>
            <View style={styles.searchWrapper}>
              <Feather name="search" size={20} color={colors.textSecondary} />
              <TextInput
                placeholder="Search programming bugs..."
                value={search}
                onChangeText={setSearch}
                onSubmitEditing={handleSearchSubmit}
                style={styles.searchInput}
                placeholderTextColor={colors.textSecondary}
              />
              {search.length > 0 && (
                <TouchableOpacity onPress={() => { setSearch(''); setLoading(true); fetchQuestions(); }}>
                  <Feather name="x" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Filter Chips Scroll View */}
          <View style={styles.filtersWrapper}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filtersScroll}>
              {/* Status Filters */}
              {STATUSES.map((status) => (
                <TouchableOpacity
                  key={status}
                  onPress={() => setSelectedStatus(status)}
                  style={[
                    styles.filterChip,
                    selectedStatus === status && styles.filterChipSelected
                  ]}
                >
                  <Text style={[styles.filterChipText, selectedStatus === status && styles.filterChipTextSelected]}>
                    {status}
                  </Text>
                </TouchableOpacity>
              ))}

              <View style={styles.filterDivider} />

              {/* Language Filters */}
              {LANGUAGES.map((lang) => (
                <TouchableOpacity
                  key={lang}
                  onPress={() => setSelectedLang(selectedLang === lang ? null : lang)}
                  style={[
                    styles.filterChip,
                    selectedLang === lang && styles.filterChipSelected
                  ]}
                >
                  <Text style={[styles.filterChipText, selectedLang === lang && styles.filterChipTextSelected]}>
                    {lang}
                  </Text>
                </TouchableOpacity>
              ))}

              <View style={styles.filterDivider} />

              {/* Course Filters */}
              {COURSES.map((course) => (
                <TouchableOpacity
                  key={course}
                  onPress={() => setSelectedCourse(selectedCourse === course ? null : course)}
                  style={[
                    styles.filterChip,
                    selectedCourse === course && styles.filterChipSelected
                  ]}
                >
                  <Text style={[styles.filterChipText, selectedCourse === course && styles.filterChipTextSelected]}>
                    {course}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>

          {/* Questions list */}
          {loading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={colors.primary} />
            </View>
          ) : (
            <FlatList
              data={questions}
              keyExtractor={(item) => item._id}
              renderItem={renderQuestionCard}
              contentContainerStyle={styles.listContent}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
              ListEmptyComponent={
                <View style={styles.emptyContainer}>
                  <Feather name="terminal" size={48} color={colors.textTertiary} />
                  <Text style={styles.emptyTitle}>
                    {search.length > 0 || selectedStatus !== 'All' || selectedLang || selectedCourse
                      ? 'No Matching Questions'
                      : 'No Questions Found'}
                  </Text>
                  <Text style={styles.emptySubtitle}>
                    {search.length > 0 || selectedStatus !== 'All' || selectedLang || selectedCourse
                      ? 'Try clearing your active filters or search terms.'
                      : 'Be the first to ask a programming bug query!'}
                  </Text>
                </View>
              }
            />
          )}

          {/* Ask Question FAB */}
          <TouchableOpacity 
            style={styles.fab} 
            onPress={() => navigation.navigate('AskQuestion')}
            activeOpacity={0.8}
          >
            <Feather name="plus" size={24} color="#fff" />
          </TouchableOpacity>
        </View>
      ) : (
        <LeaderboardScreen isInline />
      )}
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
  searchContainer: { paddingHorizontal: spacing.base, paddingTop: spacing.base, marginBottom: spacing.sm },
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
  cardSolved: { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: spacing.sm },
  cardTitle: { ...typography.h4, color: colors.text, fontWeight: '700', flex: 1, marginRight: spacing.sm },
  statusBadge: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radii.sm },
  solvedBadge: { backgroundColor: colors.accentLight },
  openBadge: { backgroundColor: colors.primaryLight },
  statusBadgeText: { fontSize: 10, fontWeight: '700' },
  solvedBadgeText: { color: colors.accent },
  openBadgeText: { color: colors.primary },
  chipsRow: { flexDirection: 'row', gap: spacing.xs, marginBottom: spacing.base },
  langChip: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    gap: spacing.xs, 
    paddingHorizontal: spacing.sm, 
    paddingVertical: 4, 
    borderRadius: radii.md 
  },
  langDot: { width: 6, height: 6, borderRadius: radii.full },
  langText: { fontSize: 11, fontWeight: '600' },
  courseChip: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radii.md, backgroundColor: colors.backgroundAlt },
  courseText: { fontSize: 11, color: colors.textSecondary, fontWeight: '600' },
  codePreviewContainer: { 
    backgroundColor: '#1E293B', 
    padding: spacing.sm, 
    borderRadius: radii.sm, 
    marginBottom: spacing.base 
  },
  codePreview: { ...typography.code, color: '#38BDF8' },
  cardFooter: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    alignItems: 'center',
    borderTopWidth: 1, 
    borderTopColor: colors.border, 
    paddingTop: spacing.base 
  },
  authorSection: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  avatarMini: { 
    width: 24, 
    height: 24, 
    borderRadius: radii.full, 
    backgroundColor: colors.primaryLight, 
    alignItems: 'center', 
    justifyContent: 'center' 
  },
  avatarLetter: { fontSize: 11, color: colors.primary, fontWeight: '700' },
  authorName: { ...typography.bodySmall, fontWeight: '600', color: colors.text },
  statsSection: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  statText: { fontSize: 11, color: colors.textSecondary },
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
  }
});
