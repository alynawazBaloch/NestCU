import React, { useState, useEffect } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  FlatList, 
  TouchableOpacity, 
  ActivityIndicator, 
  ScrollView 
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { colors, spacing, typography, radii, shadows } from '../../theme';
import api from '../../utils/api';
import { useAuthStore } from '../../store/authStore';

import Animated, { FadeInDown } from 'react-native-reanimated';

const SEMESTERS = ['All', 'Semester 1', 'Semester 2', 'Semester 3', 'Semester 4', 'Semester 5', 'Semester 6', 'Semester 7', 'Semester 8'];

export default function LeaderboardScreen({ isInline = false }) {
  const currentUser = useAuthStore(state => state.user);
  const [loading, setLoading] = useState(true);
  const [leaderboard, setLeaderboard] = useState([]);
  const [selectedSemester, setSelectedSemester] = useState('All');
  const [showSemesterDropdown, setShowSemesterDropdown] = useState(false);

  const fetchLeaderboard = async () => {
    try {
      setLoading(true);
      let url = '/coding/leaderboard';
      if (selectedSemester !== 'All') {
        const semNum = selectedSemester.split(' ')[1];
        url += `?semester=${semNum}`;
      }
      const res = await api.get(url);
      setLeaderboard(res.data.leaderboard || []);
    } catch (err) {
      console.error('Error fetching leaderboard:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLeaderboard();
  }, [selectedSemester]);

  // Find current user's rank
  const currentUserRankIndex = leaderboard.findIndex(item => item._id === currentUser?._id);
  const currentUserRank = currentUserRankIndex !== -1 ? currentUserRankIndex + 1 : null;
  const currentUserData = currentUserRank ? leaderboard[currentUserRankIndex] : null;

  // Staggered top 3
  // 1st: index 0, 2nd: index 1, 3rd: index 2
  const top3 = leaderboard.slice(0, 3);
  const podiumData = [];
  if (top3[1]) podiumData.push({ ...top3[1], rank: 2 }); // 2nd on left
  if (top3[0]) podiumData.push({ ...top3[0], rank: 1 }); // 1st in center
  if (top3[2]) podiumData.push({ ...top3[2], rank: 3 }); // 3rd on right

  const remainingRanks = leaderboard.slice(3);

  const renderRankItem = ({ item, index }) => {
    const rank = index + 4;
    return (
      <View style={styles.rankRow}>
        <Text style={styles.rankNumber}>{rank}</Text>
        <View style={styles.avatarMini}>
          <Text style={styles.avatarLetter}>{item.user?.name?.charAt(0)}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.rankName}>{item.user?.name}</Text>
          <View style={styles.deptRow}>
            <View style={styles.deptChip}>
              <Text style={styles.deptText}>{item.user?.department}</Text>
            </View>
            <Text style={styles.yearText}>{item.user?.yearOfStudy}</Text>
          </View>
        </View>
        <View style={styles.countContainer}>
          <Text style={styles.solvedCountText}>{item.solvedCount}</Text>
          <Text style={styles.solvedLabel}>solved</Text>
        </View>
      </View>
    );
  };

  const getPodiumHeight = (rank) => {
    if (rank === 1) return 130;
    if (rank === 2) return 100;
    return 80;
  };

  const getRankBadgeColor = (rank) => {
    if (rank === 1) return '#F59E0B';
    if (rank === 2) return '#94A3B8';
    return '#D97706';
  };

  return (
    <View style={styles.container}>
      {/* Semester Dropdown Selector */}
      <View style={styles.selectorContainer}>
        <TouchableOpacity 
          style={styles.dropdownBtn}
          onPress={() => setShowSemesterDropdown(!showSemesterDropdown)}
        >
          <Text style={styles.dropdownBtnText}>{selectedSemester}</Text>
          <Feather name={showSemesterDropdown ? 'chevron-up' : 'chevron-down'} size={18} color={colors.text} />
        </TouchableOpacity>
        
        {showSemesterDropdown && (
          <View style={styles.dropdownMenu}>
            {SEMESTERS.map((sem) => (
              <TouchableOpacity
                key={sem}
                style={styles.dropdownItem}
                onPress={() => {
                  setSelectedSemester(sem);
                  setShowSemesterDropdown(false);
                }}
              >
                <Text style={[styles.dropdownItemText, selectedSemester === sem && { fontWeight: '700', color: colors.primary }]}>
                  {sem}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {/* Top 3 Podium Grid */}
          {leaderboard.length > 0 && (
            <View style={styles.podiumContainer}>
              {podiumData.map((item, idx) => (
                <Animated.View key={item._id} style={styles.podiumCol} entering={FadeInDown.delay(idx * 150).springify()}>
                  <View style={styles.podiumAvatarContainer}>
                    <View style={[styles.podiumBadgeBox, { backgroundColor: getRankBadgeColor(item.rank) }]}>
                      <Text style={styles.podiumBadgeNumber}>#{item.rank}</Text>
                    </View>
                    <View style={[styles.avatarPodium, item.rank === 1 && styles.avatarGold]}>
                      <Text style={styles.avatarPodiumLetter}>{item.user?.name?.charAt(0)}</Text>
                    </View>
                  </View>
                  <Text style={styles.podiumName} numberOfLines={1}>{item.user?.name}</Text>
                  
                  {/* Podium Column Base */}
                  <View 
                    style={[
                      styles.podiumBase, 
                      { height: getPodiumHeight(item.rank) },
                      item.rank === 1 && styles.podiumBaseGold,
                      item.rank === 2 && styles.podiumBaseSilver,
                      item.rank === 3 && styles.podiumBaseBronze,
                    ]}
                  >
                    <Text style={styles.podiumBaseCount}>{item.solvedCount}</Text>
                    <Text style={styles.podiumBaseLabel}>Solved</Text>
                  </View>
                </Animated.View>
              ))}
            </View>
          )}

          {/* Current User Rank Pinned Card */}
          <View style={styles.myRankCard}>
            {currentUserRank && currentUserData?.solvedCount > 0 ? (
              <View style={styles.myRankInfo}>
                <Text style={styles.myRankBadge}>Your Rank: #{currentUserRank}</Text>
                <Text style={styles.myRankCount}>{currentUserData?.solvedCount} coding questions solved</Text>
              </View>
            ) : (
              <View style={styles.startHelpingCard}>
                <Feather name="code" size={24} color={colors.primary} style={{ marginBottom: 6 }} />
                <Text style={styles.startHelpingTitle}>Start Helping Fellow Students!</Text>
                <Text style={styles.startHelpingText}>
                  Answer coding questions, earn reputation points, and climb the campus Leaderboard.
                </Text>
              </View>
            )}
          </View>

          {/* List of remaining ranks */}
          {remainingRanks.length > 0 ? (
            <FlatList
              data={remainingRanks}
              keyExtractor={(item) => item._id}
              renderItem={renderRankItem}
              scrollEnabled={false}
              contentContainerStyle={styles.ranksList}
            />
          ) : (
            leaderboard.length === 0 && (
              <View style={styles.emptyContainer}>
                <Feather name="award" size={48} color={colors.textTertiary} />
                <Text style={styles.emptyText}>No rankings found for this semester.</Text>
              </View>
            )
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  selectorContainer: { padding: spacing.base, zIndex: 10 },
  dropdownBtn: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    justifyContent: 'space-between', 
    backgroundColor: colors.surface, 
    borderWidth: 1, 
    borderColor: colors.border, 
    borderRadius: radii.md, 
    paddingHorizontal: spacing.base, 
    paddingVertical: spacing.sm 
  },
  dropdownBtnText: { ...typography.body, fontWeight: '600', color: colors.text },
  dropdownMenu: { 
    position: 'absolute', 
    top: 60, 
    left: spacing.base, 
    right: spacing.base, 
    backgroundColor: colors.surface, 
    borderWidth: 1, 
    borderColor: colors.border, 
    borderRadius: radii.md, 
    ...shadows.elevated,
    zIndex: 99 
  },
  dropdownItem: { padding: spacing.base, borderBottomWidth: 1, borderBottomColor: colors.border },
  dropdownItemText: { ...typography.body, color: colors.text },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', minHeight: 200 },
  scrollContent: { paddingHorizontal: spacing.base, paddingBottom: 40 },
  podiumContainer: { 
    flexDirection: 'row', 
    alignItems: 'flex-end', 
    justifyContent: 'center', 
    gap: spacing.base, 
    marginVertical: spacing.lg,
    paddingBottom: spacing.base,
    borderBottomWidth: 1,
    borderBottomColor: colors.border 
  },
  podiumCol: { alignItems: 'center', width: 90 },
  podiumAvatarContainer: { alignItems: 'center', marginBottom: spacing.xs },
  podiumBadgeBox: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.full,
    zIndex: 2,
    marginBottom: -8,
  },
  podiumBadgeNumber: {
    ...typography.caption,
    color: '#FFF',
    fontWeight: '800',
  },
  avatarPodium: { 
    width: 48, 
    height: 48, 
    borderRadius: radii.full, 
    backgroundColor: colors.primaryLight, 
    alignItems: 'center', 
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.border 
  },
  avatarGold: { borderColor: colors.warning },
  avatarPodiumLetter: { ...typography.body, fontWeight: '700', color: colors.primary },
  podiumName: { ...typography.bodySmall, fontWeight: '600', color: colors.text, marginBottom: spacing.sm, textAlign: 'center' },
  podiumBase: { 
    width: '100%', 
    alignItems: 'center', 
    justifyContent: 'center', 
    borderTopLeftRadius: radii.md, 
    borderTopRightRadius: radii.md 
  },
  podiumBaseGold: { backgroundColor: '#FEF3C7', borderWidth: 1.5, borderColor: '#F59E0B' },
  podiumBaseSilver: { backgroundColor: '#F1F5F9', borderWidth: 1.5, borderColor: '#94A3B8' },
  podiumBaseBronze: { backgroundColor: '#FEF3C7', borderWidth: 1.5, borderColor: '#D97706', opacity: 0.8 },
  podiumBaseCount: { ...typography.h3, fontWeight: '800', color: colors.text },
  podiumBaseLabel: { fontSize: 9, textTransform: 'uppercase', fontWeight: '700', color: colors.textSecondary },
  
  myRankCard: { 
    backgroundColor: colors.primaryLight, 
    borderWidth: 1, 
    borderColor: colors.primary, 
    borderRadius: radii.lg, 
    padding: spacing.base, 
    marginBottom: spacing.base,
    alignItems: 'center' 
  },
  myRankInfo: { alignItems: 'center' },
  myRankBadge: { ...typography.body, fontWeight: '700', color: colors.primary },
  myRankCount: { ...typography.bodySmall, color: colors.primary, marginTop: 4 },
  startHelpingCard: { alignItems: 'center', paddingVertical: spacing.xs },
  startHelpingTitle: { ...typography.body, fontWeight: '700', color: colors.primary, textAlign: 'center' },
  startHelpingText: { ...typography.bodySmall, color: colors.textSecondary, textAlign: 'center', marginTop: 4, lineHeight: 18 },
  myRankPlaceholder: { ...typography.bodySmall, color: colors.textSecondary, fontStyle: 'italic' },
  
  ranksList: { gap: spacing.sm },
  rankRow: { 
    flexDirection: 'row', 
    alignItems: 'center', 
    backgroundColor: colors.surface, 
    borderRadius: radii.md, 
    padding: spacing.base, 
    borderWidth: 1, 
    borderColor: colors.border,
    ...shadows.card 
  },
  rankNumber: { ...typography.bodyLarge, fontWeight: '800', color: colors.textSecondary, width: 28 },
  avatarMini: { 
    width: 36, 
    height: 36, 
    borderRadius: radii.full, 
    backgroundColor: colors.backgroundAlt, 
    alignItems: 'center', 
    justifyContent: 'center',
    marginRight: spacing.sm 
  },
  avatarLetter: { ...typography.body, fontWeight: '600', color: colors.textSecondary },
  rankName: { ...typography.body, fontWeight: '600', color: colors.text },
  deptRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: 2 },
  deptChip: { backgroundColor: colors.backgroundAlt, paddingHorizontal: 6, paddingVertical: 2, borderRadius: radii.sm },
  deptText: { fontSize: 9, fontWeight: '700', color: colors.textSecondary },
  yearText: { fontSize: 10, color: colors.textSecondary },
  countContainer: { alignItems: 'center' },
  solvedCountText: { ...typography.h3, fontWeight: '700', color: colors.primary },
  solvedLabel: { fontSize: 8, color: colors.textSecondary, textTransform: 'uppercase' },
  emptyContainer: { padding: spacing.xxl, alignItems: 'center', justifyContent: 'center' },
  emptyText: { ...typography.body, color: colors.textSecondary, marginTop: spacing.base }
});
