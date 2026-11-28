import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Feather } from '@expo/vector-icons';
import { colors, spacing, typography, radii, shadows } from '../../theme';
import api from '../../utils/api';

const DOMAINS = [
  'AI & ML',
  'Web Dev',
  'Mobile App',
  'Cybersecurity',
  'Data Science',
  'IoT',
  'Blockchain',
  'Other'
];

export default function FYPBoardScreen({ navigation }) {
  const [loading, setLoading] = useState(true);
  const [posts, setPosts] = useState([]);
  const [search, setSearch] = useState('');
  const [selectedDomains, setSelectedDomains] = useState([]);
  const [sort, setSort] = useState('recent'); // 'recent', 'upvotes', 'group_open'
  const [refreshing, setRefreshing] = useState(false);

  const fetchPosts = async () => {
    try {
      let url = `/fyp?q=${encodeURIComponent(search)}`;
      if (selectedDomains.length > 0) {
        url += `&domains=${encodeURIComponent(selectedDomains.join(','))}`;
      }
      if (sort === 'group_open') {
        url += '&sort=group_open';
      } else if (sort === 'upvotes') {
        url += '&sort=upvotes';
      }

      const res = await api.get(url);
      setPosts(res.data.posts || []);
    } catch (err) {
      console.error('Error fetching FYP posts:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchPosts();
  }, [selectedDomains, sort]);

  const handleSearchSubmit = () => {
    setLoading(true);
    fetchPosts();
  };

  const onRefresh = () => {
    setRefreshing(true);
    fetchPosts();
  };

  const toggleDomain = (domain) => {
    if (selectedDomains.includes(domain)) {
      setSelectedDomains(selectedDomains.filter(d => d !== domain));
    } else {
      setSelectedDomains([...selectedDomains, domain]);
    }
  };

  const getGroupMembersCount = (members = []) => {
    return members.filter(m => m.status === 'accepted').length;
  };

  const renderPostCard = ({ item }) => {
    const isGroupOpen = item.isGroupOpen;
    const isSeniorRef = item.isSeniorReference;
    const acceptedCount = getGroupMembersCount(item.members);

    return (
      <TouchableOpacity 
        style={styles.card} 
        onPress={() => navigation.navigate('FYPPostDetail', { id: item._id })}
        activeOpacity={0.8}
      >
        <View style={styles.cardHeader}>
          <Text style={styles.cardTitle} numberOfLines={1}>{item.title}</Text>
          <View style={styles.badgeRow}>
            {isGroupOpen && (
              <View style={[styles.badge, styles.groupBadge]}>
                <Text style={styles.badgeText}>Group Open</Text>
              </View>
            )}
            {isSeniorRef && (
              <View style={[styles.badge, styles.refBadge]}>
                <Text style={styles.badgeText}>Senior Ref</Text>
              </View>
            )}
          </View>
        </View>

        {/* Domains chips */}
        <View style={styles.domainsRow}>
          {item.domains.slice(0, 3).map((domain, index) => (
            <View key={index} style={styles.domainChip}>
              <Text style={styles.domainChipText}>{domain}</Text>
            </View>
          ))}
          {item.domains.length > 3 && (
            <View style={[styles.domainChip, styles.domainChipMore]}>
              <Text style={styles.domainChipMoreText}>+{item.domains.length - 3} more</Text>
            </View>
          )}
        </View>

        {/* Supervisor Line */}
        {item.supervisorName ? (
          <Text style={styles.supervisorText}>
            <Text style={{ fontWeight: '600' }}>Supervisor:</Text> {item.supervisorName}
          </Text>
        ) : null}

        {/* Author details */}
        <View style={styles.authorRow}>
          <View style={styles.avatarMini}>
            <Text style={styles.avatarLetter}>{item.author?.name?.charAt(0)}</Text>
          </View>
          <View>
            <Text style={styles.authorName}>{item.author?.name}</Text>
            <Text style={styles.authorMeta}>{item.author?.department} • {item.author?.yearOfStudy}</Text>
          </View>
        </View>

        {/* Stats footer */}
        <View style={styles.cardFooter}>
          <View style={styles.stat}>
            <Feather name="thumbs-up" size={14} color={colors.textSecondary} />
            <Text style={styles.statValue}>{item.upvotes?.length || 0}</Text>
          </View>
          <View style={styles.stat}>
            <Feather name="message-square" size={14} color={colors.textSecondary} />
            <Text style={styles.statValue}>{item.commentCount || 0} comments</Text> 
          </View>
          <View style={styles.stat}>
            <Feather name="users" size={14} color={colors.textSecondary} />
            <Text style={styles.statValue}>
              {acceptedCount}/{item.maxGroupMembers || 2} members
            </Text>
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
        <Text style={styles.headerTitle}>FYP Board</Text>
        <View style={{ width: 40 }} />
      </View>

      {/* Search Bar */}
      <View style={styles.searchContainer}>
        <View style={styles.searchWrapper}>
          <Feather name="search" size={20} color={colors.textSecondary} />
          <TextInput
            placeholder="Search titles, descriptions..."
            value={search}
            onChangeText={setSearch}
            onSubmitEditing={handleSearchSubmit}
            style={styles.searchInput}
            placeholderTextColor={colors.textSecondary}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => { setSearch(''); setLoading(true); fetchPosts(); }}>
              <Feather name="x" size={18} color={colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Domain Filters (Horizontal Scroll) */}
      <View style={{ maxHeight: 50, marginBottom: spacing.sm }}>
        <FlatList
          data={DOMAINS}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filtersScroll}
          keyExtractor={(item) => item}
          renderItem={({ item }) => {
            const isSelected = selectedDomains.includes(item);
            return (
              <TouchableOpacity
                onPress={() => toggleDomain(item)}
                style={[
                  styles.filterChip,
                  isSelected && styles.filterChipSelected
                ]}
              >
                <Text style={[
                  styles.filterChipText,
                  isSelected && styles.filterChipTextSelected
                ]}>
                  {item}
                </Text>
              </TouchableOpacity>
            );
          }}
        />
      </View>

      {/* Sorting selectors */}
      <View style={styles.sortContainer}>
        <TouchableOpacity 
          style={[styles.sortBtn, sort === 'recent' && styles.sortBtnActive]}
          onPress={() => setSort('recent')}
        >
          <Text style={[styles.sortBtnText, sort === 'recent' && styles.sortBtnTextActive]}>Recent</Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={[styles.sortBtn, sort === 'upvotes' && styles.sortBtnActive]}
          onPress={() => setSort('upvotes')}
        >
          <Text style={[styles.sortBtnText, sort === 'upvotes' && styles.sortBtnTextActive]}>Most Upvoted</Text>
        </TouchableOpacity>
        <TouchableOpacity 
          style={[styles.sortBtn, sort === 'group_open' && styles.sortBtnActive]}
          onPress={() => setSort('group_open')}
        >
          <Text style={[styles.sortBtnText, sort === 'group_open' && styles.sortBtnTextActive]}>Group Open</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <FlatList
          data={posts}
          keyExtractor={(item) => item._id}
          renderItem={renderPostCard}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Feather name="folder-open" size={48} color={colors.textTertiary} />
              <Text style={styles.emptyTitle}>
                {search.length > 0 || selectedDomains.length > 0 || sort !== 'recent' 
                  ? 'No Matching FYP Posts' 
                  : 'No FYP Posts Yet'}
              </Text>
              <Text style={styles.emptySubtitle}>
                {search.length > 0 || selectedDomains.length > 0 || sort !== 'recent'
                  ? 'Try adjusting your filters or clearing your search keywords.'
                  : 'Be the first to pitch an FYP idea or find project teammates!'}
              </Text>
            </View>
          }
        />
      )}

      {/* Create Button FAB */}
      <TouchableOpacity 
        style={styles.fab} 
        onPress={() => navigation.navigate('CreateFYPPost')}
        activeOpacity={0.8}
      >
        <Feather name="plus" size={24} color="#fff" />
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
  filtersScroll: { paddingHorizontal: spacing.base, gap: spacing.sm, height: 40 },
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
  sortContainer: { flexDirection: 'row', paddingHorizontal: spacing.base, gap: spacing.sm, marginBottom: spacing.sm },
  sortBtn: { 
    paddingHorizontal: spacing.base, 
    paddingVertical: spacing.xs, 
    borderRadius: radii.full, 
    backgroundColor: colors.backgroundAlt, 
    borderWidth: 1, 
    borderColor: 'transparent' 
  },
  sortBtnActive: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  sortBtnText: { ...typography.bodySmall, color: colors.textSecondary, fontWeight: '500' },
  sortBtnTextActive: { color: colors.primary, fontWeight: '600' },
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
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: spacing.xs },
  cardTitle: { ...typography.h4, color: colors.text, fontWeight: '700', flex: 1, marginRight: spacing.sm },
  badgeRow: { flexDirection: 'row', gap: spacing.xs },
  badge: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radii.sm },
  groupBadge: { backgroundColor: colors.accentLight },
  refBadge: { backgroundColor: colors.primaryLight },
  badgeText: { fontSize: 10, fontWeight: '700', color: colors.text },
  domainsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginBottom: spacing.sm },
  domainChip: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radii.md, backgroundColor: colors.backgroundAlt },
  domainChipText: { fontSize: 11, color: colors.textSecondary, fontWeight: '500' },
  domainChipMore: { backgroundColor: colors.primaryLight },
  domainChipMoreText: { fontSize: 11, color: colors.primary, fontWeight: '600' },
  supervisorText: { ...typography.bodySmall, color: colors.textSecondary, marginBottom: spacing.sm },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.base },
  avatarMini: { 
    width: 32, 
    height: 32, 
    borderRadius: radii.full, 
    backgroundColor: colors.primaryLight, 
    alignItems: 'center', 
    justifyContent: 'center' 
  },
  avatarLetter: { ...typography.body, color: colors.primary, fontWeight: '700' },
  authorName: { ...typography.body, fontWeight: '600', color: colors.text },
  authorMeta: { fontSize: 11, color: colors.textSecondary },
  cardFooter: { 
    flexDirection: 'row', 
    justifyContent: 'space-between', 
    borderTopWidth: 1, 
    borderTopColor: colors.border, 
    paddingTop: spacing.base 
  },
  stat: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  statValue: { fontSize: 12, color: colors.textSecondary },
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
